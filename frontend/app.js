// SpeakEasy front end. Mic/upload/record use Saaras when STT key is set; browser Web Speech only as fallback.
const $ = (id) => document.getElementById(id);
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const LOW_CONF = 0.6;
// Per-student history UI disabled for this submit (was biasing interpret language).
let currentRaw = "";
let rec = null, listening = false;
let mediaRecorder = null, recordingStream = null, recordChunks = [];
let speakRecorder = null, speakStream = null, speakChunks = [];
let speakRecording = false;
let replayUrl = null;
let appStatus = { llm: false, stt: { available: false } };

const notice = (m) => { $("notice").textContent = m || ""; };
const show = (id) => { for (const s of ["screen-speak", "screen-options", "screen-output"]) $(s).classList.toggle("hidden", s !== id); };
const lang = () => $("lang").value;
const sttMode = () => ($("stt-mode") && $("stt-mode").value) || "transcribe";
const sttAvailable = () => !!(appStatus.stt && appStatus.stt.available);

function speakAloud(text) {
  if (!("speechSynthesis" in window)) { notice("Voice output is not supported in this browser. Show the screen instead."); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.lang = lang(); speechSynthesis.speak(u);
}

function showOutput(text) {
  $("big").textContent = text; show("screen-output");
}

function confirmSentence(final) {
  showOutput(final);
}

function setBusy(isBusy, label) {
  $("record-btn").disabled = isBusy && !$("record-btn").classList.contains("recording");
  $("upload-btn").disabled = isBusy;
  $("speak").disabled = isBusy && !speakRecording && !listening;
  if (label) $("status").textContent = label;
}

function clearReplay() {
  const audio = $("replay-audio");
  if (audio) { audio.pause(); audio.removeAttribute("src"); audio.load(); }
  if (replayUrl) { URL.revokeObjectURL(replayUrl); replayUrl = null; }
  $("replay").classList.add("hidden");
  $("replay-label").textContent = "";
}

function showReplay(blob, label) {
  clearReplay();
  if (!blob || !blob.size) return;
  replayUrl = URL.createObjectURL(blob);
  $("replay-audio").src = replayUrl;
  $("replay-label").textContent = label || "Your audio";
  $("replay").classList.remove("hidden");
}

async function interpret(transcript, confidence) {
  currentRaw = transcript; $("raw").textContent = "Heard: " + transcript;
  if (confidence !== null && confidence < LOW_CONF) notice("I'm not sure I heard you right. Check the options, or try again.");
  else notice("");
  let data;
  try {
    const r = await fetch("/api/interpret", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ transcript, lang: lang(), history: [] }) });
    data = await r.json();
  } catch {
    notice("Offline: showing what I heard. You can edit it or try a sample."); data = { options: [transcript], source: "none" };
  }
  $("status").textContent = data.source === "llm" ? "Interpreted by AI model" : "Offline interpreter (" + (data.note || "no server") + ")";
  const options = data.options || [transcript];
  renderOptions(options);
}

function renderOptions(options) {
  const box = $("options"); box.innerHTML = "";
  options.forEach((o) => { const b = document.createElement("button"); b.className = "opt"; b.textContent = o; b.onclick = () => confirmSentence(o); box.appendChild(b); });
  $("edit").classList.add("hidden"); show("screen-options");
}

/** Browser Web Speech — only when server STT key is missing. */
function startBrowserListening() {
  if (!SR) { notice("This browser has no speech recognition. Use Chrome or Edge, or try Upload / a sample."); return; }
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
    else if (e.error === "network") notice("Speech service needs internet. Try Record audio, Upload audio, or a sample clip.");
    else if (e.error === "audio-capture") notice("No microphone found.");
    else notice("Something went wrong (" + e.error + "). Please try again.");
  };
  rec.onend = () => {
    listening = false; $("speak").classList.remove("listening");
    if (finalText.trim()) interpret(finalText.trim(), conf === 0 ? null : conf);
    else if (!gotResult && !$("notice").textContent) notice("I couldn't catch that. Try again, or use Record audio / a sample.");
  };
  try { rec.start(); } catch { notice("Could not start the microphone. Try again."); }
}

function cleanAudioType(mime, filename) {
  // Saaras rejects "audio/webm;codecs=opus" — only bare types like audio/webm.
  const base = String(mime || "").split(";")[0].trim().toLowerCase();
  if (base && base !== "application/octet-stream") return base;
  const name = String(filename || "").toLowerCase();
  if (name.endsWith(".webm")) return "audio/webm";
  if (name.endsWith(".wav")) return "audio/wav";
  if (name.endsWith(".mp3")) return "audio/mpeg";
  return "audio/webm";
}

async function transcribeBlob(blob, filename, replayLabel) {
  if (replayLabel !== false) showReplay(blob, replayLabel || filename || "Your audio");
  const safeType = cleanAudioType(blob && blob.type, filename);
  const uploadBlob = blob && blob.type === safeType ? blob : new Blob([blob], { type: safeType });
  const form = new FormData();
  form.append("file", uploadBlob, filename);
  form.append("lang", lang());
  form.append("mode", sttMode());
  setBusy(true, "Uploading audio…");
  notice("");
  try {
    const r = await fetch("/api/transcribe", { method: "POST", body: form });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : "Could not transcribe audio.");
    $("status").textContent = "Transcribed by server STT (" + (data.note || data.source || "server") + ")";
    $("raw").textContent = "Heard: " + data.transcript;
    await interpret(data.transcript, null);
  } catch (err) {
    const msg = String(err && err.message || err);
    if (msg.includes("key not set")) notice("Server voice transcription key not set. Use browser Speak or a sample clip.");
    else notice("Could not transcribe audio. " + msg);
  } finally {
    setBusy(false, "");
  }
}

async function startOrStopSpeakSaaras() {
  if (speakRecording && speakRecorder && speakRecorder.state === "recording") {
    speakRecorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
    notice("This browser cannot record audio here. Try Upload audio or a sample clip.");
    return;
  }
  try {
    speakStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    speakChunks = [];
    const speakMime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : undefined;
    speakRecorder = speakMime ? new MediaRecorder(speakStream, { mimeType: speakMime }) : new MediaRecorder(speakStream);
    speakRecorder.ondataavailable = (e) => { if (e.data && e.data.size) speakChunks.push(e.data); };
    speakRecorder.onstop = async () => {
      speakRecording = false;
      $("speak").classList.remove("listening");
      $("speak").querySelector("span").textContent = "Speak";
      const blob = new Blob(speakChunks, { type: cleanAudioType(speakRecorder.mimeType, "speak.webm") });
      if (speakStream) speakStream.getTracks().forEach((t) => t.stop());
      speakStream = null;
      if (blob.size) await transcribeBlob(blob, "speak.webm", "Mic recording");
      else notice("No audio was recorded. Please try again.");
    };
    speakRecorder.start();
    speakRecording = true;
    $("speak").classList.add("listening");
    $("speak").querySelector("span").textContent = "Stop";
    $("status").textContent = "Recording… tap Speak again to stop";
    notice("Speak, then tap Speak again to stop. Audio goes to Saaras.");
    $("raw").textContent = "Listening…";
  } catch {
    notice("Could not start recording. Allow microphone access or use Upload audio.");
  }
}

function onSpeakClick() {
  if (sttAvailable()) startOrStopSpeakSaaras();
  else {
    notice("Server STT key not set — using browser speech recognition.");
    startBrowserListening();
  }
}

async function startOrStopRecording() {
  if (mediaRecorder && mediaRecorder.state === "recording") {
    mediaRecorder.stop();
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
    notice("This browser cannot record audio here. Try Upload audio or browser Speak.");
    return;
  }
  if (!sttAvailable()) {
    notice("Server voice transcription key not set. Use Speak (browser) or a sample clip.");
    return;
  }
  try {
    recordingStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordChunks = [];
    const recMime = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : undefined;
    mediaRecorder = recMime ? new MediaRecorder(recordingStream, { mimeType: recMime }) : new MediaRecorder(recordingStream);
    mediaRecorder.ondataavailable = (e) => { if (e.data && e.data.size) recordChunks.push(e.data); };
    mediaRecorder.onstop = async () => {
      $("record-btn").classList.remove("recording");
      $("record-btn").textContent = "Record audio";
      const blob = new Blob(recordChunks, { type: cleanAudioType(mediaRecorder.mimeType, "recording.webm") });
      if (recordingStream) recordingStream.getTracks().forEach((t) => t.stop());
      recordingStream = null;
      if (blob.size) await transcribeBlob(blob, "recording.webm", "Recorded audio");
      else notice("No audio was recorded. Please try again.");
    };
    mediaRecorder.start();
    $("record-btn").classList.add("recording");
    $("record-btn").textContent = "Stop recording";
    $("status").textContent = "Recording… tap again to stop";
    notice("Speak, then tap Stop recording.");
  } catch {
    notice("Could not start recording. Allow microphone access or use Upload audio.");
  }
}

function renderStatusSummary() {
  const stt = appStatus.stt || { available: false };
  $("stt-note").textContent = stt.available
    ? "Speak, Record, and Upload use Saaras STT. For English samples, prefer Transcribe (see help above)."
    : "Server STT key not set. Browser Speak works; samples use cached Saaras Heard + offline interpret.";
}

async function trySample(sample) {
  const url = "/samples/" + sample.file;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("sample missing");
    const blob = await res.blob();
    showReplay(blob, sample.label || sample.file);
    if (sttAvailable()) {
      await transcribeBlob(blob, sample.file || "sample.wav", false);
    } else {
      // No key: use cached Saaras Heard from our test run (honest demo), then offline interpret.
      const heard = sample.cached_transcript || sample.transcript || sample.ground_truth;
      notice(sample.cached_note || "No STT key — using cached Saaras transcript from our test run + offline interpret.");
      $("status").textContent = "Sample (cached Saaras transcript + offline interpret)";
      await interpret(heard, 0.9);
    }
  } catch {
    notice("Could not load sample audio.");
  }
}

async function loadSamples() {
  const list = $("samples-list");
  if (!list) return;
  try {
    const r = await fetch("/samples/samples.json");
    if (!r.ok) throw new Error("no samples");
    const samples = await r.json();
    list.innerHTML = "";
    samples.forEach((s) => {
      const card = document.createElement("div");
      card.className = "sample-card";
      const title = document.createElement("p");
      title.className = "sample-label";
      title.textContent = s.label || s.id;
      const gt = document.createElement("p");
      gt.className = "sample-ground-truth";
      gt.textContent = "Ground truth: " + (s.ground_truth || s.transcript || "");
      const play = document.createElement("button");
      play.className = "secondary";
      play.type = "button";
      play.textContent = "Play";
      play.onclick = async () => {
        const audio = $("replay-audio");
        try {
          const res = await fetch("/samples/" + s.file);
          const blob = await res.blob();
          showReplay(blob, s.label || s.file);
          audio.play().catch(() => {});
        } catch {
          notice("Could not play sample.");
        }
      };
      const tryBtn = document.createElement("button");
      tryBtn.type = "button";
      tryBtn.textContent = "Try this sample";
      tryBtn.onclick = () => trySample(s);
      card.appendChild(title);
      card.appendChild(gt);
      card.appendChild(play);
      card.appendChild(tryBtn);
      list.appendChild(card);
    });
  } catch {
    $("samples").classList.add("hidden");
  }
}

$("speak").onclick = onSpeakClick;
$("record-btn").onclick = startOrStopRecording;
$("upload-btn").onclick = () => {
  if (!sttAvailable()) {
    notice("Server voice transcription key not set. Use Speak or a sample clip.");
    return;
  }
  $("upload-input").click();
};
$("upload-input").onchange = async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = "";
  if (file) await transcribeBlob(file, file.name || "audio-upload", file.name || "Uploaded audio");
};
$("replay-clear").onclick = clearReplay;
$("none").onclick = () => { $("edit").classList.remove("hidden"); $("edit-input").value = currentRaw; $("edit-input").focus(); };
$("edit-ok").onclick = () => { const v = $("edit-input").value.trim(); if (v) confirmSentence(v); };
$("retry").onclick = () => { show("screen-speak"); $("raw").textContent = ""; };
$("say").onclick = () => speakAloud($("big").textContent);
$("done").onclick = () => { speechSynthesis.cancel && speechSynthesis.cancel(); show("screen-speak"); $("raw").textContent = ""; notice("Sent. Want to say something else?"); };

loadSamples();
fetch("/api/status")
  .then((r) => r.json())
  .then((s) => {
    appStatus = { llm: s.llm, stt: (s.extra && s.extra.stt) || { available: false } };
    $("status").textContent = s.llm ? "AI interpretation: on" : "AI key not set: using offline interpreter";
    renderStatusSummary();
  })
  .catch(() => {});
