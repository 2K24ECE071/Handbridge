// Text-to-speech helper built on the browser's SpeechSynthesis API.
let voices = [];

function loadVoices() {
  if ("speechSynthesis" in window) voices = window.speechSynthesis.getVoices();
}
if ("speechSynthesis" in window) {
  loadVoices();
  window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
}

export const ttsSupported = "speechSynthesis" in window;

export function findVoice(lang) {
  const full = lang.toLowerCase();
  const prefix = full.split("-")[0];
  const norm = (v) => v.lang.replace("_", "-").toLowerCase();
  return (
    voices.find((v) => norm(v) === full) ||
    voices.find((v) => norm(v).split("-")[0] === prefix) ||
    null
  );
}

// Returns true if a matching voice was found.
export function speak(text, lang, { queue = false } = {}) {
  if (!ttsSupported || !text) return false;
  if (!queue) window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.rate = 0.95;
  const voice = findVoice(lang);
  if (voice) utter.voice = voice;
  window.speechSynthesis.speak(utter);
  return Boolean(voice);
}

export function stopSpeaking() {
  if (ttsSupported) window.speechSynthesis.cancel();
}
