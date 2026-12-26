# Hardware Lab Assistant

A lightweight, mobile-responsive web app that acts as an AI-guided electronics bench mentor. Select the components on your desk, snap a top-down photo of your breadboard, and receive structured wiring feedback, safety warnings, and spoken next-step instructions powered by **Gemini 2.5 Flash**—without ever exposing your API key in the browser.

## Features

- **Component Cart UI:** Dark-mode store-style grid with `+/-` quantity buttons for Arduino Uno, ESP32, Breadboard, Jumper Wires, LED, 220Ω Resistor, HC-SR04 Ultrasonic Sensor, Buzzer, Servo Motor, and DHT11 Sensor.
- **Custom Items & Project Goal:** Add any extra component manually and describe your build goal (or pick a quick preset).
- **Live Camera Workbench:** Opens the rear camera on mobile or webcam on desktop via `navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } })`, with framing guides, a top-down lighting tip overlay, JPEG snapshot capture via `<canvas>`, and an image-upload fallback.
- **Secure Backend Proxy:** Routes requests through a single Netlify serverless function (`/.netlify/functions/analyze`) that keeps `GEMINI_API_KEY` strictly server-side and returns strict JSON:
  ```json
  {
    "step_correct": true,
    "detected_issue": "",
    "next_instruction": "Connect USB power to test the LED blink sketch.",
    "safety_warning": ""
  }
  ```
- **Visual & Voice Safety Rule:** The model is instructed **not** to guess pin connections if lighting is dim or wires overlap—instead, it asks you to adjust the camera or lighting.
- **Feedback & Voice Guidance:** Displays green (verified) or yellow (needs adjustment) status cards, highlights electrical safety warnings (e.g., VCC/GND checks, missing resistors, 5V vs 3.3V), and reads `next_instruction` aloud using the browser `SpeechSynthesis` API.

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3, and JavaScript (zero external frameworks)
- **Backend Proxy:** Netlify Serverless Function (`netlify/functions/analyze.js`) using Node's built-in `fetch`
- **AI Model:** Google Gemini 2.5 Flash REST API (`responseMimeType: "application/json"` + `responseSchema`)

## Project Structure

```text
hardware-lab-assistant/
├── index.html                  # App shell and 3-step workbench UI
├── style.css                   # Mobile-first dark-mode styles
├── app.js                      # Cart, camera, API fetch, feedback & voice logic
├── netlify.toml                # Netlify build, functions, redirect & headers config
├── netlify/
│   └── functions/
│       └── analyze.js          # Secure Gemini 2.5 Flash proxy
├── .env.example                # Environment variable template
└── .gitignore                  # Ignores .env, node_modules/, and .netlify/
```

## Local Setup

1. Copy `.env.example` to `.env` (or edit the existing `.env`) and paste your Gemini API key:
   ```env
   GEMINI_API_KEY=your_real_gemini_api_key
   ```
   > Get a key from [Google AI Studio](https://aistudio.google.com/). Never commit `.env` to GitHub.

2. Start the local Netlify dev server (serves both static files and the serverless function):
   ```bash
   npx netlify-cli dev
   ```

3. Open the local URL shown in your terminal (usually `http://localhost:8888`).  
   > Camera access works on `http://localhost` and `https://` URLs. On a phone, use HTTPS or the deployed Netlify URL.

## GitHub & Netlify Deployment

1. Push the project to a GitHub repository. Confirm `.env` is **not** tracked (`git status`).
2. In Netlify, click **Add new site → Import an existing project** and select your GitHub repo.
3. Netlify reads `netlify.toml` automatically (publish directory `.`, functions directory `netlify/functions`).
4. Go to **Site configuration → Environment variables** and add:
   - **Key:** `GEMINI_API_KEY`
   - **Value:** your Gemini API key
5. Deploy the site and open your live `https://*.netlify.app` URL.

## Security Notes

- The frontend only calls `/.netlify/functions/analyze` and never sees or stores `GEMINI_API_KEY`.
- The serverless function forwards the key via the `x-goog-api-key` HTTP header rather than query parameters.
- `.gitignore` excludes `.env`, `node_modules/`, and `.netlify/` by default.
