# AI Hardware Lab Assistant

A lightweight, mobile-responsive web app that inspects breadboard circuits from a live camera snapshot, flags wiring and safety issues, and delivers spoken step-by-step guidance—without exposing API keys in the browser.

**Live Demo:** [hardware-lab-assistant.netlify.app](https://hardware-lab-assistant.netlify.app)

## Key Features

- **Component Selector & Project Goal:** Dark-mode grid with `+/-` quantity controls for 10 common electronics parts (Arduino Uno, ESP32, Breadboard, Jumper Wires, LED, 220Ω Resistor, HC-SR04 Ultrasonic Sensor, Buzzer, Servo Motor, DHT11 Sensor), plus custom component entry and quick project presets.
- **Live Camera Workbench & Image Upload:** Uses the rear camera on mobile or webcam on desktop (`getUserMedia`) with top-down framing guides, lighting tips, resized JPEG canvas capture, and a file-upload fallback.
- **Gemini-Powered Safety & Wiring Inspection:** Routes snapshots through a Netlify serverless proxy (`/.netlify/functions/analyze`) to the Google Gemini API (`gemini-3.5-flash-lite` with automatic 1.5s retry and fallback to `gemini-3.5-flash` on `503` / high-demand errors). Enforces strict JSON output and refuses to guess obscured or dimly lit pin connections.
- **Voice Read-Aloud & Auto-Speak:** Renders green/yellow status cards with prominent safety warnings (e.g., VCC/GND checks, polarity, missing resistors, 5V vs 3.3V) and reads instructions aloud via the browser `SpeechSynthesis` API.
- **Step History & Checklist:** Automatically logs verified steps (`Setup Looks Good`) with timestamps and checkable status toggles persisted in `localStorage`, plus one-click history clearing.

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3, and JavaScript (zero external frameworks)
- **Backend Proxy:** Netlify Serverless Functions (`netlify/functions/analyze.js`)
- **AI Model:** Google Gemini API (`responseMimeType: "application/json"` + `responseSchema`)

## Local Setup

1. Clone the repository:
   ```bash
   git clone https://github.com/lathakars-netizen/hardware-lab-assistant.git
   cd hardware-lab-assistant
   ```
2. Copy `.env.example` to `.env` and add your own Gemini API key (never commit `.env` or real keys):
   ```env
   GEMINI_API_KEY=your_api_key_here
   ```
3. Run locally with Netlify CLI:
   ```bash
   npx netlify-cli dev
   ```
4. Open `http://localhost:8888`. *(Camera access works on `http://localhost` and `https://`.)*

## Security Note

All requests go through `/.netlify/functions/analyze`, forwarding `GEMINI_API_KEY` server-side via the `x-goog-api-key` header. `.gitignore` excludes `.env`, `node_modules/`, and `.netlify/`.
