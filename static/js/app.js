import { HandTracker, cameraErrorMessage } from "./hand-tracker.js";
import { LANGS, TRANSLATED_LANGS, EMERGENCY, translate, TRANSLATIONS } from "./translations.js";
import { speak, stopSpeaking, findVoice, ttsSupported } from "./speech.js";

const $ = (id) => document.getElementById(id);

// Recognition tuning
const CONFIDENCE_MIN = 0.6;  // ignore guesses below 60%
const WINDOW = 8;            // look at the last 8 guesses...
const AGREE = 5;             // ...a word must win 5 of them to be accepted
const TICK_MS = 110;         // about 9 predictions per second

const el = {
  video: $("video"), canvas: $("overlay"), stageEmpty: $("stage-empty"), status: $("status"),
  start: $("btn-start"), stop: $("btn-stop"), notice: $("notice"),
  word: $("word"), meter: $("meter-fill"), liveGuess: $("live-guess"),
  lang: $("lang"), translated: $("translated"), speak: $("btn-speak"),
  auto: $("auto-speak"), voiceNote: $("voice-note"), list: $("all-translations"),
  emergency: $("btn-emergency"), alert: $("alert"), alertLocal: $("alert-local"),
  dismiss: $("btn-dismiss"),
  micLang: $("mic-lang"), micStart: $("btn-mic-start"), micStop: $("btn-mic-stop"),
  micClear: $("btn-mic-clear"), micCopy: $("btn-mic-copy"), micText: $("mic-text"),
  micState: $("mic-state"), micNote: $("mic-note"),
};

let currentWord = null;
let history = [];
let inFlight = false;
let lastTick = 0;
let modelReady = false;

/* ---------- language + translations ---------- */
function getSavedLang() {
  try { return localStorage.getItem("sl-lang") || "ta"; } catch (e) { return "ta"; }
}
function saveLang(v) { try { localStorage.setItem("sl-lang", v); } catch (e) { /* ignore */ } }

for (const [code, info] of Object.entries(LANGS)) {
  el.lang.add(new Option(info.label, code));
  el.micLang.add(new Option(info.label, code));
}
el.lang.value = getSavedLang();
el.micLang.value = el.lang.value;

for (const code of TRANSLATED_LANGS) {
  const row = document.createElement("button");
  row.type = "button";
  row.className = "tr-row";
  row.dataset.lang = code;
  row.innerHTML = `<span class="tr-lang"></span><span class="tr-text" lang="${code}">—</span>`;
  row.querySelector(".tr-lang").textContent = LANGS[code].label.split(" ")[0];
  row.addEventListener("click", () => { el.lang.value = code; renderTranslations(); });
  el.list.appendChild(row);
}

function renderTranslations() {
  const code = el.lang.value;
  saveLang(code);
  el.translated.lang = code;
  el.translated.textContent = currentWord ? translate(currentWord, code) : "—";
  el.translated.classList.toggle("is-empty", !currentWord);
  for (const row of el.list.children) {
    row.classList.toggle("is-selected", row.dataset.lang === code);
    row.querySelector(".tr-text").textContent = currentWord
      ? TRANSLATIONS[currentWord][row.dataset.lang] : "—";
  }
  el.speak.disabled = !currentWord || !ttsSupported;
  showVoiceNote(code);
}

function showVoiceNote(code) {
  if (!ttsSupported) {
    el.voiceNote.hidden = false;
    el.voiceNote.textContent = "This browser has no text-to-speech. Use Google Chrome.";
    return;
  }
  const missing = !findVoice(LANGS[code].speech);
  el.voiceNote.hidden = !missing;
  if (missing) {
    el.voiceNote.textContent =
      `No ${LANGS[code].label.split(" ")[0]} voice was found on this computer, so it may sound wrong or stay silent. ` +
      "On Windows, add the language under Settings > Time & language > Speech.";
  }
}
if (ttsSupported) window.speechSynthesis.addEventListener("voiceschanged", () => showVoiceNote(el.lang.value));

el.lang.addEventListener("change", renderTranslations);
el.speak.addEventListener("click", () => speak(translate(currentWord, el.lang.value), LANGS[el.lang.value].speech));

function setWord(word) {
  currentWord = word;
  el.word.textContent = word;
  document.querySelectorAll("#vocab-list li").forEach((li) =>
    li.classList.toggle("is-active", li.dataset.word === word));
  renderTranslations();
  if (el.auto.checked) speak(translate(word, el.lang.value), LANGS[el.lang.value].speech);
}

/* ---------- camera + recognition ---------- */
function setStatus(text, kind = "") {
  el.status.textContent = text;
  el.status.className = "status " + kind;
}
function showNotice(text, html = false) {
  el.notice.hidden = !text;
  if (html) el.notice.innerHTML = text; else el.notice.textContent = text;
}

const tracker = new HandTracker({ video: el.video, canvas: el.canvas, onFrame: handleFrame });

async function checkServer() {
  try {
    const res = await fetch("/api/health");
    modelReady = (await res.json()).model_ready;
  } catch (e) { modelReady = false; }
  if (!modelReady) {
    showNotice('The recognition model is not trained yet. <a href="/collect">Record your signs and train it</a>, then come back.', true);
  } else if (el.notice.textContent.includes("not trained")) showNotice("");
}

el.start.addEventListener("click", async () => {
  el.start.disabled = true;
  showNotice("");
  await checkServer();
  try {
    await tracker.start((stage) =>
      setStatus(stage === "camera" ? "Opening camera…" : "Loading hand tracking…", "busy"));
    el.stageEmpty.hidden = true;
    el.stop.disabled = false;
    setStatus("Camera on. Show a sign.", "live");
  } catch (err) {
    el.start.disabled = false;
    setStatus("Camera off");
    showNotice(cameraErrorMessage(err));
  }
});

el.stop.addEventListener("click", () => {
  tracker.stop();
  history = [];
  el.stageEmpty.hidden = false;
  el.start.disabled = false;
  el.stop.disabled = true;
  el.meter.style.width = "0%";
  el.liveGuess.textContent = "Camera stopped";
  setStatus("Camera off");
});

function pushGuess(word) {
  history.push(word);
  if (history.length > WINDOW) history.shift();
  const votes = {};
  for (const w of history) if (w) votes[w] = (votes[w] || 0) + 1;
  const [top, count] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0] || [];
  if (top && count >= AGREE && top !== currentWord) setWord(top);
}

function handleFrame(flat) {
  const now = performance.now();
  if (now - lastTick < TICK_MS) return;
  lastTick = now;
  if (!flat) {
    pushGuess(null);
    el.liveGuess.textContent = "No hand in view";
    el.meter.style.width = "0%";
    return;
  }
  if (inFlight) return;
  if (!modelReady) { checkServer(); return; }
  inFlight = true;
  fetch("/api/predict", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ landmarks: flat }),
  })
    .then((r) => r.json().then((data) => ({ status: r.status, data })))
    .then(({ status, data }) => {
      if (status === 503) { modelReady = false; checkServer(); return; }
      if (status !== 200) return;
      const pct = Math.round(data.confidence * 100);
      el.meter.style.width = pct + "%";
      el.liveGuess.textContent = data.confidence >= CONFIDENCE_MIN
        ? `Seeing ${data.word} (${pct}%)` : `Not sure (${pct}%)`;
      pushGuess(data.confidence >= CONFIDENCE_MIN ? data.word : null);
    })
    .catch(() => {
      el.liveGuess.textContent = "Cannot reach the server. Is app.py still running?";
    })
    .finally(() => { inFlight = false; });
}

/* ---------- emergency ---------- */
function triggerEmergency() {
  const code = el.lang.value;
  el.alertLocal.textContent = code === "en" ? "" : EMERGENCY[code];
  el.alertLocal.lang = code;
  el.alert.hidden = false;
  document.body.classList.add("is-alert");
  speak(EMERGENCY.en, "en-IN");
  if (code !== "en") speak(EMERGENCY[code], LANGS[code].speech, { queue: true });
  el.dismiss.focus();
}
function dismissEmergency() {
  el.alert.hidden = true;
  document.body.classList.remove("is-alert");
  stopSpeaking();
  el.emergency.focus();
}
el.emergency.addEventListener("click", triggerEmergency);
el.dismiss.addEventListener("click", dismissEmergency);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !el.alert.hidden) dismissEmergency(); });

/* ---------- speech to text ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let listening = false;
let finalText = "";

function setMicState(text, active = false) {
  el.micState.textContent = text;
  el.micState.classList.toggle("is-on", active);
}

if (!SR) {
  el.micStart.disabled = true;
  el.micNote.hidden = false;
  el.micNote.textContent = "Speech recognition is not supported in this browser. Use Google Chrome.";
} else {
  recognition = new SR();
  recognition.continuous = true;
  recognition.interimResults = true;

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const text = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += text.trim() + " "; else interim += text;
    }
    el.micText.value = finalText + interim;
  };
  recognition.onerror = (event) => {
    const messages = {
      "not-allowed": "Microphone access is blocked. Click the lock icon in Chrome's address bar and allow the microphone.",
      "service-not-allowed": "Microphone access is blocked. Click the lock icon in Chrome's address bar and allow the microphone.",
      "audio-capture": "No microphone was found.",
      "network": "Speech recognition needs an internet connection in Chrome.",
      "language-not-supported": "This language is not supported for speech recognition.",
    };
    if (messages[event.error]) {
      listening = false;
      el.micNote.hidden = false;
      el.micNote.textContent = messages[event.error];
    }
  };
  recognition.onend = () => {
    if (listening) { try { recognition.start(); return; } catch (e) { listening = false; } }
    el.micStart.disabled = false;
    el.micStop.disabled = true;
    setMicState("Microphone off");
  };

  el.micStart.addEventListener("click", () => {
    el.micNote.hidden = true;
    finalText = el.micText.value ? el.micText.value.trim() + " " : "";
    recognition.lang = LANGS[el.micLang.value].speech;
    listening = true;
    try { recognition.start(); } catch (e) { /* already started */ }
    el.micStart.disabled = true;
    el.micStop.disabled = false;
    setMicState("Listening…", true);
  });
  el.micStop.addEventListener("click", () => { listening = false; recognition.stop(); });
  el.micLang.addEventListener("change", () => {
    if (listening) { recognition.stop(); /* onend restarts with the new language below */ }
    recognition.lang = LANGS[el.micLang.value].speech;
  });
}
el.micClear.addEventListener("click", () => { finalText = ""; el.micText.value = ""; });
el.micCopy.addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(el.micText.value); setMicState("Copied to clipboard"); }
  catch (e) { el.micText.select(); }
});

/* ---------- start-up ---------- */
renderTranslations();
checkServer();
