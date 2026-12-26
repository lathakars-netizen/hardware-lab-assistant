/**
 * Netlify Serverless Function: /.netlify/functions/analyze
 *
 * Proxies camera snapshots and build context to Gemini Flash APIs
 * (with automatic 1.5s retry and fallback model on 503 / high-demand errors)
 * so GEMINI_API_KEY stays strictly on the server.
 *
 * Expected POST JSON body:
 * {
 *   "imageBase64": "data:image/jpeg;base64,..." | "<raw base64>",
 *   "components": [{ "name": "Arduino Uno", "qty": 1 }, ...] | ["Arduino Uno x1", ...],
 *   "goal": "Blink an LED with a 220Ω resistor"
 * }
 *
 * Strict JSON response:
 * {
 *   "step_correct": boolean,
 *   "detected_issue": string,
 *   "next_instruction": string,
 *   "safety_warning": string
 * }
 */

const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash"
];
const RETRY_DELAY_MS = 1500;
const MAX_ATTEMPTS_PER_MODEL = 2;

function getGeminiEndpoint(modelName) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Returns true if the HTTP status or Gemini error message indicates
 * a temporary high-demand, overload, or availability issue worth retrying.
 */
function isTransientError(statusCode, errorMessage) {
  if ([429, 500, 502, 503, 504].includes(statusCode)) {
    return true;
  }
  const msg = String(errorMessage || "").toLowerCase();
  return (
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("unavailable") ||
    msg.includes("try again") ||
    msg.includes("resource exhausted") ||
    msg.includes("capacity")
  );
}

const MAX_IMAGE_BASE64_LENGTH = 8 * 1024 * 1024; // ~6 MB decoded binary safety cap

const SYSTEM_INSTRUCTION = [
  "You are Hardware Lab Assistant, a careful electronics bench mentor inspecting a photo of a user's physical circuit setup.",
  "Your highest priorities are electrical safety and visual honesty.",
  "CRITICAL RULE: Do NOT guess pin connections, resistor color bands, IC labels, or wire endpoints if the lighting is dim, there is glare/blur, parts are cropped, or jumper wires overlap or obscure pins.",
  "If you cannot clearly trace a connection, set step_correct to false, explain clearly what is obscured or poorly lit in detected_issue, and ask the user to adjust the camera angle, lighting, or wire routing in next_instruction.",
  "Always check for safety hazards such as VCC-to-GND shorts, reversed polarity on LEDs/buzzers/electrolytic parts, missing current-limiting resistors for LEDs, and 5V vs 3.3V logic mismatches (especially with ESP32).",
  "Be concise, practical, and easy to follow when read aloud. Avoid markdown formatting inside JSON string values.",
  "Return strictly a JSON object matching the required schema with keys: step_correct (boolean), detected_issue (string), next_instruction (string), safety_warning (string).",
  "If there is no safety hazard visible, set safety_warning to an empty string."
].join(" ");

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    step_correct: {
      type: "BOOLEAN",
      description:
        "True only if the visible circuit clearly matches the current step safely with no ambiguity or connection errors."
    },
    detected_issue: {
      type: "STRING",
      description:
        "Short description of any wiring issue, missing component, or visibility problem (dim lighting/overlapping wires). Empty string if everything visible looks correct."
    },
    next_instruction: {
      type: "STRING",
      description:
        "One clear, actionable next step for the user, written to sound natural when spoken aloud."
    },
    safety_warning: {
      type: "STRING",
      description:
        "Urgent electrical safety warning (e.g., VCC/GND short check, 5V vs 3.3V warning, missing LED resistor). Empty string if no immediate warning applies."
    }
  },
  required: [
    "step_correct",
    "detected_issue",
    "next_instruction",
    "safety_warning"
  ]
};

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

/**
 * Helper to create a consistent JSON HTTP response.
 */
function jsonResponse(statusCode, payload) {
  return {
    statusCode,
    headers: JSON_HEADERS,
    body: JSON.stringify(payload)
  };
}

/**
 * Strip optional data URL prefix and extract MIME type + raw base64 data.
 */
function parseBase64Image(input) {
  if (typeof input !== "string" || !input.trim()) {
    return null;
  }

  const trimmed = input.trim();
  const dataUrlMatch = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);

  if (dataUrlMatch) {
    const rawMime = dataUrlMatch[1].toLowerCase();
    return {
      mimeType: rawMime === "image/jpg" ? "image/jpeg" : rawMime,
      data: dataUrlMatch[2].replace(/\s+/g, "")
    };
  }

  // Fallback for raw base64 strings
  return {
    mimeType: "image/jpeg",
    data: trimmed.replace(/\s+/g, "")
  };
}

/**
 * Format component cart list cleanly for the prompt.
 */
function formatComponents(components) {
  if (!Array.isArray(components) || components.length === 0) {
    return "None specified";
  }

  return components
    .map((item) => {
      if (typeof item === "string") {
        return `- ${item.trim()}`;
      }
      if (item && typeof item === "object" && item.name) {
        const qty = Number.isFinite(Number(item.qty)) ? Number(item.qty) : 1;
        return `- ${String(item.name).trim()} (x${qty})`;
      }
      return null;
    })
    .filter(Boolean)
    .join("\n") || "None specified";
}

/**
 * Safely parse and normalize Gemini's JSON text output.
 */
function parseModelJson(rawText) {
  let cleaned = String(rawText || "").trim();

  // Defensive strip in case the model ever wraps output in markdown fences
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }

  const parsed = JSON.parse(cleaned);

  return {
    step_correct: Boolean(parsed.step_correct),
    detected_issue:
      typeof parsed.detected_issue === "string" ? parsed.detected_issue.trim() : "",
    next_instruction:
      typeof parsed.next_instruction === "string" && parsed.next_instruction.trim()
        ? parsed.next_instruction.trim()
        : "Adjust your camera directly above the circuit under bright light and check again.",
    safety_warning:
      typeof parsed.safety_warning === "string" ? parsed.safety_warning.trim() : ""
  };
}

exports.handler = async function handler(event) {
  // Handle CORS preflight
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 204,
      headers: JSON_HEADERS,
      body: ""
    };
  }

  if (event.httpMethod !== "POST") {
    return jsonResponse(405, {
      error: "Method not allowed. Use POST."
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return jsonResponse(500, {
      error:
        "Server configuration missing: GEMINI_API_KEY is not set in environment variables."
    });
  }

  let body;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return jsonResponse(400, {
      error: "Invalid JSON request body."
    });
  }

  const image = parseBase64Image(body.imageBase64);
  if (!image || !image.data) {
    return jsonResponse(400, {
      error: "Missing or invalid imageBase64 snapshot."
    });
  }

  if (image.data.length > MAX_IMAGE_BASE64_LENGTH) {
    return jsonResponse(413, {
      error: "Snapshot image is too large. Please try a lower-resolution capture."
    });
  }

  const goal =
    typeof body.goal === "string" && body.goal.trim()
      ? body.goal.trim()
      : "General breadboard circuit inspection";
  const componentList = formatComponents(body.components);

  const userPrompt = [
    `Project Goal: ${goal}`,
    "",
    "Components in User's Kit:",
    componentList,
    "",
    "Inspect the attached workbench photo carefully.",
    "Remember: if lighting is dim, focus is blurry, or wires overlap so pin connections cannot be verified with confidence, do NOT guess—set step_correct to false and tell the user how to adjust the camera."
  ].join("\n");

  const geminiPayload = {
    system_instruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }]
    },
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
      temperature: 0.2
    },
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: image.mimeType,
              data: image.data
            }
          },
          {
            text: userPrompt
          }
        ]
      }
    ]
  };

  let lastStatus = 502;
  let lastApiMessage = "";
  let sawHighDemand = false;

  try {
    for (let modelIndex = 0; modelIndex < GEMINI_MODELS.length; modelIndex++) {
      const modelName = GEMINI_MODELS[modelIndex];
      const endpoint = getGeminiEndpoint(modelName);
      let shouldTryNextModel = false;

      for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_MODEL; attempt++) {
        let response;
        let data = null;

        try {
          response = await fetch(endpoint, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": apiKey
            },
            body: JSON.stringify(geminiPayload)
          });
          data = await response.json().catch(() => null);
        } catch (networkErr) {
          lastStatus = 503;
          lastApiMessage = networkErr.message || "Network error contacting Gemini API.";
          sawHighDemand = true;
          console.warn(
            `Gemini network error (${modelName}, attempt ${attempt}/${MAX_ATTEMPTS_PER_MODEL}):`,
            lastApiMessage
          );

          if (attempt < MAX_ATTEMPTS_PER_MODEL) {
            await sleep(RETRY_DELAY_MS);
            continue;
          }
          shouldTryNextModel = true;
          break;
        }

        if (!response.ok) {
          const apiMessage =
            data && data.error && data.error.message
              ? data.error.message
              : `Gemini API returned HTTP ${response.status}.`;
          lastStatus = response.status;
          lastApiMessage = apiMessage;

          const transient = isTransientError(response.status, apiMessage);
          const modelMissing = response.status === 404;
          console.warn(
            `Gemini API error (${modelName}, attempt ${attempt}/${MAX_ATTEMPTS_PER_MODEL}):`,
            response.status,
            apiMessage
          );

          if (transient) {
            sawHighDemand = true;
            if (attempt < MAX_ATTEMPTS_PER_MODEL) {
              await sleep(RETRY_DELAY_MS);
              continue;
            }
            shouldTryNextModel = true;
            break;
          }

          // Fall back if the primary model ID isn't available on this key/endpoint
          if (modelMissing && modelIndex < GEMINI_MODELS.length - 1) {
            shouldTryNextModel = true;
            break;
          }

          // Non-retryable client error (e.g., invalid API key 400/401/403)
          return jsonResponse(response.status >= 500 ? 502 : response.status, {
            error: apiMessage
          });
        }

        const candidate = data && Array.isArray(data.candidates) ? data.candidates[0] : null;
        const textPart =
          candidate &&
          candidate.content &&
          Array.isArray(candidate.content.parts)
            ? candidate.content.parts.find((part) => typeof part.text === "string")
            : null;

        if (!textPart || !textPart.text) {
          const finishReason = candidate && candidate.finishReason ? candidate.finishReason : "UNKNOWN";
          console.error(`Gemini returned no text content (${modelName}). Finish reason:`, finishReason);
          return jsonResponse(502, {
            error:
              "AI model could not return an analysis for this image. Please retake a clear top-down photo."
          });
        }

        let result;
        try {
          result = parseModelJson(textPart.text);
        } catch (parseErr) {
          console.error(`Failed to parse Gemini JSON (${modelName}):`, parseErr, textPart.text);
          return jsonResponse(502, {
            error: "AI response was not valid JSON. Please try again."
          });
        }

        return jsonResponse(200, result);
      }

      if (shouldTryNextModel && modelIndex < GEMINI_MODELS.length - 1) {
        console.warn(`Falling back from ${modelName} to ${GEMINI_MODELS[modelIndex + 1]}`);
      }
    }

    if (sawHighDemand) {
      return jsonResponse(503, {
        error:
          "The AI hardware inspector is experiencing high demand right now. We retried automatically and tried a backup Flash model, but couldn't get a response. Please wait a few seconds and tap Check My Setup again."
      });
    }

    return jsonResponse(lastStatus >= 500 ? 502 : lastStatus, {
      error:
        lastApiMessage ||
        "We couldn't reach the AI inspector after multiple attempts. Please try again in a moment."
    });
  } catch (err) {
    console.error("Analyze proxy error:", err);
    return jsonResponse(500, {
      error: "Unexpected server error while contacting Gemini API. Please try again."
    });
  }
};
