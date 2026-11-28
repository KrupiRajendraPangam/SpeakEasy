// SpeakEasy server: zero dependencies (Node 18+). Serves the UI and /api endpoints.
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.ANTHROPIC_API_KEY || "";
const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
const PUBLIC = path.join(__dirname, "public");

// Classroom intents for the offline interpreter. Each has keywords (en/hi/mr, romanised)
// and a clean sentence per language.
const INTENTS = [
  { kw: ["teacher", "assignment", "homework", "submit", "tomorrow", "kal", "udya", "jama"],
    en: "Teacher, can I submit the assignment tomorrow?", hi: "सर, क्या मैं असाइनमेंट कल जमा कर सकता हूँ?", mr: "सर, मी असाइनमेंट उद्या जमा करू का?" },
  { kw: ["toilet", "washroom", "bathroom", "restroom"],
    en: "May I go to the toilet, please?", hi: "क्या मैं शौचालय जा सकता हूँ?", mr: "मी शौचालयात जाऊ का?" },
  { kw: ["water", "paani", "pani", "pyaas", "thirsty", "pyas"],
    en: "May I drink some water, please?", hi: "क्या मैं पानी पी सकता हूँ?", mr: "मी पाणी पिऊ का?" },
  { kw: ["repeat", "again", "phir", "punha", "once", "dobara"],
    en: "Could you please repeat that?", hi: "क्या आप दोबारा बोल सकते हैं?", mr: "तुम्ही पुन्हा सांगाल का?" },
  { kw: ["understand", "samajh", "samjhal", "explain", "confused", "samjha"],
    en: "I did not understand. Could you explain it again?", hi: "मुझे समझ नहीं आया। क्या आप फिर समझा सकते हैं?", mr: "मला समजले नाही. तुम्ही पुन्हा समजावून सांगाल का?" },
  { kw: ["question", "doubt", "sawal", "prashn", "puchna", "vichar"],
    en: "I have a question.", hi: "मेरा एक सवाल है।", mr: "माझा एक प्रश्न आहे." },
  { kw: ["help", "madad", "madat", "sahayata"],
    en: "I need help, please.", hi: "मुझे मदद चाहिए।", mr: "मला मदत हवी आहे." },
  { kw: ["time", "more", "extra", "finish", "complete", "waqt", "vel"],
    en: "Could I have a little more time to finish?", hi: "क्या मुझे पूरा करने के लिए थोड़ा और समय मिल सकता है?", mr: "मला पूर्ण करण्यासाठी थोडा जास्त वेळ मिळेल का?" },
  { kw: ["sick", "unwell", "ill", "pain", "headache", "dard", "tabyat", "feverish", "fever"],
    en: "I am not feeling well.", hi: "मेरी तबीयत ठीक नहीं है।", mr: "माझी तब्येत ठीक नाही." },
  { kw: ["parents", "mother", "father", "mummy", "papa", "call", "phone", "ghar", "home"],
    en: "May I call my parents, please?", hi: "क्या मैं अपने माता-पिता को फ़ोन कर सकता हूँ?", mr: "मी माझ्या पालकांना फोन करू का?" },
  { kw: ["group", "sit", "partner", "friends", "saath", "sobat"],
    en: "May I sit with my group?", hi: "क्या मैं अपने ग्रुप के साथ बैठ सकता हूँ?", mr: "मी माझ्या गटासोबत बसू का?" },
  { kw: ["library", "book", "books", "kitab", "pustak"],
    en: "May I go to the library?", hi: "क्या मैं पुस्तकालय जा सकता हूँ?", mr: "मी वाचनालयात जाऊ का?" },
  { kw: ["slow", "slowly", "fast", "dheere", "halu"],
    en: "Could you please speak a little slower?", hi: "क्या आप थोड़ा धीरे बोल सकते हैं?", mr: "तुम्ही थोडे हळू बोलाल का?" },
  { kw: ["thank", "thanks", "dhanyavad", "shukriya", "aabhar"],
    en: "Thank you, teacher.", hi: "धन्यवाद, सर।", mr: "धन्यवाद, सर." },
];

function langKey(lang) {
  if ((lang || "").startsWith("hi")) return "hi";
  if ((lang || "").startsWith("mr")) return "mr";
  return "en";
}

function tokens(s) {
  return (s || "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
}

// Offline interpreter: keyword overlap against the classroom intents + the student's own corrections.
function localInterpret(transcript, lang, history) {
  const toks = tokens(transcript);
  const key = langKey(lang);
  const out = [];
  const norm = toks.join(" ");
  for (const h of history || []) {
    if (tokens(h.raw).join(" ") === norm && h.final && !out.includes(h.final)) out.push(h.final);
  }
  const scored = INTENTS.map((it) => ({
    it, score: toks.filter((t) => it.kw.some((k) => t === k || (t.length > 3 && k.startsWith(t)))).length,
  })).filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  for (const s of scored) if (out.length < 3 && !out.includes(s.it[key])) out.push(s.it[key]);
  if (out.length === 0 && toks.length) {
    const t = transcript.trim();
    out.push(t.charAt(0).toUpperCase() + t.slice(1) + (/[.?!]$/.test(t) ? "" : "."));
  }
  return out.slice(0, 3);
}

async function llmInterpret(transcript, lang, history) {
  const examples = (history || []).slice(-20).map((h) => `heard: "${h.raw}" -> meant: "${h.final}"`).join("\n");
  const prompt = `A school student with a speech impairment spoke. A speech recognizer produced this possibly distorted transcript:
"${transcript}"
Language setting: ${lang}. The student may mix English, Hindi and Marathi.
Rebuild the sentence they most likely meant. Keep the same language(s) the student used, keep their meaning, add no new information.
If two readings differ in meaning, give both. Return ONLY a JSON array of 1 to 3 strings, most likely first.
Earlier confirmed corrections by this student:
${examples || "(none)"}`;
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: MODEL, max_tokens: 300, messages: [{ role: "user", content: prompt }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error("LLM HTTP " + r.status);
  const data = await r.json();
  const text = (data.content && data.content[0] && data.content[0].text) || "[]";
  const arr = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  return arr.filter((x) => typeof x === "string").slice(0, 3);
}

function readBody(req) {
  return new Promise((resolve) => {
    let b = "";
    req.on("data", (c) => { b += c; if (b.length > 1e5) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(b || "{}")); } catch { resolve({}); } });
  });
}

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml" };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const send = (code, obj) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };

  if (url.pathname === "/api/status") return send(200, { llm: Boolean(API_KEY), model: API_KEY ? MODEL : null });

  if (url.pathname === "/api/interpret" && req.method === "POST") {
    const { transcript = "", lang = "en-IN", history = [] } = await readBody(req);
    if (!transcript.trim()) return send(400, { error: "empty transcript" });
    if (API_KEY) {
      try {
        const options = await llmInterpret(transcript, lang, history);
        if (options.length) return send(200, { options, source: "llm" });
      } catch (e) { console.error("LLM failed, using offline interpreter:", e.message); }
    }
    return send(200, { options: localInterpret(transcript, lang, history), source: "offline", note: API_KEY ? "LLM unavailable" : "key not set" });
  }

  let file = url.pathname === "/" ? "/index.html" : url.pathname;
  const full = path.normalize(path.join(PUBLIC, file));
  if (!full.startsWith(PUBLIC) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); return res.end("Not found"); }
  res.writeHead(200, { "content-type": TYPES[path.extname(full)] || "application/octet-stream" });
  fs.createReadStream(full).pipe(res);
});

if (require.main === module) server.listen(PORT, () => console.log(`SpeakEasy on http://localhost:${PORT} (LLM: ${API_KEY ? "on" : "key not set, offline mode"})`));
module.exports = { localInterpret };
