// Languages: `speech` is the BCP-47 code used by the browser's speech APIs.
export const LANGS = {
  en: { label: "English", speech: "en-IN" },
  ta: { label: "Tamil (தமிழ்)", speech: "ta-IN" },
  hi: { label: "Hindi (हिन्दी)", speech: "hi-IN" },
  te: { label: "Telugu (తెలుగు)", speech: "te-IN" },
  ml: { label: "Malayalam (മലയാളം)", speech: "ml-IN" },
};

export const TRANSLATED_LANGS = ["ta", "hi", "te", "ml"];

export const TRANSLATIONS = {
  "HELLO":     { ta: "வணக்கம்", hi: "नमस्ते", te: "నమస్కారం", ml: "നമസ്കാരം" },
  "YES":       { ta: "ஆம்", hi: "हाँ", te: "అవును", ml: "അതെ" },
  "NO":        { ta: "இல்லை", hi: "नहीं", te: "కాదు", ml: "ഇല്ല" },
  "HELP":      { ta: "உதவி", hi: "मदद", te: "సహాయం", ml: "സഹായം" },
  "STOP":      { ta: "நிறுத்து", hi: "रुको", te: "ఆపు", ml: "നിർത്തുക" },
  "THANK YOU": { ta: "நன்றி", hi: "धन्यवाद", te: "ధన్యవాదాలు", ml: "നന്ദി" },
  "PLEASE":    { ta: "தயவுசெய்து", hi: "कृपया", te: "దయచేసి", ml: "ദയവായി" },
  "SORRY":     { ta: "மன்னிக்கவும்", hi: "माफ़ कीजिए", te: "క్షమించండి", ml: "ക്ഷമിക്കണം" },
  "WATER":     { ta: "தண்ணீர்", hi: "पानी", te: "నీళ్లు", ml: "വെള്ളം" },
  "FOOD":      { ta: "உணவு", hi: "खाना", te: "ఆహారం", ml: "ഭക്ഷണം" },
  "LOVE":      { ta: "அன்பு", hi: "प्यार", te: "ప్రేమ", ml: "സ്നേഹം" },
  "GOOD":      { ta: "நல்லது", hi: "अच्छा", te: "మంచిది", ml: "നല്ലത്" },
  "BAD":       { ta: "மோசம்", hi: "बुरा", te: "చెడ్డది", ml: "മോശം" },
  "WELCOME":   { ta: "வரவேற்கிறோம்", hi: "स्वागत है", te: "స్వాగతం", ml: "സ്വാഗതം" },
  "CALL":      { ta: "அழைக்கவும்", hi: "कॉल करो", te: "కాల్ చేయండి", ml: "വിളിക്കൂ" },
};

export const EMERGENCY = {
  en: "Emergency! I need help.",
  ta: "அவசரம்! எனக்கு உதவி வேண்டும்.",
  hi: "आपातकाल! मुझे मदद चाहिए।",
  te: "అత్యవసరం! నాకు సహాయం కావాలి.",
  ml: "അടിയന്തരാവസ്ഥ! എനിക്ക് സഹായം വേണം.",
};

export function translate(word, lang) {
  if (!word) return "";
  if (lang === "en") return word;
  return (TRANSLATIONS[word] && TRANSLATIONS[word][lang]) || word;
}
