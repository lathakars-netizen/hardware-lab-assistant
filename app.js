/**
 * Hardware Lab Assistant — Frontend Logic (Vanilla JS)
 *
 * Handles:
 *  1. Component Cart UI (default hardware catalog + custom items + project goal)
 *  2. Live Camera Workbench (rear camera via getUserMedia + JPEG canvas capture)
 *  3. Secure proxy POST to /.netlify/functions/analyze
 *  4. Green/Yellow feedback cards, safety warnings, and SpeechSynthesis playback
 */

(() => {
  "use strict";

  const ANALYZE_ENDPOINT = "/.netlify/functions/analyze";
  const MAX_CAPTURE_WIDTH = 1280;
  const JPEG_QUALITY = 0.82;
  const HISTORY_STORAGE_KEY = "hardware-lab-assistant:step-history";
  const BLUEPRINT_STORAGE_KEY = "hardware-lab-assistant:blueprint";
  const MAX_HISTORY_ITEMS = 50;
  const MAX_CHAT_HISTORY_ITEMS = 24;
  const HANDSFREE_RING_CIRCUMFERENCE = 56.55; // 2 * Math.PI * 9
  const HANDSFREE_PLAY_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
  const HANDSFREE_STOP_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`;

  /* ------------------------------------------------------------------------
     Inline SVG icons for component cards (zero external dependencies)
     ------------------------------------------------------------------------ */
  const ICONS = {
    board: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><rect x="8" y="9" width="6" height="6" rx="1"/><path d="M6 5V3M10 5V3M14 5V3M18 5V3M6 21v-2M10 21v-2M14 21v-2M18 21v-2"/></svg>`,
    wifi: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 10a4 4 0 0 1 6 0"/><path d="M10.8 12.5a1.8 1.8 0 0 1 2.4 0"/><circle cx="12" cy="15.2" r="0.8" fill="currentColor"/></svg>`,
    breadboard: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 12h18"/><path d="M7 9h.01M10 9h.01M14 9h.01M17 9h.01M7 15h.01M10 15h.01M14 15h.01M17 15h.01"/></svg>`,
    wires: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17c0-7 8-3 8-10"/><path d="M12 17c0-5 8-5 8-10"/><circle cx="4" cy="18" r="1.5"/><circle cx="12" cy="6" r="1.5"/><circle cx="12" cy="18" r="1.5"/><circle cx="20" cy="6" r="1.5"/></svg>`,
    led: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 14v-3a4 4 0 0 1 8 0v3"/><path d="M6 14h12"/><path d="M10 14v6M14 14v4"/><path d="M12 2v2M4.9 5.5l1.4 1.4M19.1 5.5l-1.4 1.4"/></svg>`,
    resistor: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12h4l2-4 2 8 2-8 2 8 2-4h6"/></svg>`,
    ultrasonic: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="8" cy="12" r="3"/><circle cx="16" cy="12" r="3"/></svg>`,
    buzzer: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.2"/><path d="M12 7v.01"/></svg>`,
    servo: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="11" rx="2"/><circle cx="15" cy="13.5" r="2.5"/><path d="M15 8V5h5"/></svg>`,
    sensor: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="12" rx="2"/><path d="M8 8h8M8 12h8"/><path d="M8 16v4M12 16v4M16 16v4"/></svg>`,
    custom: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>`
  };

  const STATUS_ICONS = {
    correct: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`,
    warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`
  };

  /* ------------------------------------------------------------------------
     Default Hardware Catalog (10 required components)
     ------------------------------------------------------------------------ */
  const DEFAULT_COMPONENTS = [
    { id: "arduino-uno", name: "Arduino Uno", tag: "5V MCU", meta: "ATmega328P board", icon: "board", qty: 0 },
    { id: "esp32", name: "ESP32", tag: "3.3V MCU", meta: "Wi-Fi / BLE board", icon: "wifi", qty: 0 },
    { id: "breadboard", name: "Breadboard", tag: "Proto", meta: "Solderless 400/830 pt", icon: "breadboard", qty: 0 },
    { id: "jumper-wires", name: "Jumper Wires", tag: "Conn", meta: "M-M / M-F set", icon: "wires", qty: 0 },
    { id: "led", name: "LED", tag: "Output", meta: "5mm diode (check polarity)", icon: "led", qty: 0 },
    { id: "resistor-220", name: "220Ω Resistor", tag: "Passive", meta: "LED current limiter", icon: "resistor", qty: 0 },
    { id: "hc-sr04", name: "HC-SR04 Ultrasonic Sensor", tag: "Sensor", meta: "5V distance module", icon: "ultrasonic", qty: 0 },
    { id: "buzzer", name: "Buzzer", tag: "Output", meta: "Active or passive piezo", icon: "buzzer", qty: 0 },
    { id: "servo-motor", name: "Servo Motor", tag: "Motion", meta: "SG90 / PWM actuator", icon: "servo", qty: 0 },
    { id: "dht11", name: "DHT11 Sensor", tag: "Sensor", meta: "Temp & humidity", icon: "sensor", qty: 0 }
  ];

  /* ------------------------------------------------------------------------
     Application State
     ------------------------------------------------------------------------ */
  const state = {
    currentStep: 1,
    components: DEFAULT_COMPONENTS.map((item) => ({ ...item })),
    goal: "",
    stream: null,
    isAnalyzing: false,
    isPlanning: false,
    lastSnapshotDataUrl: "",
    lastFeedback: null,
    lastHighlights: [],
    lastSnapshotHighlights: [],
    showOverlays: true,
    lastCheckedStepIndex: null,
    lastAllCompleteAction: false,
    stepHistory: [],
    blueprint: createEmptyBlueprint(),
    handsFree: {
      active: false,
      intervalSeconds: 6,
      secondsRemaining: 6,
      tickTimerId: null,
      inFlight: false,
      lastSpokenKey: "",
      lastSpokenStepKey: "",
      completedState: false
    }
  };

  function createEmptyBlueprint() {
    return {
      projectGoal: "",
      steps: [],
      currentStepIndex: 0,
      completedStepNumbers: [],
      chatHistory: [],
      detectedComponents: []
    };
  }

  /* ------------------------------------------------------------------------
     DOM References
     ------------------------------------------------------------------------ */
  const els = {
    stepPills: document.querySelectorAll(".step-pill"),
    stepPanels: {
      1: document.getElementById("step-1"),
      2: document.getElementById("step-2"),
      3: document.getElementById("step-3")
    },

    // Step 1
    plannerCard: document.querySelector(".planner-card"),
    plannerChatThread: document.getElementById("planner-chat-thread"),
    plannerPromptChips: document.querySelectorAll(".planner-chip"),
    plannerForm: document.getElementById("planner-form"),
    plannerInput: document.getElementById("planner-input"),
    plannerSendBtn: document.getElementById("planner-send-btn"),
    plannerSendLabel: document.getElementById("planner-send-label"),
    plannerError: document.getElementById("planner-error"),
    resetPlanBtn: document.getElementById("reset-plan-btn"),
    blueprintCard: document.getElementById("blueprint-preview-card"),
    blueprintHeading: document.getElementById("blueprint-heading"),
    blueprintProgressBadge: document.getElementById("blueprint-progress-badge"),
    blueprintStartBtn: document.getElementById("blueprint-start-btn"),
    blueprintStepList: document.getElementById("blueprint-step-list"),
    goalInput: document.getElementById("project-goal"),
    quickGoalButtons: document.querySelectorAll(".chip-btn:not(.planner-chip)"),
    componentGrid: document.getElementById("component-grid"),
    cartTotalCount: document.getElementById("cart-total-count"),
    selectedPreview: document.getElementById("selected-preview"),
    clearCartBtn: document.getElementById("clear-cart-btn"),
    customItemForm: document.getElementById("custom-item-form"),
    customItemInput: document.getElementById("custom-item-input"),
    customItemError: document.getElementById("custom-item-error"),
    toCameraBtn: document.getElementById("to-camera-btn"),

    // Step 2
    contextGoalText: document.getElementById("context-goal-text"),
    contextPartsText: document.getElementById("context-parts-text"),
    activeStepBanner: document.getElementById("active-step-banner"),
    activeStepPill: document.getElementById("active-step-pill"),
    activeStepTitle: document.getElementById("active-step-title"),
    activeStepInstruction: document.getElementById("active-step-instruction"),
    activeStepHint: document.getElementById("active-step-hint"),
    prevBlueprintStepBtn: document.getElementById("prev-blueprint-step-btn"),
    nextBlueprintStepBtn: document.getElementById("next-blueprint-step-btn"),
    video: document.getElementById("camera-video"),
    viewportWrapper: document.getElementById("viewport-wrapper"),
    snapshotPreview: document.getElementById("snapshot-preview"),
    cameraOverlayLayer: document.getElementById("camera-overlay-layer"),
    canvas: document.getElementById("capture-canvas"),
    handsfreeLivePill: document.getElementById("handsfree-live-pill"),
    handsfreeLivePillText: document.getElementById("handsfree-live-pill-text"),
    liveCoachBar: document.getElementById("live-coach-bar"),
    liveCoachIcon: document.getElementById("live-coach-icon"),
    liveCoachKicker: document.getElementById("live-coach-kicker"),
    liveCoachTime: document.getElementById("live-coach-time"),
    liveCoachDismissBtn: document.getElementById("live-coach-dismiss-btn"),
    liveCoachSafety: document.getElementById("live-coach-safety"),
    liveCoachInstruction: document.getElementById("live-coach-instruction"),
    liveCoachIssue: document.getElementById("live-coach-issue"),
    handsfreeBar: document.getElementById("handsfree-bar"),
    handsfreeToggleBtn: document.getElementById("handsfree-toggle-btn"),
    handsfreeToggleLabel: document.getElementById("handsfree-toggle-label"),
    handsfreeIntervalSelect: document.getElementById("handsfree-interval-select"),
    handsfreeVoiceToggle: document.getElementById("handsfree-voice-toggle"),
    overlaysToggleBtn: document.getElementById("overlays-toggle-btn"),
    overlaysToggleLabel: document.getElementById("overlays-toggle-label"),
    handsfreeStatusText: document.getElementById("handsfree-status-text"),
    handsfreeRingProgress: document.getElementById("handsfree-ring-progress"),
    cameraStateOverlay: document.getElementById("camera-state-overlay"),
    cameraStateTitle: document.getElementById("camera-state-title"),
    cameraStateMessage: document.getElementById("camera-state-message"),
    retryCameraBtn: document.getElementById("retry-camera-btn"),
    toggleCameraBtn: document.getElementById("toggle-camera-btn"),
    fallbackFileInput: document.getElementById("fallback-file-input"),
    toolbarFileInput: document.getElementById("toolbar-file-input"),
    analyzingOverlay: document.getElementById("analyzing-overlay"),
    checkSetupBtn: document.getElementById("check-setup-btn"),
    cameraErrorBanner: document.getElementById("camera-error-banner"),

    // Step 3
    autoSpeakToggle: document.getElementById("auto-speak-toggle"),
    statusCard: document.getElementById("status-card"),
    statusIcon: document.getElementById("status-icon"),
    statusKicker: document.getElementById("status-kicker"),
    statusTitle: document.getElementById("status-title"),
    feedbackStepBanner: document.getElementById("feedback-step-banner"),
    feedbackStepLabel: document.getElementById("feedback-step-label"),
    feedbackStepName: document.getElementById("feedback-step-name"),
    safetyWarningBox: document.getElementById("safety-warning-box"),
    safetyWarningText: document.getElementById("safety-warning-text"),
    detectedIssueText: document.getElementById("detected-issue-text"),
    nextInstructionText: document.getElementById("next-instruction-text"),
    nextStepPreviewBox: document.getElementById("next-step-preview-box"),
    nextStepBadge: document.getElementById("next-step-badge"),
    nextStepTitle: document.getElementById("next-step-title"),
    nextStepInstruction: document.getElementById("next-step-instruction"),
    speakBtn: document.getElementById("speak-btn"),
    speakBtnLabel: document.getElementById("speak-btn-label"),
    stopSpeakBtn: document.getElementById("stop-speak-btn"),
    recheckPrevStepBtn: document.getElementById("recheck-prev-step-btn"),
    scanAgainBtn: document.getElementById("scan-again-btn"),
    voiceStatusNote: document.getElementById("voice-status-note"),
    feedbackSnapshotImg: document.getElementById("feedback-snapshot-img"),
    snapshotOverlayLayer: document.getElementById("snapshot-overlay-layer"),
    feedbackSnapshotEmpty: document.getElementById("feedback-snapshot-empty"),
    snapshotTimestamp: document.getElementById("snapshot-timestamp"),

    // Step History & Checklist
    historyCountBadge: document.getElementById("history-count-badge"),
    clearHistoryBtn: document.getElementById("clear-history-btn"),
    historyEmptyState: document.getElementById("history-empty-state"),
    stepHistoryList: document.getElementById("step-history-list")
  };

  /* ------------------------------------------------------------------------
     Step Navigation
     ------------------------------------------------------------------------ */
  function goToStep(stepNumber) {
    const target = Number(stepNumber);
    if (![1, 2, 3].includes(target)) return;

    if (target !== 2 && state.handsFree.active) {
      stopHandsFree("Paused");
    }

    state.currentStep = target;

    els.stepPills.forEach((pill) => {
      const isActive = Number(pill.dataset.stepTarget) === target;
      pill.classList.toggle("active", isActive);
      pill.setAttribute("aria-current", isActive ? "step" : "false");
    });

    Object.entries(els.stepPanels).forEach(([num, panel]) => {
      const show = Number(num) === target;
      panel.hidden = !show;
      panel.classList.toggle("active", show);
    });

    if (target === 2) {
      updateContextStrip();
      renderActiveStepBanner();
      // Auto-start rear camera on entry if not already running
      if (!state.stream) {
        startCamera();
      }
    }

    // Scroll gently to top when switching views on mobile
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ------------------------------------------------------------------------
     AI Project Planner & Step-by-Step Blueprint (persisted in localStorage)
     ------------------------------------------------------------------------ */
  function normalizeBlueprintSteps(rawSteps) {
    if (!Array.isArray(rawSteps)) return [];
    return rawSteps
      .filter((step) => step && typeof step === "object")
      .map((step) => ({
        title: typeof step.title === "string" ? step.title.trim() : "",
        instruction: typeof step.instruction === "string" ? step.instruction.trim() : "",
        checkHint: typeof step.checkHint === "string" ? step.checkHint.trim() : ""
      }))
      .filter((step) => step.title || step.instruction)
      .map((step, idx) => ({
        stepNumber: idx + 1,
        title: step.title || `Step ${idx + 1}`,
        instruction: step.instruction || step.title,
        checkHint: step.checkHint || "Check that components and wires match this step clearly."
      }));
  }

  function loadBlueprint() {
    try {
      const raw = window.localStorage.getItem(BLUEPRINT_STORAGE_KEY);
      if (!raw) return createEmptyBlueprint();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return createEmptyBlueprint();

      const steps = normalizeBlueprintSteps(parsed.steps);
      const validNums = new Set(steps.map((s) => s.stepNumber));
      const completedStepNumbers = Array.isArray(parsed.completedStepNumbers)
        ? Array.from(
            new Set(
              parsed.completedStepNumbers
                .map((n) => Number(n))
                .filter((n) => Number.isInteger(n) && validNums.has(n))
            )
          )
        : [];

      const rawIdx = Number(parsed.currentStepIndex);
      const currentStepIndex =
        steps.length > 0 && Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < steps.length
          ? rawIdx
          : 0;

      const chatHistory = Array.isArray(parsed.chatHistory)
        ? parsed.chatHistory
            .filter((m) => m && typeof m === "object" && typeof m.text === "string" && m.text.trim())
            .slice(-MAX_CHAT_HISTORY_ITEMS)
            .map((m) => ({
              role: m.role === "user" ? "user" : "model",
              text: m.text.trim(),
              meta: typeof m.meta === "string" ? m.meta.trim() : ""
            }))
        : [];

      const detectedComponents = Array.isArray(parsed.detectedComponents)
        ? parsed.detectedComponents
            .map((name) => (typeof name === "string" ? name.trim() : ""))
            .filter(Boolean)
        : [];

      return {
        projectGoal: typeof parsed.projectGoal === "string" ? parsed.projectGoal.trim() : "",
        steps,
        currentStepIndex,
        completedStepNumbers,
        chatHistory,
        detectedComponents
      };
    } catch {
      return createEmptyBlueprint();
    }
  }

  function saveBlueprint() {
    try {
      window.localStorage.setItem(BLUEPRINT_STORAGE_KEY, JSON.stringify(state.blueprint));
    } catch {
      // Ignore storage quota or private-browsing errors silently
    }
  }

  function getCurrentBlueprintStep() {
    const { steps, currentStepIndex } = state.blueprint;
    if (!Array.isArray(steps) || steps.length === 0) return null;
    const safeIdx = Math.max(0, Math.min(steps.length - 1, currentStepIndex));
    return steps[safeIdx] || null;
  }

  function getNextBlueprintStep() {
    const { steps, currentStepIndex } = state.blueprint;
    if (!Array.isArray(steps) || steps.length === 0) return null;
    const nextIdx = currentStepIndex + 1;
    return nextIdx < steps.length ? steps[nextIdx] : null;
  }

  function isBlueprintStepCompleted(stepNumber) {
    return state.blueprint.completedStepNumbers.includes(stepNumber);
  }

  function isBlueprintComplete() {
    const { steps, completedStepNumbers } = state.blueprint;
    return (
      steps.length > 0 &&
      steps.every((step) => completedStepNumbers.includes(step.stepNumber))
    );
  }

  function normalizeComponentKey(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/ω/g, "ohm")
      .replace(/ohms\b/g, "ohm")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function findMatchingComponent(rawName) {
    const trimmed = String(rawName || "").trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    const norm = normalizeComponentKey(trimmed);

    // 1. Exact case-insensitive name match
    const exact = state.components.find((comp) => comp.name.toLowerCase() === lower);
    if (exact) return exact;

    // 2. Normalized punctuation/omega-insensitive match
    const normalized = state.components.find((comp) => normalizeComponentKey(comp.name) === norm);
    if (normalized) return normalized;

    // 3. Careful alias matching for the default catalog
    const aliasChecks = [
      { id: "arduino-uno", test: (k) => /\barduino\b/.test(k) && (/\buno\b/.test(k) || !/\b(nano|mega|leonardo|micro)\b/.test(k)) },
      { id: "esp32", test: (k) => /\besp\s*32\b/.test(k) },
      { id: "breadboard", test: (k) => /\bbreadboard\b/.test(k) },
      { id: "jumper-wires", test: (k) => /\bjumper\b|\bdupont\b|\bm\s*m wires?\b|\bm\s*f wires?\b/.test(k) },
      { id: "resistor-220", test: (k) => /\b220\s*(?:ohm|r)?\b/.test(k) && /resistor|220\s*(?:ohm|r)\b/.test(k) },
      { id: "hc-sr04", test: (k) => /\bhc\s*sr\s*04\b|\bultrasonic\b/.test(k) },
      { id: "buzzer", test: (k) => /\bbuzzer\b|\bpiezo\b/.test(k) },
      { id: "servo-motor", test: (k) => /\bservo\b|\bsg\s*90\b/.test(k) },
      { id: "dht11", test: (k) => /\bdht\s*11\b/.test(k) },
      { id: "led", test: (k) => /\bled\b/.test(k) && !/\boled\b/.test(k) }
    ];

    for (const rule of aliasChecks) {
      if (rule.test(norm)) {
        const match = state.components.find((comp) => comp.id === rule.id);
        if (match) return match;
      }
    }

    return null;
  }

  /**
   * Auto-selects matching catalog/existing components (0 -> 1, preserving higher qtys)
   * and appends any missing items as custom component cards.
   */
  function syncComponentsFromPlan(detectedNames) {
    if (!Array.isArray(detectedNames) || detectedNames.length === 0) return [];

    const appliedNames = [];
    const seenIds = new Set();

    detectedNames.forEach((rawName) => {
      const cleanName = String(rawName || "").trim();
      if (!cleanName) return;

      const existing = findMatchingComponent(cleanName);
      if (existing) {
        if (!seenIds.has(existing.id)) {
          existing.qty = Math.max(1, existing.qty);
          seenIds.add(existing.id);
          appliedNames.push(existing.name);
        }
      } else {
        const newId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        state.components.push({
          id: newId,
          name: cleanName,
          tag: "AI Plan",
          meta: "Added by planner",
          icon: "custom",
          qty: 1
        });
        seenIds.add(newId);
        appliedNames.push(cleanName);
      }
    });

    renderComponents();
    return appliedNames;
  }

  function setPlannerError(message) {
    if (!message) {
      els.plannerError.hidden = true;
      els.plannerError.textContent = "";
      return;
    }
    els.plannerError.textContent = message;
    els.plannerError.hidden = false;
  }

  function renderPlannerChat() {
    els.plannerChatThread.innerHTML = "";
    const fragment = document.createDocumentFragment();

    const history = state.blueprint.chatHistory;
    if (history.length === 0 && !state.isPlanning) {
      const welcome = document.createElement("div");
      welcome.className = "chat-msg chat-msg-model";

      const role = document.createElement("span");
      role.className = "chat-msg-role";
      role.textContent = "Assistant";

      const text = document.createElement("p");
      text.className = "chat-msg-text";
      text.textContent =
        "Tell me what you want to build (and which board or sensors you have). I'll select your parts and generate a step-by-step wiring blueprint for the camera checker.";

      welcome.append(role, text);
      fragment.appendChild(welcome);
    } else {
      history.forEach((msg) => {
        const bubble = document.createElement("div");
        bubble.className = `chat-msg ${msg.role === "user" ? "chat-msg-user" : "chat-msg-model"}`;

        const role = document.createElement("span");
        role.className = "chat-msg-role";
        role.textContent = msg.role === "user" ? "You" : "AI Planner";

        const text = document.createElement("p");
        text.className = "chat-msg-text";
        text.textContent = msg.text;

        bubble.append(role, text);

        if (msg.meta) {
          const meta = document.createElement("p");
          meta.className = "chat-msg-meta";
          meta.textContent = msg.meta;
          bubble.appendChild(meta);
        }

        fragment.appendChild(bubble);
      });
    }

    if (state.isPlanning) {
      const loading = document.createElement("div");
      loading.className = "chat-msg chat-msg-model";

      const role = document.createElement("span");
      role.className = "chat-msg-role";
      role.textContent = "AI Planner";

      const body = document.createElement("p");
      body.className = "chat-msg-text chat-msg-loading";

      const spinner = document.createElement("span");
      spinner.className = "mini-spinner";
      spinner.setAttribute("aria-hidden", "true");

      const label = document.createElement("span");
      label.textContent = "Drafting your parts list & step-by-step blueprint...";

      body.append(spinner, label);
      loading.append(role, body);
      fragment.appendChild(loading);
    }

    els.plannerChatThread.appendChild(fragment);
    els.plannerChatThread.scrollTop = els.plannerChatThread.scrollHeight;
    els.resetPlanBtn.hidden = history.length === 0 && state.blueprint.steps.length === 0;
  }

  function renderBlueprintPreview() {
    const { steps, currentStepIndex, completedStepNumbers, projectGoal } = state.blueprint;
    const hasSteps = steps.length > 0;
    els.blueprintCard.hidden = !hasSteps;
    if (!hasSteps) return;

    const doneCount = steps.filter((s) => completedStepNumbers.includes(s.stepNumber)).length;
    const allDone = isBlueprintComplete();
    const activeStep = getCurrentBlueprintStep();

    els.blueprintHeading.textContent = projectGoal || state.goal || "Build Plan";
    els.blueprintProgressBadge.textContent = `${doneCount}/${steps.length} verified`;
    els.blueprintStartBtn.textContent = allDone
      ? "All Steps Verified ✓"
      : `Inspect Step ${activeStep.stepNumber} →`;

    els.blueprintStepList.innerHTML = "";
    const fragment = document.createDocumentFragment();

    steps.forEach((step, idx) => {
      const li = document.createElement("li");
      const isActive = idx === currentStepIndex;
      const isDone = isBlueprintStepCompleted(step.stepNumber);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `blueprint-step${isActive ? " is-active" : ""}${isDone ? " is-done" : ""}`;
      btn.setAttribute("aria-current", isActive ? "step" : "false");
      btn.addEventListener("click", () => selectBlueprintStep(idx));

      const num = document.createElement("span");
      num.className = "bp-num";
      num.textContent = isDone ? "✓" : String(step.stepNumber);

      const body = document.createElement("div");
      body.className = "bp-body";

      const head = document.createElement("div");
      head.className = "bp-head";

      const title = document.createElement("span");
      title.className = "bp-title";
      title.textContent = step.title;
      head.appendChild(title);

      if (isActive && !allDone) {
        const badge = document.createElement("span");
        badge.className = "bp-badge bp-badge-active";
        badge.textContent = "Active";
        head.appendChild(badge);
      } else if (isDone) {
        const badge = document.createElement("span");
        badge.className = "bp-badge bp-badge-done";
        badge.textContent = "Verified";
        head.appendChild(badge);
      }

      const instruction = document.createElement("p");
      instruction.className = "bp-instruction";
      instruction.textContent = step.instruction;

      const check = document.createElement("p");
      check.className = "bp-check";
      const strong = document.createElement("strong");
      strong.textContent = "Camera check: ";
      check.append(strong, document.createTextNode(step.checkHint));

      body.append(head, instruction, check);
      btn.append(num, body);
      li.appendChild(btn);
      fragment.appendChild(li);
    });

    els.blueprintStepList.appendChild(fragment);
  }

  function updateCheckSetupButtonLabel() {
    const activeStep = getCurrentBlueprintStep();
    const label = activeStep ? `Check Step ${activeStep.stepNumber}` : "Check My Setup";
    const iconSvg = els.checkSetupBtn.querySelector("svg");
    els.checkSetupBtn.innerHTML = "";
    if (iconSvg) {
      els.checkSetupBtn.appendChild(iconSvg);
    }
    els.checkSetupBtn.appendChild(document.createTextNode(` ${label}`));
  }

  function renderActiveStepBanner() {
    const { steps, currentStepIndex } = state.blueprint;
    const hasSteps = steps.length > 0;
    els.activeStepBanner.hidden = !hasSteps;
    updateCheckSetupButtonLabel();

    if (!hasSteps) return;

    const allDone = isBlueprintComplete();
    const step = getCurrentBlueprintStep();
    els.activeStepBanner.classList.toggle("all-done", allDone);

    if (allDone) {
      els.activeStepPill.textContent = `All ${steps.length} steps verified`;
      els.activeStepTitle.textContent = "Blueprint Complete";
      els.activeStepInstruction.textContent =
        "Every step in your blueprint has been verified. You can still re-check any step below or double-check wiring before powering on.";
      els.activeStepHint.textContent = "";
    } else {
      els.activeStepPill.textContent = `Step ${step.stepNumber} of ${steps.length}`;
      els.activeStepTitle.textContent = step.title;
      els.activeStepInstruction.textContent = step.instruction;
      els.activeStepHint.innerHTML = "";
      const strong = document.createElement("strong");
      strong.textContent = "Look for: ";
      els.activeStepHint.append(strong, document.createTextNode(step.checkHint));
    }

    els.prevBlueprintStepBtn.disabled = currentStepIndex <= 0;
    els.nextBlueprintStepBtn.disabled = currentStepIndex >= steps.length - 1;
  }

  function selectBlueprintStep(index) {
    const { steps } = state.blueprint;
    if (!steps.length) return;
    const clamped = Math.max(0, Math.min(steps.length - 1, index));
    state.blueprint.currentStepIndex = clamped;
    state.handsFree.completedState = false;
    state.handsFree.lastSpokenKey = "";
    state.handsFree.lastSpokenStepKey = "";
    clearCameraOverlays();
    saveBlueprint();
    renderBlueprintPreview();
    renderActiveStepBanner();
    updateHandsFreeUi();
  }

  function resetBlueprint() {
    state.blueprint = createEmptyBlueprint();
    state.lastCheckedStepIndex = null;
    state.lastAllCompleteAction = false;
    state.handsFree.completedState = false;
    state.handsFree.lastSpokenKey = "";
    state.handsFree.lastSpokenStepKey = "";
    els.liveCoachBar.hidden = true;
    clearCameraOverlays();
    setPlannerError("");
    try {
      window.localStorage.removeItem(BLUEPRINT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    renderPlannerChat();
    renderBlueprintPreview();
    renderActiveStepBanner();
    updateHandsFreeUi("Paused");
  }

  async function handlePlannerSubmit(event) {
    event.preventDefault();
    if (state.isPlanning) return;

    const message = els.plannerInput.value.trim();
    if (!message) {
      setPlannerError("Describe the project you want to build first.");
      els.plannerInput.focus();
      return;
    }

    setPlannerError("");
    const priorHistory = state.blueprint.chatHistory.map(({ role, text }) => ({ role, text }));

    state.blueprint.chatHistory.push({ role: "user", text: message, meta: "" });
    if (state.blueprint.chatHistory.length > MAX_CHAT_HISTORY_ITEMS) {
      state.blueprint.chatHistory = state.blueprint.chatHistory.slice(-MAX_CHAT_HISTORY_ITEMS);
    }

    els.plannerInput.value = "";
    state.isPlanning = true;
    els.plannerSendBtn.disabled = true;
    els.plannerInput.disabled = true;
    els.plannerSendLabel.textContent = "Planning...";
    renderPlannerChat();

    try {
      const response = await fetch(ANALYZE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "plan",
          message,
          chatHistory: priorHistory,
          availableComponents: state.components.map((comp) => comp.name),
          projectGoal: els.goalInput.value.trim()
        })
      });

      const data = await response.json().catch(() => null);
      if (!response.ok) {
        const errorMsg =
          data && data.error
            ? data.error
            : `Planner request failed (HTTP ${response.status}). Make sure you're running via "netlify dev" or Netlify with GEMINI_API_KEY set.`;
        throw new Error(errorMsg);
      }

      const replyText =
        typeof data.reply === "string" && data.reply.trim()
          ? data.reply.trim()
          : "I created a build plan and selected your matching components.";

      const goalTitle = typeof data.projectGoal === "string" ? data.projectGoal.trim() : "";
      if (goalTitle) {
        state.blueprint.projectGoal = goalTitle;
        state.goal = goalTitle;
        els.goalInput.value = goalTitle;
      }

      const detected = Array.isArray(data.detectedComponents) ? data.detectedComponents : [];
      const syncedNames = syncComponentsFromPlan(detected);
      if (syncedNames.length > 0) {
        state.blueprint.detectedComponents = syncedNames;
      }

      const generatedSteps = normalizeBlueprintSteps(data.steps);
      if (generatedSteps.length > 0) {
        state.blueprint.steps = generatedSteps;
        state.blueprint.currentStepIndex = 0;
        state.blueprint.completedStepNumbers = [];
      }

      const metaParts = [];
      if (syncedNames.length > 0) {
        metaParts.push(`Parts synced: ${syncedNames.length}`);
      }
      if (generatedSteps.length > 0) {
        metaParts.push(`Blueprint: ${generatedSteps.length} steps`);
      }

      state.blueprint.chatHistory.push({
        role: "model",
        text: replyText,
        meta: metaParts.join(" · ")
      });
      if (state.blueprint.chatHistory.length > MAX_CHAT_HISTORY_ITEMS) {
        state.blueprint.chatHistory = state.blueprint.chatHistory.slice(-MAX_CHAT_HISTORY_ITEMS);
      }

      saveBlueprint();
      updateContextStrip();
      renderBlueprintPreview();
      renderActiveStepBanner();
    } catch (err) {
      console.error("Project planner error:", err);
      // Roll back the failed user turn so retrying doesn't duplicate it
      state.blueprint.chatHistory.pop();
      els.plannerInput.value = message;
      setPlannerError(err.message || "Could not generate a project plan. Please try again.");
    } finally {
      state.isPlanning = false;
      els.plannerSendBtn.disabled = false;
      els.plannerInput.disabled = false;
      els.plannerSendLabel.textContent = "Plan Build";
      renderPlannerChat();
    }
  }

  /* ------------------------------------------------------------------------
     Step 1: Component Cart Rendering & Actions
     ------------------------------------------------------------------------ */
  function getSelectedComponents() {
    return state.components.filter((item) => item.qty > 0);
  }

  function formatSelectedSummary() {
    const selected = getSelectedComponents();
    if (selected.length === 0) return "None selected";
    return selected.map((item) => `${item.name} ×${item.qty}`).join(", ");
  }

  function updateCartSummary() {
    const selected = getSelectedComponents();
    const totalCount = selected.reduce((sum, item) => sum + item.qty, 0);

    els.cartTotalCount.textContent = String(totalCount);
    els.clearCartBtn.hidden = totalCount === 0;
    els.selectedPreview.textContent =
      totalCount === 0
        ? "No components selected yet."
        : `Cart: ${formatSelectedSummary()}`;
  }

  function updateContextStrip() {
    const goalText = els.goalInput.value.trim();
    state.goal = goalText;
    els.contextGoalText.textContent = goalText || "General circuit inspection";
    els.contextPartsText.textContent = formatSelectedSummary();
  }

  function renderComponents() {
    const fragment = document.createDocumentFragment();

    state.components.forEach((item) => {
      const card = document.createElement("article");
      card.className = `component-card${item.qty > 0 ? " selected" : ""}`;
      card.setAttribute("role", "listitem");

      const top = document.createElement("div");
      top.className = "component-top";

      const tag = document.createElement("span");
      tag.className = "component-tag";
      tag.textContent = item.tag;

      const iconWrap = document.createElement("div");
      iconWrap.className = "component-icon";
      iconWrap.setAttribute("aria-hidden", "true");
      iconWrap.innerHTML = ICONS[item.icon] || ICONS.custom;

      const name = document.createElement("h3");
      name.className = "component-name";
      name.textContent = item.name;

      const meta = document.createElement("p");
      meta.className = "component-meta";
      meta.textContent = item.meta;

      top.append(tag, iconWrap, name, meta);

      const qtyControl = document.createElement("div");
      qtyControl.className = "qty-control";

      const minusBtn = document.createElement("button");
      minusBtn.type = "button";
      minusBtn.className = "qty-btn";
      minusBtn.textContent = "−";
      minusBtn.disabled = item.qty === 0;
      minusBtn.setAttribute("aria-label", `Decrease quantity of ${item.name}`);
      minusBtn.addEventListener("click", () => changeQuantity(item.id, -1));

      const qtyVal = document.createElement("span");
      qtyVal.className = "qty-value";
      qtyVal.textContent = String(item.qty);
      qtyVal.setAttribute("aria-label", `${item.name} quantity`);

      const plusBtn = document.createElement("button");
      plusBtn.type = "button";
      plusBtn.className = "qty-btn";
      plusBtn.textContent = "+";
      plusBtn.setAttribute("aria-label", `Increase quantity of ${item.name}`);
      plusBtn.addEventListener("click", () => changeQuantity(item.id, 1));

      qtyControl.append(minusBtn, qtyVal, plusBtn);
      card.append(top, qtyControl);
      fragment.appendChild(card);
    });

    els.componentGrid.innerHTML = "";
    els.componentGrid.appendChild(fragment);
    updateCartSummary();
  }

  function changeQuantity(id, delta) {
    const item = state.components.find((comp) => comp.id === id);
    if (!item) return;

    item.qty = Math.max(0, Math.min(99, item.qty + delta));
    renderComponents();
  }

  function handleCustomItemSubmit(event) {
    event.preventDefault();
    const rawName = els.customItemInput.value.trim();

    if (!rawName) {
      els.customItemError.textContent = "Enter a component name first.";
      els.customItemError.hidden = false;
      els.customItemInput.focus();
      return;
    }

    els.customItemError.hidden = true;

    // If an item with the same name already exists, increment its quantity
    const existing = state.components.find(
      (comp) => comp.name.toLowerCase() === rawName.toLowerCase()
    );
    if (existing) {
      existing.qty = Math.min(99, existing.qty + 1);
    } else {
      state.components.push({
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: rawName,
        tag: "Custom",
        meta: "Added by you",
        icon: "custom",
        qty: 1
      });
    }

    els.customItemInput.value = "";
    renderComponents();
  }

  function clearCart() {
    state.components.forEach((item) => {
      item.qty = 0;
    });
    renderComponents();
  }

  /* ------------------------------------------------------------------------
     Step 2: Live Camera Workbench & Snapshot Capture
     ------------------------------------------------------------------------ */
  function setCameraError(message) {
    if (!message) {
      els.cameraErrorBanner.hidden = true;
      els.cameraErrorBanner.textContent = "";
      return;
    }
    els.cameraErrorBanner.textContent = message;
    els.cameraErrorBanner.hidden = false;
  }

  function showCameraOverlay(title, message, buttonLabel = "Start Camera") {
    els.cameraStateTitle.textContent = title;
    els.cameraStateMessage.textContent = message;
    els.retryCameraBtn.textContent = buttonLabel;
    els.cameraStateOverlay.hidden = false;
  }

  async function startCamera() {
    setCameraError("");

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showCameraOverlay(
        "Camera unavailable",
        "Your browser cannot access the camera here (requires HTTPS or localhost). You can still upload a snapshot below.",
        "Retry Camera"
      );
      els.checkSetupBtn.disabled = true;
      return;
    }

    stopCamera(true);
    els.snapshotPreview.hidden = true;

    try {
      let mediaStream;
      try {
        // Primary request: rear camera on mobile, webcam on desktop
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false
        });
      } catch (constraintErr) {
        // Only fall back to generic camera if constraint isn't supported
        if (
          constraintErr.name === "OverconstrainedError" ||
          constraintErr.name === "ConstraintNotSatisfiedError"
        ) {
          mediaStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false
          });
        } else {
          throw constraintErr;
        }
      }

      state.stream = mediaStream;
      els.video.srcObject = mediaStream;
      await els.video.play();

      els.cameraStateOverlay.hidden = true;
      els.toggleCameraBtn.textContent = "Stop Camera";
      els.checkSetupBtn.disabled = false;
      els.handsfreeToggleBtn.disabled = false;
    } catch (err) {
      console.error("Camera access error:", err);
      let friendlyMsg = "Could not start the camera. Check permissions or upload a photo instead.";
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        friendlyMsg = "Camera permission was denied. Allow camera access in your browser settings or upload a photo.";
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        friendlyMsg = "No camera device was detected. Connect a webcam or upload a photo of your circuit.";
      } else if (err.name === "NotReadableError") {
        friendlyMsg = "Camera is already in use by another app or tab. Close it and try again.";
      }

      showCameraOverlay("Camera offline", friendlyMsg, "Try Again");
      els.toggleCameraBtn.textContent = "Start Camera";
      els.checkSetupBtn.disabled = true;
      els.handsfreeToggleBtn.disabled = true;
    }
  }

  function stopCamera(silent = false) {
    if (state.handsFree.active) {
      stopHandsFree("Paused");
    }
    clearCameraOverlays();
    if (state.stream) {
      state.stream.getTracks().forEach((track) => track.stop());
      state.stream = null;
    }
    els.video.srcObject = null;
    els.toggleCameraBtn.textContent = "Start Camera";
    els.checkSetupBtn.disabled = true;
    els.handsfreeToggleBtn.disabled = true;

    if (!silent) {
      showCameraOverlay(
        "Camera paused",
        "Tap Start Camera to resume live inspection or upload a snapshot.",
        "Start Camera"
      );
    }
  }

  /* ------------------------------------------------------------------------
     Phase 3: Visual Part Highlighting & Bounding Box Overlays
     ------------------------------------------------------------------------ */
  function normalizeHighlights(rawHighlights) {
    if (!Array.isArray(rawHighlights)) return [];
    const validTypes = new Set(["component", "target", "warning"]);
    const normalized = [];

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

      normalized.push({ label, type, box_2d: [ymin, xmin, ymax, xmax] });
      if (normalized.length >= 6) break;
    }

    return normalized;
  }

  function renderHighlights(layerEl, highlights) {
    if (!layerEl) return;
    layerEl.innerHTML = "";
    layerEl.classList.toggle("is-hidden", !state.showOverlays);

    const items = normalizeHighlights(highlights);
    if (items.length === 0) return;

    const fragment = document.createDocumentFragment();
    items.forEach(({ label, type, box_2d }) => {
      const [ymin, xmin, ymax, xmax] = box_2d;
      const box = document.createElement("div");
      box.className = `highlight-box type-${type}`;
      box.style.top = `${ymin / 10}%`;
      box.style.left = `${xmin / 10}%`;
      box.style.height = `${(ymax - ymin) / 10}%`;
      box.style.width = `${(xmax - xmin) / 10}%`;

      const tag = document.createElement("span");
      tag.className = `highlight-tag${ymin < 60 ? " tag-inside" : ""}`;
      tag.textContent = label;

      box.appendChild(tag);
      fragment.appendChild(box);
    });

    layerEl.appendChild(fragment);
  }

  function clearCameraOverlays() {
    state.lastHighlights = [];
    if (els.cameraOverlayLayer) {
      els.cameraOverlayLayer.innerHTML = "";
    }
  }

  function updateOverlaysToggleUi() {
    const on = Boolean(state.showOverlays);
    els.overlaysToggleBtn.classList.toggle("is-on", on);
    els.overlaysToggleBtn.setAttribute("aria-pressed", on ? "true" : "false");
    els.overlaysToggleLabel.textContent = on ? "Overlays ON" : "Overlays OFF";

    els.cameraOverlayLayer.classList.toggle("is-hidden", !on);
    els.snapshotOverlayLayer.classList.toggle("is-hidden", !on);
  }

  function toggleOverlays() {
    state.showOverlays = !state.showOverlays;
    updateOverlaysToggleUi();
  }

  /* ------------------------------------------------------------------------
     Phase 2: Hands-Free Tripod Mode (continuous live auto-inspection loop)
     ------------------------------------------------------------------------ */
  let audioCtx = null;

  function playChimeNotes(notes) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) {
        audioCtx = new AudioCtx();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }

      const now = audioCtx.currentTime;
      notes.forEach(({ freq, start, duration, gain }) => {
        const osc = audioCtx.createOscillator();
        const amp = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + start);
        amp.gain.setValueAtTime(0.0001, now + start);
        amp.gain.exponentialRampToValueAtTime(gain, now + start + 0.02);
        amp.gain.exponentialRampToValueAtTime(0.0001, now + start + duration);
        osc.connect(amp);
        amp.connect(audioCtx.destination);
        osc.start(now + start);
        osc.stop(now + start + duration + 0.02);
      });
    } catch {
      // Ignore Web Audio errors when autoplay/audio context is blocked
    }
  }

  function playSuccessChime() {
    playChimeNotes([
      { freq: 523.25, start: 0, duration: 0.14, gain: 0.09 },
      { freq: 659.25, start: 0.12, duration: 0.22, gain: 0.09 }
    ]);
  }

  function playCompleteChime() {
    playChimeNotes([
      { freq: 523.25, start: 0, duration: 0.16, gain: 0.09 },
      { freq: 659.25, start: 0.13, duration: 0.16, gain: 0.09 },
      { freq: 783.99, start: 0.26, duration: 0.34, gain: 0.11 }
    ]);
  }

  function normalizeSpeechKey(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function setHandsFreeRingProgress(fraction) {
    const clamped = Math.max(0, Math.min(1, fraction));
    const offset = HANDSFREE_RING_CIRCUMFERENCE * (1 - clamped);
    els.handsfreeRingProgress.style.strokeDashoffset = offset.toFixed(2);
  }

  function updateHandsFreeUi(statusLabel) {
    const hf = state.handsFree;
    const isChecking = hf.active && (hf.inFlight || state.isAnalyzing);
    const activeStep = getCurrentBlueprintStep();

    els.handsfreeBar.classList.toggle("is-running", hf.active);
    els.handsfreeBar.classList.toggle("is-complete", hf.completedState && !hf.active);

    els.viewportWrapper.classList.toggle("handsfree-active", hf.active && !isChecking);
    els.viewportWrapper.classList.toggle("handsfree-checking", isChecking);
    els.viewportWrapper.classList.toggle("handsfree-complete", hf.completedState && !hf.active);

    els.handsfreeToggleBtn.classList.toggle("is-running", hf.active);
    els.handsfreeToggleBtn.innerHTML = "";
    els.handsfreeToggleBtn.insertAdjacentHTML("beforeend", hf.active ? HANDSFREE_STOP_ICON : HANDSFREE_PLAY_ICON);
    const labelSpan = document.createElement("span");
    labelSpan.id = "handsfree-toggle-label";
    labelSpan.textContent = hf.active ? "Stop Hands-Free" : "Start Hands-Free";
    els.handsfreeToggleBtn.appendChild(labelSpan);
    els.handsfreeToggleBtn.disabled = !state.stream && !hf.active;

    if (hf.active) {
      els.handsfreeLivePill.hidden = false;
      els.handsfreeLivePill.classList.toggle("checking", isChecking);
      els.handsfreeLivePill.classList.remove("complete");
      els.handsfreeLivePillText.textContent = isChecking
        ? activeStep
          ? `CHECKING STEP ${activeStep.stepNumber}`
          : "CHECKING SETUP"
        : `TRIPOD LIVE · ${hf.secondsRemaining}s`;
    } else if (hf.completedState) {
      els.handsfreeLivePill.hidden = false;
      els.handsfreeLivePill.classList.remove("checking");
      els.handsfreeLivePill.classList.add("complete");
      els.handsfreeLivePillText.textContent = "BUILD COMPLETE";
    } else {
      els.handsfreeLivePill.hidden = true;
      els.handsfreeLivePill.classList.remove("checking", "complete");
    }

    if (typeof statusLabel === "string") {
      els.handsfreeStatusText.textContent = statusLabel;
    } else if (isChecking) {
      els.handsfreeStatusText.textContent = activeStep
        ? `Checking Step ${activeStep.stepNumber}...`
        : "Checking setup...";
    } else if (hf.active) {
      els.handsfreeStatusText.textContent = `Scanning in ${hf.secondsRemaining}s...`;
    } else if (hf.completedState) {
      els.handsfreeStatusText.textContent = "All steps verified!";
    } else {
      els.handsfreeStatusText.textContent = "Paused";
    }

    if (hf.completedState && !hf.active) {
      setHandsFreeRingProgress(1);
    } else if (isChecking) {
      setHandsFreeRingProgress(1);
    } else if (hf.active) {
      const elapsed = hf.intervalSeconds - hf.secondsRemaining;
      setHandsFreeRingProgress(elapsed / Math.max(1, hf.intervalSeconds));
    } else {
      setHandsFreeRingProgress(0);
    }
  }

  function renderLiveCoachBar({ variant, kicker, instruction, issue = "", safetyWarning = "" }) {
    els.liveCoachBar.hidden = false;
    els.liveCoachBar.classList.remove("coach-correct", "coach-warning", "coach-complete", "coach-error");
    els.liveCoachBar.classList.add(`coach-${variant}`);

    els.liveCoachIcon.innerHTML =
      variant === "correct" || variant === "complete"
        ? STATUS_ICONS.correct
        : STATUS_ICONS.warning;

    els.liveCoachKicker.textContent = kicker;
    els.liveCoachTime.textContent = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });

    if (safetyWarning) {
      els.liveCoachSafety.textContent = `Safety warning: ${safetyWarning}`;
      els.liveCoachSafety.hidden = false;
    } else {
      els.liveCoachSafety.hidden = true;
      els.liveCoachSafety.textContent = "";
    }

    els.liveCoachInstruction.textContent = instruction;

    if (issue) {
      els.liveCoachIssue.textContent = issue;
      els.liveCoachIssue.hidden = false;
    } else {
      els.liveCoachIssue.hidden = true;
      els.liveCoachIssue.textContent = "";
    }
  }

  function stopHandsFree(statusLabel = "Paused", markComplete = false) {
    if (state.handsFree.tickTimerId !== null) {
      window.clearInterval(state.handsFree.tickTimerId);
      state.handsFree.tickTimerId = null;
    }
    state.handsFree.active = false;
    state.handsFree.completedState = Boolean(markComplete);
    state.handsFree.secondsRemaining = state.handsFree.intervalSeconds;
    clearCameraOverlays();
    updateHandsFreeUi(statusLabel);
  }

  function startHandsFree() {
    setCameraError("");

    if (!state.stream) {
      setCameraError("Start the camera first to enable Hands-Free Tripod Mode.");
      return;
    }

    if (isBlueprintComplete()) {
      state.handsFree.completedState = true;
      renderLiveCoachBar({
        variant: "complete",
        kicker: "Build Complete!",
        instruction: `All ${state.blueprint.steps.length} blueprint steps are already verified. Select a step to re-check or reset your plan.`
      });
      updateHandsFreeUi("All steps verified!");
      return;
    }

    if (state.handsFree.tickTimerId !== null) {
      window.clearInterval(state.handsFree.tickTimerId);
    }

    state.handsFree.active = true;
    state.handsFree.completedState = false;
    state.handsFree.lastSpokenKey = "";
    state.handsFree.lastSpokenStepKey = "";
    state.handsFree.secondsRemaining = state.handsFree.intervalSeconds;

    state.handsFree.tickTimerId = window.setInterval(tickHandsFree, 1000);
    updateHandsFreeUi();
    // Kick off the first inspection immediately so feedback feels responsive
    runHandsFreeScan();
  }

  function toggleHandsFree() {
    if (state.handsFree.active) {
      stopHandsFree("Paused");
    } else {
      startHandsFree();
    }
  }

  function tickHandsFree() {
    const hf = state.handsFree;
    if (!hf.active) {
      stopHandsFree("Paused");
      return;
    }

    if (!state.stream || state.currentStep !== 2) {
      stopHandsFree("Paused");
      return;
    }

    // Strict overlap protection: wait cleanly while an inspection is still running
    if (state.isAnalyzing || hf.inFlight) {
      updateHandsFreeUi();
      return;
    }

    hf.secondsRemaining = Math.max(0, hf.secondsRemaining - 1);
    if (hf.secondsRemaining <= 0) {
      runHandsFreeScan();
    } else {
      updateHandsFreeUi();
    }
  }

  async function runHandsFreeScan() {
    const hf = state.handsFree;
    if (!hf.active || !state.stream || state.isAnalyzing || hf.inFlight) {
      return;
    }

    hf.inFlight = true;
    updateHandsFreeUi();

    try {
      const snapshot = captureVideoSnapshot();
      await analyzeSnapshot(snapshot, { handsFree: true });
    } catch (err) {
      console.warn("Hands-free capture error:", err);
      renderLiveCoachBar({
        variant: "error",
        kicker: "Scan paused momentarily",
        instruction: err.message || "Could not capture camera frame. Will retry on next cycle."
      });
    } finally {
      hf.inFlight = false;
      if (hf.active) {
        hf.secondsRemaining = hf.intervalSeconds;
        updateHandsFreeUi();
      }
    }
  }

  /**
   * Captures the current video frame onto a hidden canvas and encodes it as
   * a resized JPEG data URL (base64) to keep Netlify payloads fast and small.
   */
  function captureVideoSnapshot() {
    const videoWidth = els.video.videoWidth;
    const videoHeight = els.video.videoHeight;

    if (!videoWidth || !videoHeight) {
      throw new Error("Camera stream is still warming up. Wait a moment and try again.");
    }

    const scale = videoWidth > MAX_CAPTURE_WIDTH ? MAX_CAPTURE_WIDTH / videoWidth : 1;
    const targetWidth = Math.round(videoWidth * scale);
    const targetHeight = Math.round(videoHeight * scale);

    els.canvas.width = targetWidth;
    els.canvas.height = targetHeight;

    const ctx = els.canvas.getContext("2d");
    ctx.drawImage(els.video, 0, 0, targetWidth, targetHeight);

    return els.canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  }

  /**
   * Converts an uploaded image file into a resized JPEG base64 data URL.
   */
  function fileToJpegBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Failed to read the selected image."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("The selected file is not a valid image."));
        img.onload = () => {
          const scale = img.width > MAX_CAPTURE_WIDTH ? MAX_CAPTURE_WIDTH / img.width : 1;
          const targetWidth = Math.round(img.width * scale);
          const targetHeight = Math.round(img.height * scale);

          els.canvas.width = targetWidth;
          els.canvas.height = targetHeight;
          const ctx = els.canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
          resolve(els.canvas.toDataURL("image/jpeg", JPEG_QUALITY));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function analyzeSnapshot(imageBase64, options = {}) {
    const handsFree = Boolean(options && options.handsFree);
    if (state.isAnalyzing) return;

    state.isAnalyzing = true;
    state.lastSnapshotDataUrl = imageBase64;
    setCameraError("");

    if (handsFree) {
      // Keep the live video visible during tripod auto-inspection
      els.cameraStateOverlay.hidden = true;
      updateHandsFreeUi();
    } else {
      // Show frozen snapshot while waiting for manual check
      els.snapshotPreview.src = imageBase64;
      els.snapshotPreview.hidden = false;
      els.cameraStateOverlay.hidden = true;
      els.analyzingOverlay.hidden = false;
      els.checkSetupBtn.disabled = true;
    }

    const activeStep = getCurrentBlueprintStep();
    const activeStepIndexAtCapture = state.blueprint.currentStepIndex;

    const payload = {
      action: "inspect",
      imageBase64,
      components: getSelectedComponents().map((item) => ({
        name: item.name,
        qty: item.qty
      })),
      goal: els.goalInput.value.trim() || "General breadboard circuit inspection"
    };

    if (activeStep) {
      payload.currentStep = {
        stepNumber: activeStep.stepNumber,
        title: activeStep.title,
        instruction: activeStep.instruction,
        checkHint: activeStep.checkHint
      };
    }

    try {
      const response = await fetch(ANALYZE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const errorMsg =
          data && data.error
            ? data.error
            : `Analysis request failed (HTTP ${response.status}). Make sure the site is deployed on Netlify or running via "netlify dev" with GEMINI_API_KEY set.`;
        throw new Error(errorMsg);
      }

      const normalized = {
        step_correct: Boolean(data.step_correct),
        detected_issue: typeof data.detected_issue === "string" ? data.detected_issue.trim() : "",
        next_instruction:
          typeof data.next_instruction === "string" && data.next_instruction.trim()
            ? data.next_instruction.trim()
            : "Adjust the camera directly over the board and check again.",
        safety_warning: typeof data.safety_warning === "string" ? data.safety_warning.trim() : "",
        highlights: normalizeHighlights(data.highlights)
      };

      const stepContext = {
        checkedStep: activeStep,
        checkedIndex: activeStep ? activeStepIndexAtCapture : null,
        advanced: false,
        nextStep: null,
        allComplete: false
      };

      if (activeStep && normalized.step_correct) {
        if (!state.blueprint.completedStepNumbers.includes(activeStep.stepNumber)) {
          state.blueprint.completedStepNumbers.push(activeStep.stepNumber);
        }

        const totalSteps = state.blueprint.steps.length;
        // Advance to next incomplete step after the one just verified, or wrap to any earlier incomplete step
        let nextIncompleteIdx = -1;
        for (let i = activeStepIndexAtCapture + 1; i < totalSteps; i++) {
          if (!state.blueprint.completedStepNumbers.includes(state.blueprint.steps[i].stepNumber)) {
            nextIncompleteIdx = i;
            break;
          }
        }
        if (nextIncompleteIdx === -1) {
          nextIncompleteIdx = state.blueprint.steps.findIndex(
            (step) => !state.blueprint.completedStepNumbers.includes(step.stepNumber)
          );
        }

        if (nextIncompleteIdx !== -1) {
          state.blueprint.currentStepIndex = nextIncompleteIdx;
          stepContext.advanced = true;
          stepContext.nextStep = state.blueprint.steps[nextIncompleteIdx];
        } else {
          stepContext.advanced = true;
          stepContext.allComplete = true;
        }

        saveBlueprint();
        renderBlueprintPreview();
        renderActiveStepBanner();
      }

      state.lastFeedback = normalized;
      state.lastHighlights = normalized.highlights;
      state.lastSnapshotHighlights = normalized.highlights;
      state.lastCheckedStepIndex = stepContext.checkedIndex;
      state.lastAllCompleteAction = Boolean(stepContext.allComplete);
      renderFeedback(normalized, imageBase64, stepContext);
      renderHighlights(els.cameraOverlayLayer, normalized.highlights);
      if (normalized.step_correct) {
        const logGoal = activeStep
          ? `Step ${activeStep.stepNumber} (${activeStep.title})`
          : payload.goal;
        logVerifiedStep(normalized, logGoal, activeStep);
      }

      if (handsFree) {
        const stepKey = activeStep ? `step-${activeStep.stepNumber}` : "general";
        const autoSpeakOn = els.autoSpeakToggle.checked;

        if (stepContext.allComplete && activeStep) {
          playCompleteChime();
          renderLiveCoachBar({
            variant: "complete",
            kicker: "Build Complete!",
            instruction: `All ${state.blueprint.steps.length} steps verified! Double-check polarity and power before turning on.`,
            safetyWarning: normalized.safety_warning
          });
          if (autoSpeakOn) {
            speakInstruction(
              `Build complete! Step ${activeStep.stepNumber} verified and all ${state.blueprint.steps.length} steps are done. Double-check polarity before powering on.`
            );
          }
          stopHandsFree("All steps verified!", true);
        } else if (normalized.step_correct) {
          playSuccessChime();
          const verifiedLabel = activeStep
            ? `Step ${activeStep.stepNumber} Verified!`
            : "Setup Verified!";
          const nextCoachText = stepContext.nextStep
            ? `Next: Step ${stepContext.nextStep.stepNumber} — ${stepContext.nextStep.title}. ${stepContext.nextStep.instruction}`
            : normalized.next_instruction;
          renderLiveCoachBar({
            variant: "correct",
            kicker: verifiedLabel,
            instruction: nextCoachText,
            safetyWarning: normalized.safety_warning
          });
          state.handsFree.lastSpokenKey = "";
          state.handsFree.lastSpokenStepKey = stepContext.nextStep
            ? `step-${stepContext.nextStep.stepNumber}`
            : stepKey;
          if (autoSpeakOn) {
            const spoken = stepContext.nextStep
              ? `Step ${activeStep.stepNumber} verified! Next step: ${stepContext.nextStep.title}. ${stepContext.nextStep.instruction}`
              : `Step verified! ${normalized.next_instruction}`;
            speakInstruction(spoken);
          }
        } else {
          const coachKicker = activeStep
            ? `Step ${activeStep.stepNumber} · Adjust`
            : "Adjust Setup";
          renderLiveCoachBar({
            variant: "warning",
            kicker: coachKicker,
            instruction: normalized.next_instruction,
            issue: normalized.detected_issue,
            safetyWarning: normalized.safety_warning
          });

          if (autoSpeakOn) {
            const speechCandidate = normalized.safety_warning
              ? `Safety warning: ${normalized.safety_warning}. ${normalized.next_instruction}`
              : normalized.next_instruction;
            const spokenKey = normalizeSpeechKey(speechCandidate);
            const isDuplicate =
              spokenKey === state.handsFree.lastSpokenKey &&
              stepKey === state.handsFree.lastSpokenStepKey;

            if (!isDuplicate && spokenKey) {
              state.handsFree.lastSpokenKey = spokenKey;
              state.handsFree.lastSpokenStepKey = stepKey;
              speakInstruction(speechCandidate);
            }
          }
        }
      } else {
        goToStep(3);

        if (els.autoSpeakToggle.checked) {
          let spokenText = normalized.next_instruction;
          if (stepContext.advanced && stepContext.nextStep) {
            spokenText = `Step ${activeStep.stepNumber} verified! Next up, step ${stepContext.nextStep.stepNumber}: ${stepContext.nextStep.title}. ${stepContext.nextStep.instruction}`;
          } else if (stepContext.allComplete && activeStep) {
            spokenText = `Step ${activeStep.stepNumber} verified! All blueprint steps are now complete. ${normalized.next_instruction}`;
          }
          speakInstruction(spokenText);
        }
      }
    } catch (err) {
      console.error("Setup check failed:", err);
      const errMsg = err.message || "Could not analyze snapshot. Please try again.";
      if (handsFree) {
        renderLiveCoachBar({
          variant: "error",
          kicker: "Retrying next cycle",
          instruction: errMsg
        });
      } else {
        setCameraError(errMsg);
      }
    } finally {
      state.isAnalyzing = false;
      if (!handsFree) {
        els.analyzingOverlay.hidden = true;
        els.snapshotPreview.hidden = true;
        els.checkSetupBtn.disabled = !state.stream;
      } else {
        updateHandsFreeUi();
      }
    }
  }

  async function handleCheckSetup() {
    if (!state.stream) {
      setCameraError("Start the camera first or upload a snapshot image.");
      return;
    }

    if (state.handsFree.active) {
      runHandsFreeScan();
      return;
    }

    try {
      const snapshot = captureVideoSnapshot();
      await analyzeSnapshot(snapshot, { handsFree: false });
    } catch (err) {
      setCameraError(err.message);
    }
  }

  async function handleFileUpload(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;

    try {
      const jpegDataUrl = await fileToJpegBase64(file);
      await analyzeSnapshot(jpegDataUrl);
    } catch (err) {
      setCameraError(err.message);
    }
  }

  /* ------------------------------------------------------------------------
     Step 3: Feedback Rendering & SpeechSynthesis Voice Output
     ------------------------------------------------------------------------ */
  function renderFeedback(result, snapshotDataUrl, stepContext = null) {
    const isCorrect = Boolean(result.step_correct);
    const checkedStep = stepContext && stepContext.checkedStep ? stepContext.checkedStep : null;

    els.statusCard.classList.remove("status-pending", "status-correct", "status-warning");
    els.statusCard.classList.add(isCorrect ? "status-correct" : "status-warning");

    els.statusIcon.innerHTML = isCorrect ? STATUS_ICONS.correct : STATUS_ICONS.warning;
    els.statusKicker.textContent = isCorrect
      ? checkedStep
        ? `Step ${checkedStep.stepNumber} verified`
        : "Step verified"
      : "Action needed";
    els.statusTitle.textContent = isCorrect
      ? stepContext && stepContext.allComplete
        ? "All Steps Verified!"
        : "Setup Looks Good"
      : "Adjustment or Closer View Needed";

    if (checkedStep) {
      els.feedbackStepBanner.hidden = false;
      els.feedbackStepLabel.textContent = `Checked Step ${checkedStep.stepNumber} of ${state.blueprint.steps.length}`;
      els.feedbackStepName.textContent = checkedStep.title;
    } else {
      els.feedbackStepBanner.hidden = true;
    }

    if (result.safety_warning) {
      els.safetyWarningText.textContent = result.safety_warning;
      els.safetyWarningBox.hidden = false;
    } else {
      els.safetyWarningBox.hidden = true;
      els.safetyWarningText.textContent = "";
    }

    els.detectedIssueText.textContent =
      result.detected_issue ||
      (isCorrect
        ? "No wiring or visibility issues detected in this snapshot."
        : "Unable to confirm connections clearly from this angle.");

    els.nextInstructionText.textContent = result.next_instruction;
    els.speakBtn.disabled = !result.next_instruction;

    if (stepContext && stepContext.advanced && stepContext.nextStep) {
      els.nextStepPreviewBox.hidden = false;
      els.nextStepBadge.textContent = `Up Next · Step ${stepContext.nextStep.stepNumber}`;
      els.nextStepTitle.textContent = stepContext.nextStep.title;
      els.nextStepInstruction.textContent = stepContext.nextStep.instruction;
      els.recheckPrevStepBtn.hidden = false;
      els.recheckPrevStepBtn.textContent = `Re-check Step ${checkedStep.stepNumber}`;
      els.scanAgainBtn.textContent = `Proceed to Step ${stepContext.nextStep.stepNumber} →`;
    } else if (stepContext && stepContext.allComplete) {
      els.nextStepPreviewBox.hidden = false;
      els.nextStepBadge.textContent = "Blueprint Complete";
      els.nextStepTitle.textContent = `All ${state.blueprint.steps.length} steps verified`;
      els.nextStepInstruction.textContent =
        "Review your completed checklist and double-check power polarity before turning the circuit on.";
      els.recheckPrevStepBtn.hidden = false;
      els.recheckPrevStepBtn.textContent = `Re-check Step ${checkedStep.stepNumber}`;
      els.scanAgainBtn.textContent = "Back to Plan";
    } else {
      els.nextStepPreviewBox.hidden = true;
      els.recheckPrevStepBtn.hidden = true;
      els.scanAgainBtn.textContent = checkedStep
        ? `Re-check Step ${checkedStep.stepNumber}`
        : "Check Again";
    }

    if (snapshotDataUrl) {
      els.feedbackSnapshotImg.src = snapshotDataUrl;
      els.feedbackSnapshotImg.hidden = false;
      els.feedbackSnapshotEmpty.hidden = true;
      renderHighlights(els.snapshotOverlayLayer, result.highlights || state.lastSnapshotHighlights);
      const now = new Date();
      els.snapshotTimestamp.textContent = now.toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });
    }
  }

  function stopSpeaking() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    els.speakBtnLabel.textContent = "Read Aloud";
    els.stopSpeakBtn.hidden = true;
  }

  function speakInstruction(text) {
    if (!text) return;

    if (!("speechSynthesis" in window)) {
      els.voiceStatusNote.textContent = "Voice playback is not supported in this browser.";
      els.voiceStatusNote.hidden = false;
      return;
    }

    els.voiceStatusNote.hidden = true;
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.98;
    utterance.pitch = 1.0;

    utterance.onstart = () => {
      els.speakBtnLabel.textContent = "Speaking...";
      els.stopSpeakBtn.hidden = false;
    };

    utterance.onend = () => {
      els.speakBtnLabel.textContent = "Read Aloud";
      els.stopSpeakBtn.hidden = true;
    };

    utterance.onerror = () => {
      els.speakBtnLabel.textContent = "Read Aloud";
      els.stopSpeakBtn.hidden = true;
    };

    window.speechSynthesis.speak(utterance);
  }

  /* ------------------------------------------------------------------------
     Step History & Checklist (persisted in localStorage)
     ------------------------------------------------------------------------ */
  function loadStepHistory() {
    try {
      const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((entry) => entry && typeof entry === "object" && entry.id && entry.summary)
        .map((entry) => ({
          id: String(entry.id),
          timestamp: typeof entry.timestamp === "string" ? entry.timestamp : "",
          summary: String(entry.summary),
          checked: Boolean(entry.checked)
        }));
    } catch {
      return [];
    }
  }

  function saveStepHistory() {
    try {
      window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(state.stepHistory));
    } catch {
      // Ignore storage quota or private-browsing errors silently
    }
  }

  function formatHistorySummary(result, goalText, activeStep = null) {
    if (activeStep && activeStep.title) {
      const prefix = `Step ${activeStep.stepNumber}: ${activeStep.title}`;
      const detail =
        result.next_instruction && result.next_instruction.trim()
          ? result.next_instruction.trim().replace(/\s+/g, " ")
          : "";
      const combined = detail ? `${prefix} — ${detail}` : prefix;
      return combined.length > 140 ? `${combined.slice(0, 137)}…` : combined;
    }
    const raw =
      result.next_instruction && result.next_instruction.trim()
        ? result.next_instruction.trim()
        : goalText || "Setup verified cleanly.";
    const clean = raw.replace(/\s+/g, " ");
    return clean.length > 140 ? `${clean.slice(0, 137)}…` : clean;
  }

  function logVerifiedStep(result, goalText, activeStep = null) {
    const now = new Date();
    const timestamp = now.toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });

    const entry = {
      id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp,
      summary: formatHistorySummary(result, goalText, activeStep),
      checked: true
    };

    state.stepHistory.unshift(entry);
    if (state.stepHistory.length > MAX_HISTORY_ITEMS) {
      state.stepHistory = state.stepHistory.slice(0, MAX_HISTORY_ITEMS);
    }

    saveStepHistory();
    renderStepHistory();
  }

  function toggleHistoryItem(id) {
    const entry = state.stepHistory.find((item) => item.id === id);
    if (!entry) return;
    entry.checked = !entry.checked;
    saveStepHistory();
    renderStepHistory();
  }

  function clearStepHistory() {
    state.stepHistory = [];
    saveStepHistory();
    renderStepHistory();
  }

  function renderStepHistory() {
    const total = state.stepHistory.length;
    const checkedCount = state.stepHistory.filter((item) => item.checked).length;

    els.historyCountBadge.textContent =
      total === 0 ? "0 verified" : `${checkedCount}/${total} done`;
    els.clearHistoryBtn.hidden = total === 0;
    els.historyEmptyState.hidden = total > 0;
    els.stepHistoryList.innerHTML = "";

    if (total === 0) return;

    const fragment = document.createDocumentFragment();
    state.stepHistory.forEach((item) => {
      const li = document.createElement("li");
      li.className = `history-item${item.checked ? " checked" : ""}`;

      const label = document.createElement("label");
      label.className = "history-check-label";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "history-checkbox";
      checkbox.checked = item.checked;
      checkbox.setAttribute(
        "aria-label",
        `Mark step "${item.summary}" as ${item.checked ? "unchecked" : "verified"}`
      );
      checkbox.addEventListener("change", () => toggleHistoryItem(item.id));

      const box = document.createElement("span");
      box.className = "history-check-box";
      box.setAttribute("aria-hidden", "true");
      box.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`;

      label.append(checkbox, box);

      const body = document.createElement("div");
      body.className = "history-item-body";

      const summary = document.createElement("p");
      summary.className = "history-item-summary";
      summary.textContent = item.summary;

      const meta = document.createElement("div");
      meta.className = "history-item-meta";

      const tag = document.createElement("span");
      tag.className = "history-status-tag";
      tag.textContent = item.checked ? "Verified" : "Pending review";

      const ts = document.createElement("span");
      ts.className = "timestamp-text";
      ts.textContent = item.timestamp;

      meta.append(tag, ts);
      body.append(summary, meta);
      li.append(label, body);
      fragment.appendChild(li);
    });

    els.stepHistoryList.appendChild(fragment);
  }

  /* ------------------------------------------------------------------------
     Event Wiring & Initialization
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Any element with data-step-target acts as step nav
    document.querySelectorAll("[data-step-target]").forEach((btn) => {
      btn.addEventListener("click", () => goToStep(btn.dataset.stepTarget));
    });

    // AI Project Planner controls
    els.plannerForm.addEventListener("submit", handlePlannerSubmit);
    els.plannerPromptChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        els.plannerInput.value = chip.dataset.prompt || "";
        els.plannerInput.focus();
      });
    });
    els.resetPlanBtn.addEventListener("click", resetBlueprint);
    els.blueprintStartBtn.addEventListener("click", () => goToStep(2));

    // Active blueprint step navigation inside Camera Workbench
    els.prevBlueprintStepBtn.addEventListener("click", () => {
      selectBlueprintStep(state.blueprint.currentStepIndex - 1);
    });
    els.nextBlueprintStepBtn.addEventListener("click", () => {
      selectBlueprintStep(state.blueprint.currentStepIndex + 1);
    });

    // Quick example project goals
    els.quickGoalButtons.forEach((chip) => {
      chip.addEventListener("click", () => {
        els.goalInput.value = chip.dataset.goal || "";
        updateContextStrip();
        els.goalInput.focus();
      });
    });

    els.goalInput.addEventListener("input", () => {
      state.goal = els.goalInput.value.trim();
    });

    els.customItemForm.addEventListener("submit", handleCustomItemSubmit);
    els.clearCartBtn.addEventListener("click", clearCart);
    els.toCameraBtn.addEventListener("click", () => goToStep(2));

    // Hands-Free Tripod Mode controls
    els.handsfreeToggleBtn.addEventListener("click", toggleHandsFree);
    els.handsfreeIntervalSelect.addEventListener("change", () => {
      const val = Number(els.handsfreeIntervalSelect.value);
      const nextInterval = [4, 6, 8].includes(val) ? val : 6;
      state.handsFree.intervalSeconds = nextInterval;
      if (state.handsFree.active && !state.handsFree.inFlight) {
        state.handsFree.secondsRemaining = Math.min(state.handsFree.secondsRemaining, nextInterval);
      } else {
        state.handsFree.secondsRemaining = nextInterval;
      }
      updateHandsFreeUi();
    });
    els.handsfreeVoiceToggle.addEventListener("change", () => {
      els.autoSpeakToggle.checked = els.handsfreeVoiceToggle.checked;
      if (!els.autoSpeakToggle.checked) {
        stopSpeaking();
      }
    });
    els.overlaysToggleBtn.addEventListener("click", toggleOverlays);
    els.autoSpeakToggle.addEventListener("change", () => {
      els.handsfreeVoiceToggle.checked = els.autoSpeakToggle.checked;
      if (!els.autoSpeakToggle.checked) {
        stopSpeaking();
      }
    });
    els.liveCoachDismissBtn.addEventListener("click", () => {
      els.liveCoachBar.hidden = true;
    });

    // Camera controls
    els.retryCameraBtn.addEventListener("click", startCamera);
    els.toggleCameraBtn.addEventListener("click", () => {
      if (state.stream) {
        stopCamera(false);
      } else {
        startCamera();
      }
    });
    els.checkSetupBtn.addEventListener("click", handleCheckSetup);
    els.fallbackFileInput.addEventListener("change", handleFileUpload);
    els.toolbarFileInput.addEventListener("change", handleFileUpload);

    // Feedback & voice controls
    els.speakBtn.addEventListener("click", () => {
      if (state.lastFeedback && state.lastFeedback.next_instruction) {
        speakInstruction(state.lastFeedback.next_instruction);
      }
    });
    els.stopSpeakBtn.addEventListener("click", stopSpeaking);
    els.recheckPrevStepBtn.addEventListener("click", () => {
      stopSpeaking();
      if (state.lastCheckedStepIndex !== null) {
        selectBlueprintStep(state.lastCheckedStepIndex);
      }
      goToStep(2);
    });
    els.scanAgainBtn.addEventListener("click", () => {
      stopSpeaking();
      if (state.lastAllCompleteAction) {
        state.lastAllCompleteAction = false;
        goToStep(1);
      } else {
        goToStep(2);
      }
    });
    els.clearHistoryBtn.addEventListener("click", clearStepHistory);

    // Cleanly stop media stream, hands-free loop, & speech when leaving page
    window.addEventListener("beforeunload", () => {
      stopHandsFree("Paused");
      stopSpeaking();
      stopCamera(true);
    });
  }

  state.stepHistory = loadStepHistory();
  state.blueprint = loadBlueprint();
  if (state.blueprint.projectGoal) {
    state.goal = state.blueprint.projectGoal;
    els.goalInput.value = state.blueprint.projectGoal;
  }
  if (state.blueprint.detectedComponents.length > 0) {
    syncComponentsFromPlan(state.blueprint.detectedComponents);
  } else {
    renderComponents();
  }
  renderPlannerChat();
  renderBlueprintPreview();
  renderActiveStepBanner();
  renderStepHistory();
  updateOverlaysToggleUi();
  updateHandsFreeUi("Paused");
  bindEvents();
})();
