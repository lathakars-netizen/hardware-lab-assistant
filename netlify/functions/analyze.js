/**
 * Netlify Serverless Function: /.netlify/functions/analyze
 *
 * Proxies camera snapshots and build context to Gemini Flash APIs
 * (with automatic 1.5s retry and fallback model on 503 / high-demand errors)
 * so GEMINI_API_KEY stays strictly on the server.
 *
 * Expected POST JSON body (mode 1 — Project Planner, action: "plan"):
 * {
 *   "action": "plan",
 *   "message": "I want to build a distance alarm with ESP32 and ultrasonic sensor",
 *   "chatHistory": [{ "role": "user" | "model", "text": "..." }],
 *   "availableComponents": ["Arduino Uno", "ESP32", ...]
 * }
 *
 * Strict JSON response for action "plan":
 * {
 *   "reply": string,
 *   "detectedComponents": string[],
 *   "projectGoal": string,
 *   "steps": [{ "stepNumber": number, "title": string, "instruction": string, "checkHint": string }]
 * }
 *
 * Expected POST JSON body (mode 2 — Circuit Inspection, default / action: "inspect"):
 * {
 *   "action": "inspect", // optional, defaults to "inspect"
 *   "imageBase64": "data:image/jpeg;base64,..." | "<raw base64>",
 *   "components": [{ "name": "Arduino Uno", "qty": 1 }, ...] | ["Arduino Uno x1", ...],
 *   "goal": "Blink an LED with a 220Ω resistor",
 *   "currentStep": { "stepNumber": 1, "title": "...", "instruction": "...", "checkHint": "..." } // optional
 * }
 *
 * Strict JSON response for inspection:
 * {
 *   "step_correct": boolean,
 *   "detected_issue": string,
 *   "next_instruction": string,
 *   "safety_warning": string,
 *   "highlights": [
 *     {
 *       "label": string,
 *       "type": "component" | "target" | "warning",
 *       "box_2d": [ymin, xmin, ymax, xmax] // normalized integers 0..1000
 *     }
 *   ]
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
  "When an Active Build Step is provided, focus your evaluation specifically on whether THAT step (its instruction and visual check hint) is completed safely and correctly—do not fail the user simply because later steps are not wired yet.",
  "Always check for safety hazards such as VCC-to-GND shorts, reversed polarity on LEDs/buzzers/electrolytic parts, missing current-limiting resistors for LEDs, and 5V vs 3.3V logic mismatches (especially with ESP32).",
  "Be concise, practical, and easy to follow when read aloud. Avoid markdown formatting inside JSON string values.",
  "Return strictly a JSON object matching the required schema with keys: step_correct (boolean), detected_issue (string), next_instruction (string), safety_warning (string), highlights (array).",
  "If there is no safety hazard visible, set safety_warning to an empty string.",
  "For highlights, return 1 to 6 of the most relevant visible items for the active step (or [] if lighting/framing makes locations unclear). Each highlight MUST have: label (short 1-4 word part or issue name like 'ESP32', 'Echo Pin', or 'Loose Wire'), type ('component' for identified parts, 'target' for pins/areas relevant to the active step, or 'warning' for hazards/errors/obscured areas), and box_2d ([ymin, xmin, ymax, xmax] as normalized integers from 0 to 1000 relative to the full image frame)."
].join(" ");

const PLAN_SYSTEM_INSTRUCTION = [
  "You are Hardware Lab Assistant's AI Project Planner, a friendly and safety-minded electronics mentor helping a maker design a breadboard build before wiring.",
  "Given the user's project description (and any chat history), create or refine a clear, practical bill of materials and a step-by-step physical build blueprint that can be visually inspected with a phone/workbench camera.",
  "RULES:",
  "1. Prefer exact names from the provided Available Components list whenever a part matches (e.g., use 'HC-SR04 Ultrasonic Sensor', 'ESP32', 'Arduino Uno', '220Ω Resistor', 'Breadboard', 'Jumper Wires', 'LED', 'Buzzer', 'Servo Motor', 'DHT11 Sensor').",
  "2. Include essential supporting parts even if the user didn't mention them (such as 'Breadboard', 'Jumper Wires', current-limiting resistors for LEDs, or a voltage divider / level shifter when connecting 5V outputs like HC-SR04 Echo to a 3.3V ESP32).",
  "3. Keep 'projectGoal' concise (roughly 4–10 words).",
  "4. Break the build into 4 to 8 small, sequential, physically verifiable steps in 'steps' (start with mounting the board / placing parts with power OFF, then power rails, then signal wiring, then final safety check before powering on).",
  "5. Each step must have a clear 'title', a concise beginner-friendly 'instruction' (with specific example pins where appropriate), and a specific visual 'checkHint' describing exactly what should be visible in a top-down camera snapshot to verify that step.",
  "6. Always keep electrical safety in mind (disconnect power while wiring, 3.3V vs 5V logic compatibility, LED polarity & resistors, VCC/GND shorts).",
  "7. Keep 'reply' short, warm, and conversational (1–3 sentences) summarizing the plan or asking a brief clarifying question if the user's request is vague.",
  "8. Avoid markdown formatting inside JSON string values. Return strictly JSON matching the required schema."
].join(" ");

const PLAN_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    reply: {
      type: "STRING",
      description:
        "Short helpful conversational response explaining the plan or asking a brief clarifying question if needed."
    },
    detectedComponents: {
      type: "ARRAY",
      items: { type: "STRING" },
      description:
        "List of required component names, using exact names from Available Components whenever equivalent."
    },
    projectGoal: {
      type: "STRING",
      description: "Short summarized goal title for the project."
    },
    steps: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          stepNumber: {
            type: "INTEGER",
            description: "1-based step number in build order."
          },
          title: {
            type: "STRING",
            description: "Short action-oriented step title."
          },
          instruction: {
            type: "STRING",
            description: "Clear wiring or placement instruction for this step."
          },
          checkHint: {
            type: "STRING",
            description:
              "Specific visual detail a top-down camera check should look for to verify this step."
          }
        },
        required: ["stepNumber", "title", "instruction", "checkHint"]
      },
      description: "Ordered list of atomic, camera-verifiable build steps."
    }
  },
  required: ["reply", "detectedComponents", "projectGoal", "steps"]
};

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
    },
    highlights: {
      type: "ARRAY",
      description:
        "1 to 6 most relevant visual highlights for the active step, or an empty array if nothing is clearly visible.",
      items: {
        type: "OBJECT",
        properties: {
          label: {
            type: "STRING",
            description: "Short part, pin, or issue name (e.g., 'ESP32', 'Echo Pin', 'Loose Wire')."
          },
          type: {
            type: "STRING",
            enum: ["component", "target", "warning"],
            description: "Highlight style: 'component', 'target', or 'warning'."
          },
          box_2d: {
            type: "ARRAY",
            items: { type: "INTEGER" },
            description: "Bounding box [ymin, xmin, ymax, xmax] as normalized integers from 0 to 1000."
          }
        },
        required: ["label", "type", "box_2d"]
      }
    }
  },
  required: [
    "step_correct",
    "detected_issue",
    "next_instruction",
    "safety_warning",
    "highlights"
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
 * Strip optional markdown code fences before JSON.parse.
 */
function stripCodeFences(rawText) {
  let cleaned = String(rawText || "").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return cleaned;
}

/**
 * Validate and normalize Gemini's 0..1000 bounding box highlights (max 6 items).
 */
function normalizeHighlights(rawHighlights) {
  if (!Array.isArray(rawHighlights)) return [];

  const validTypes = new Set(["component", "target", "warning"]);
  const result = [];

  for (const item of rawHighlights) {
    if (!item || typeof item !== "object") continue;
    const label = typeof item.label === "string" ? item.label.trim().slice(0, 48) : "";
    if (!label) continue;

    const rawType = typeof item.type === "string" ? item.type.trim().toLowerCase() : "component";
    const type = validTypes.has(rawType) ? rawType : "component";

    if (!Array.isArray(item.box_2d) || item.box_2d.length !== 4) continue;
    const coords = item.box_2d.map((val) => {
      const n = Math.round(Number(val));
      if (!Number.isFinite(n)) return null;
      return Math.max(0, Math.min(1000, n));
    });
    if (coords.some((n) => n === null)) continue;

    const [ymin, xmin, ymax, xmax] = coords;
    if (ymax <= ymin || xmax <= xmin) continue;

    result.push({ label, type, box_2d: [ymin, xmin, ymax, xmax] });
    if (result.length >= 6) break;
  }

  return result;
}

/**
 * Safely parse and normalize Gemini's inspection JSON text output.
 */
function parseModelJson(rawText) {
  const parsed = JSON.parse(stripCodeFences(rawText));

  return {
    step_correct: Boolean(parsed.step_correct),
    detected_issue:
      typeof parsed.detected_issue === "string" ? parsed.detected_issue.trim() : "",
    next_instruction:
      typeof parsed.next_instruction === "string" && parsed.next_instruction.trim()
        ? parsed.next_instruction.trim()
        : "Adjust your camera directly above the circuit under bright light and check again.",
    safety_warning:
      typeof parsed.safety_warning === "string" ? parsed.safety_warning.trim() : "",
    highlights: normalizeHighlights(parsed.highlights)
  };
}

/**
 * Safely parse and normalize Gemini's project planner JSON text output.
 */
function parsePlanJson(rawText) {
  const parsed = JSON.parse(stripCodeFences(rawText));

  const seenComponents = new Set();
  const detectedComponents = Array.isArray(parsed.detectedComponents)
    ? parsed.detectedComponents
        .map((name) => (typeof name === "string" ? name.trim() : ""))
        .filter((name) => {
          if (!name) return false;
          const key = name.toLowerCase();
          if (seenComponents.has(key)) return false;
          seenComponents.add(key);
          return true;
        })
    : [];

  const steps = Array.isArray(parsed.steps)
    ? parsed.steps
        .filter((step) => step && typeof step === "object")
        .map((step, idx) => {
          const title = typeof step.title === "string" ? step.title.trim() : "";
          const instruction =
            typeof step.instruction === "string" ? step.instruction.trim() : "";
          const checkHint =
            typeof step.checkHint === "string" ? step.checkHint.trim() : "";
          const rawNum = Number(step.stepNumber);
          const stepNumber =
            Number.isInteger(rawNum) && rawNum > 0 ? rawNum : idx + 1;
          return { stepNumber, title, instruction, checkHint };
        })
        .filter((step) => step.title || step.instruction)
        .map((step, idx) => ({
          stepNumber: idx + 1,
          title: step.title || `Step ${idx + 1}`,
          instruction: step.instruction || step.title,
          checkHint: step.checkHint || "Check that components and wires match this step clearly."
        }))
    : [];

  return {
    reply:
      typeof parsed.reply === "string" && parsed.reply.trim()
        ? parsed.reply.trim()
        : "I drafted a step-by-step plan and selected the matching components for you.",
    detectedComponents,
    projectGoal:
      typeof parsed.projectGoal === "string" ? parsed.projectGoal.trim() : "",
    steps
  };
}

/**
 * Normalize optional chatHistory entries for Gemini multi-turn contents.
 */
function buildChatContents(chatHistory, latestUserText) {
  const contents = [];

  if (Array.isArray(chatHistory)) {
    const recent = chatHistory.slice(-12);
    for (const msg of recent) {
      if (!msg || typeof msg !== "object") continue;
      const rawRole = String(msg.role || "").toLowerCase();
      const text =
        typeof msg.text === "string"
          ? msg.text.trim()
          : typeof msg.content === "string"
          ? msg.content.trim()
          : "";
      if (!text) continue;
      const role = rawRole === "model" || rawRole === "assistant" || rawRole === "ai"
        ? "model"
        : "user";
      contents.push({
        role,
        parts: [{ text }]
      });
    }
  }

  contents.push({
    role: "user",
    parts: [{ text: latestUserText }]
  });

  return contents;
}

/**
 * Format optional available component names for the planner prompt.
 */
function formatAvailableComponents(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return "None provided";
  }
  const names = list
    .map((item) => {
      if (typeof item === "string") return item.trim();
      if (item && typeof item === "object" && typeof item.name === "string") {
        return item.name.trim();
      }
      return "";
    })
    .filter(Boolean);
  return names.length > 0 ? names.join(", ") : "None provided";
}

/**
 * Format optional active blueprint step for camera inspection.
 */
function formatCurrentStep(step) {
  if (!step || typeof step !== "object") return null;
  const title = typeof step.title === "string" ? step.title.trim() : "";
  const instruction = typeof step.instruction === "string" ? step.instruction.trim() : "";
  const checkHint = typeof step.checkHint === "string" ? step.checkHint.trim() : "";
  if (!title && !instruction) return null;

  const num = Number.isInteger(Number(step.stepNumber)) && Number(step.stepNumber) > 0
    ? Number(step.stepNumber)
    : null;

  return { num, title, instruction, checkHint };
}

/**
 * Calls Gemini with automatic retry on transient errors and model fallback.
 */
async function callGeminiWithFallback({
  apiKey,
  geminiPayload,
  parseFn,
  emptyContentMessage,
  highDemandMessage
}) {
  let lastStatus = 502;
  let lastApiMessage = "";
  let sawHighDemand = false;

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
          error: emptyContentMessage
        });
      }

      let result;
      try {
        result = parseFn(textPart.text);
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
      error: highDemandMessage
    });
  }

  return jsonResponse(lastStatus >= 500 ? 502 : lastStatus, {
    error:
      lastApiMessage ||
      "We couldn't reach the AI service after multiple attempts. Please try again in a moment."
  });
}

async function handlePlanRequest(body, apiKey) {
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) {
    return jsonResponse(400, {
      error: "Please describe the hardware project you want to build."
    });
  }

  const availableList = formatAvailableComponents(body.availableComponents);
  const currentGoal =
    typeof body.projectGoal === "string" && body.projectGoal.trim()
      ? body.projectGoal.trim()
      : "";

  const promptParts = [
    `Available Components in Catalog: ${availableList}`
  ];
  if (currentGoal) {
    promptParts.push(`Current Project Goal: ${currentGoal}`);
  }
  promptParts.push("", `User Request: ${message}`);

  const geminiPayload = {
    system_instruction: {
      parts: [{ text: PLAN_SYSTEM_INSTRUCTION }]
    },
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: PLAN_RESPONSE_SCHEMA,
      temperature: 0.35
    },
    contents: buildChatContents(body.chatHistory, promptParts.join("\n"))
  };

  return callGeminiWithFallback({
    apiKey,
    geminiPayload,
    parseFn: parsePlanJson,
    emptyContentMessage:
      "AI planner could not generate a blueprint for that prompt. Please rephrase with a bit more detail.",
    highDemandMessage:
      "The AI project planner is experiencing high demand right now. We retried automatically and tried a backup Flash model, but couldn't get a response. Please wait a few seconds and try again."
  });
}

async function handleInspectRequest(body, apiKey) {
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
  const activeStep = formatCurrentStep(body.currentStep);

  const promptLines = [
    `Project Goal: ${goal}`,
    "",
    "Components in User's Kit:",
    componentList
  ];

  if (activeStep) {
    const label = activeStep.num ? `Step ${activeStep.num}` : "Current Step";
    promptLines.push(
      "",
      `ACTIVE BUILD STEP TO VERIFY (${label}):`,
      `Title: ${activeStep.title || label}`,
      `Instruction: ${activeStep.instruction || "Verify this build step."}`,
      `Visual Check Hint: ${activeStep.checkHint || "Confirm placement and wiring are clearly visible and safe."}`,
      "",
      "Inspect the attached workbench photo specifically for THIS active step.",
      "Set step_correct to true ONLY if THIS step appears safely and clearly completed in the photo (later unbuilt steps are okay).",
      "If step_correct is true, confirm briefly and mention the next practical move in next_instruction. If false, explain specifically what is missing, wrong, or obscured for this step."
    );
  } else {
    promptLines.push(
      "",
      "Inspect the attached workbench photo carefully."
    );
  }

  promptLines.push(
    "Include 1 to 6 visual highlights in the highlights array using normalized integer box_2d [ymin, xmin, ymax, xmax] coordinates from 0 to 1000 relative to the image frame ('component', 'target', or 'warning'). Return [] if nothing is clearly visible.",
    "Remember: if lighting is dim, focus is blurry, or wires overlap so pin connections cannot be verified with confidence, do NOT guess—set step_correct to false and tell the user how to adjust the camera."
  );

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
            text: promptLines.join("\n")
          }
        ]
      }
    ]
  };

  return callGeminiWithFallback({
    apiKey,
    geminiPayload,
    parseFn: parseModelJson,
    emptyContentMessage:
      "AI model could not return an analysis for this image. Please retake a clear top-down photo.",
    highDemandMessage:
      "The AI hardware inspector is experiencing high demand right now. We retried automatically and tried a backup Flash model, but couldn't get a response. Please wait a few seconds and tap Check My Setup again."
  });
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

  const action =
    typeof body.action === "string" && body.action.trim()
      ? body.action.trim().toLowerCase()
      : "inspect";

  try {
    if (action === "plan") {
      return await handlePlanRequest(body, apiKey);
    }
    if (action === "inspect") {
      return await handleInspectRequest(body, apiKey);
    }
    return jsonResponse(400, {
      error: `Unsupported action "${action}". Use "plan" or "inspect".`
    });
  } catch (err) {
    console.error("Analyze proxy error:", err);
    return jsonResponse(500, {
      error: "Unexpected server error while contacting Gemini API. Please try again."
    });
  }
};
