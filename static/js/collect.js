import { HandTracker, cameraErrorMessage } from "./hand-tracker.js";

const $ = (id) => document.getElementById(id);
const WORDS = JSON.parse($("words-data").textContent);

const CAPTURE_EVERY_MS = 100;
const CAPTURE_SECONDS = 10;
const COUNTDOWN = 3;
const TARGET = 200;

const el = {
  video: $("video"), canvas: $("overlay"), stageEmpty: $("stage-empty"), status: $("status"),
  start: $("btn-start"), stop: $("btn-stop"), notice: $("notice"),
  word: $("word-select"), record: $("btn-record"), clear: $("btn-clear"),
  progress: $("record-progress"), list: $("word-list"),
  train: $("btn-train"), trainResult: $("train-result"),
};

let latestHand = null;
let recording = false;
let samples = [];
let lastCapture = 0;
let counts = {};

const tracker = new HandTracker({
  video: el.video, canvas: el.canvas,
  onFrame: (flat) => {
    latestHand = flat;
    if (!recording) return;
    const now = performance.now();
    if (flat && now - lastCapture >= CAPTURE_EVERY_MS) {
      lastCapture = now;
      samples.push(flat);
    }
  },
});

for (const w of WORDS) el.word.add(new Option(w, w));

function showNotice(text, ok = false) {
  el.notice.hidden = !text;
  el.notice.textContent = text;
  el.notice.classList.toggle("is-ok", ok);
}
function setStatus(text, kind = "") { el.status.textContent = text; el.status.className = "status " + kind; }

function renderCounts() {
  el.list.innerHTML = "";
  for (const w of WORDS) {
    const n = counts[w] || 0;
    const li = document.createElement("li");
    li.className = "wc-row" + (w === el.word.value ? " is-selected" : "");
    li.innerHTML = `<button type="button" class="wc-name"></button>
      <span class="wc-bar"><span style="width:${Math.min(100, (n / TARGET) * 100)}%"></span></span>
      <span class="wc-n">${n}</span>`;
    li.querySelector(".wc-name").textContent = w;
    li.querySelector(".wc-name").addEventListener("click", () => { el.word.value = w; renderCounts(); });
    el.list.appendChild(li);
  }
}

async function loadStats() {
  const res = await fetch("/api/stats");
  counts = (await res.json()).counts;
  renderCounts();
}
el.word.addEventListener("change", renderCounts);

el.start.addEventListener("click", async () => {
  el.start.disabled = true;
  showNotice("");
  try {
    await tracker.start((s) => setStatus(s === "camera" ? "Opening camera…" : "Loading hand tracking…", "busy"));
    el.stageEmpty.hidden = true;
    el.stop.disabled = false;
    el.record.disabled = false;
    setStatus("Camera on", "live");
  } catch (err) {
    el.start.disabled = false;
    setStatus("Camera off");
    showNotice(cameraErrorMessage(err));
  }
});
el.stop.addEventListener("click", () => {
  tracker.stop();
  el.stageEmpty.hidden = false;
  el.start.disabled = false; el.stop.disabled = true; el.record.disabled = true;
  setStatus("Camera off");
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

el.record.addEventListener("click", async () => {
  const word = el.word.value;
  el.record.disabled = true; el.word.disabled = true;
  showNotice("");
  for (let i = COUNTDOWN; i > 0; i--) { el.progress.textContent = `Get ready: ${i}`; await sleep(1000); }
  samples = []; recording = true;
  const endAt = performance.now() + CAPTURE_SECONDS * 1000;
  while (performance.now() < endAt) {
    const left = Math.ceil((endAt - performance.now()) / 1000);
    el.progress.textContent = latestHand
      ? `Recording ${word}: ${samples.length} samples (${left}s left). Move your hand slightly.`
      : `No hand in view. Show your ${word} sign.`;
    await sleep(120);
  }
  recording = false;
  el.progress.textContent = "";
  el.record.disabled = false; el.word.disabled = false;
  if (samples.length < 10) {
    showNotice(`Only ${samples.length} samples were captured. Keep your hand in view and try again.`);
    return;
  }
  const res = await fetch("/api/collect", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label: word, samples }),
  });
  const data = await res.json();
  if (!res.ok) { showNotice(data.error || "Could not save samples."); return; }
  counts = data.counts; renderCounts();
  showNotice(`Saved ${data.saved} samples for ${word}.`, true);
});

el.clear.addEventListener("click", async () => {
  const word = el.word.value;
  if (!confirm(`Delete all recorded samples for ${word}?`)) return;
  const res = await fetch("/api/clear", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label: word }),
  });
  counts = (await res.json()).counts; renderCounts();
});

el.train.addEventListener("click", async () => {
  el.train.disabled = true;
  el.trainResult.className = "notice";
  el.trainResult.hidden = false;
  el.trainResult.textContent = "Training the RandomForest…";
  try {
    const res = await fetch("/api/train", { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      el.trainResult.textContent = data.error;
    } else {
      const missing = data.missing_words.length ? ` No samples yet for: ${data.missing_words.join(", ")}.` : "";
      el.trainResult.classList.add("is-ok");
      el.trainResult.textContent =
        `Trained on ${data.samples} samples. Accuracy on held-out samples: ${(data.test_accuracy * 100).toFixed(1)}%.${missing} ` +
        "Go to the home page and press Start camera.";
    }
  } catch (e) {
    el.trainResult.textContent = "Cannot reach the server. Is app.py still running?";
  }
  el.train.disabled = false;
});

loadStats();
