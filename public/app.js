// SpeakEasy front end. Voice input via the browser Web Speech API (Chrome/Edge); output via speechSynthesis.
const $ = (id) => document.getElementById(id);
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const LOW_CONF = 0.6;
const QUICK_CONF = 0.8;
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let history = store.get("se_history", []); // [{raw, final}]
let currentRaw = "";
let rec = null, listening = false, cancelTimer = null;

const PHRASES = ["Water", "Toilet", "Help", "Repeat please", "I have a question", "I don't understand", "Yes", "No", "Thank you", "Slower please", "I feel unwell", "May I call my parents?"];
const DEMOS = ["teacher assignment tomorrow submit can", "toilet go can sir", "pani peena hai", "sir homework kal submit karun", "repeat again please sir", "dont understand explain"];

const notice = (m) => { $("notice").textContent = m || ""; };
const show = (id) => { for (const s of ["screen-speak", "screen-options", "screen-output"]) $(s).classList.toggle("hidden", s !== id); };
const lang = () => $("lang").value;

function renderHistory() {
  const ul = $("hist-list"); ul.innerHTML = "";
  history.slice(-10).reverse().forEach((h) => {
    const li = document.createElement("li");
    const b = document.createElement("button"); b.className = "secondary"; b.textContent = h.final;
    b.onclick = () => showOutput(h.final);
    li.appendChild(b); ul.appendChild(li);
  });
}

function speakAloud(text) {
  if (!("speechSynthesis" in window)) { notice("Voice output is not supported in this browser. Show the screen instead."); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = lang(); speechSynthesis.speak(u);
}

function showOutput(text) {
  clearTimeout(cancelTimer); $("cancel-bar").classList.add("hidden");
  $("big").textContent = text; show("screen-output");
}

function confirmSentence(final) {
  history.push({ raw: currentRaw, final }); history = history.slice(-50);
  store.set("se_history", history); renderHistory();
  showOutput(final);
}

async function interpret(transcript, confidence) {
  currentRaw = transcript; $("raw").textContent = "Heard: " + transcript;
  if (confidence !== null && confidence < LOW_CONF) notice("I'm not sure I heard you right. Check the options, or try again.");
  else notice("");
  let data;
  try {
    const r = await fetch("/api/interpret", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transcript, lang: lang(), history: history.slice(-20) }) });
    data = await r.json();
  } catch { notice("Offline: showing what I heard. You can edit it or use the word tiles."); data = { options: [transcript], source: "none" }; }
  $("status").textContent = data.source === "llm" ? "Interpreted by AI model" : "Offline interpreter (" + (data.note || "no server") + ")";
  const options = data.options || [transcript];
  // Quick mode: top option is spoken after a 2-second cancel window, only when confidence is high.
  if ($("quick").checked && confidence !== null && confidence >= QUICK_CONF && options.length) {
    showOutput(options[0]); $("cancel-bar").classList.remove("hidden");
    cancelTimer = setTimeout(() => { $("cancel-bar").classList.add("hidden"); history.push({ raw: transcript, final: options[0] }); store.set("se_history", history.slice(-50)); renderHistory(); speakAloud(options[0]); }, 2000);
    return;
  }
  renderOptions(options);
}

function renderOptions(options) {
  const box = $("options"); box.innerHTML = "";
  options.forEach((o) => { const b = document.createElement("button"); b.className = "opt"; b.textContent = o; b.onclick = () => confirmSentence(o); box.appendChild(b); });
  $("edit").classList.add("hidden"); show("screen-options");
}

function startListening() {
  if (!SR) { notice("This browser has no speech recognition. Use Chrome or Edge, or try the demo phrases."); return; }
  if (listening) { rec && rec.stop(); return; }
  rec = new SR(); rec.lang = lang(); rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
  let finalText = "", conf = null, gotResult = false;
  rec.onstart = () => { listening = true; $("speak").classList.add("listening"); notice(""); $("raw").textContent = "Listening…"; };
  rec.onresult = (e) => {
    gotResult = true; let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) { finalText += r[0].transcript + " "; conf = r[0].confidence; } else interim += r[0].transcript;
    }
    $("raw").textContent = "Heard: " + (finalText + interim);
  };
  rec.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") notice("Microphone is blocked. Allow the microphone in your browser, then tap Speak.");
    else if (e.error === "no-speech") notice("I didn't hear anything. It may be noisy here. Try moving closer and tap Speak again.");
    else if (e.error === "network") notice("Speech service needs internet. Use the word tiles or demo phrases.");
    else if (e.error === "audio-capture") notice("No microphone found.");
    else notice("Something went wrong (" + e.error + "). Please try again.");
  };
  rec.onend = () => {
    listening = false; $("speak").classList.remove("listening");
    if (finalText.trim()) interpret(finalText.trim(), conf === 0 ? null : conf);
    else if (!gotResult && !$("notice").textContent) notice("I couldn't catch that. Try again, or pick words for me.");
  };
  try { rec.start(); } catch { notice("Could not start the microphone. Try again."); }
}

function buildTiles() {
  const t = $("tiles"); t.innerHTML = "";
  PHRASES.forEach((p) => { const b = document.createElement("button"); b.className = "secondary"; b.textContent = p; b.onclick = () => { currentRaw = "(tile)"; confirmSentence(p); speakAloud(p); }; t.appendChild(b); });
  const d = $("demo"); d.innerHTML = "";
  DEMOS.forEach((p) => { const b = document.createElement("button"); b.className = "secondary"; b.textContent = p; b.onclick = () => interpret(p, 0.9); d.appendChild(b); });
}

$("speak").onclick = startListening;
$("tiles-btn").onclick = () => $("tiles").classList.toggle("hidden");
$("demo-btn").onclick = () => $("demo").classList.toggle("hidden");
$("none").onclick = () => { $("edit").classList.remove("hidden"); $("edit-input").value = currentRaw; $("edit-input").focus(); };
$("edit-ok").onclick = () => { const v = $("edit-input").value.trim(); if (v) confirmSentence(v); };
$("retry").onclick = () => { show("screen-speak"); $("raw").textContent = ""; };
$("say").onclick = () => speakAloud($("big").textContent);
$("done").onclick = () => { clearTimeout(cancelTimer); speechSynthesis.cancel && speechSynthesis.cancel(); show("screen-speak"); $("raw").textContent = ""; notice("Sent. Want to say something else?"); };
$("cancel").onclick = () => { clearTimeout(cancelTimer); $("cancel-bar").classList.add("hidden"); notice("Cancelled. Nothing was spoken."); };
$("reset").onclick = () => { history = []; store.set("se_history", []); renderHistory(); notice("Profile reset."); };

buildTiles(); renderHistory();
fetch("/api/status").then((r) => r.json()).then((s) => { $("status").textContent = s.llm ? "AI interpretation: on" : "AI key not set: using offline interpreter"; }).catch(() => {});
