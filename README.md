# SpeakEasy: voice-first assistant for students with speech impairments

## The problem

Some students **know what they want to say** and **can speak**, but their speech is hard for others to understand. This often happens with conditions like **dysarthria** or **apraxia of speech**.

In class they may have to:

- repeat themselves many times, or
- depend on a teacher, friend, or parent to “translate” what they said.

That hurts confidence and independence. The problem is **not** that they cannot think or speak — it is that **others cannot clearly understand them**.

**Who this is for:** school students (about 11–17) in India who speak with a speech impairment and need help making their words clear to teachers and classmates.  
**Who else benefits:** teachers who receive a clear sentence after the student confirms it.

## What SpeakEasy does

1. The student **speaks** (even if unclear) into the phone or tablet.
2. SpeakEasy turns that into a few **possible clear sentences**.
3. The student **checks and confirms** the right one (nothing is shared without their OK).
4. Only then is it shown in **large text** or **spoken aloud** to the teacher.

Example: heard *“Teacher… assignment… tomorrow… submit can?”* → confirmed *“Teacher, can I submit the assignment tomorrow?”*

## Setup (clone → run)

Need: **Docker Desktop** (or Docker Engine + Compose), and **Chrome or Edge** for the mic.

### 1. Clone the repo

```bash
git clone <YOUR_GITHUB_REPO_URL>
cd Hackthon
```

*(Use your real public GitHub URL.)*

---

### 2. Run **without** a `.env` / without API keys

The app **must** start with no secrets. Offline interpret + bundled samples still work.

```bash
docker compose up --build
```

Then open: **[http://localhost:3001](http://localhost:3001)**

What you should see:

- SpeakEasy main screen
- Footer / status like **AI key not set** (offline interpreter)
- **Try a sample** works without a key: plays audio, shows a **cached Saaras transcript** from our test run (not live STT), then offline interpret → confirm
- Speak falls back to **browser** speech recognition if the server STT key is missing

Stop later with: `docker compose down`

---

### 3. Run **with** Sarvam (with `.env setup`)

For real Saaras STT + LLM interpret:

1. Copy the example env file:

```bash
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

1. Edit `.env` and set at least:

```text
SARVAM_API_KEY=your-real-key-here
```

Optional (defaults are fine for the demo):

```text
LITELLM_MODEL=sarvam/sarvam-105b-conversations
SARVAM_STT_MODEL=saaras:v4
SARVAM_STT_MODE=transcribe
LLM_MAX_TOKENS=500
```

Get a key: [Sarvam dashboard](https://dashboard.sarvam.ai/) — docs: [Sarvam quickstart](https://docs.sarvam.ai/api/getting-started/quickstart).

1. Start again (Compose reads `.env` from the repo root):

```bash
docker compose up --build
```

Open **[http://localhost:3001](http://localhost:3001)** again.

With the key set:

- **Speak / Record / Upload / Try sample** use Saaras `saaras:v4`
- Interpret uses LiteLLM → `sarvam/sarvam-105b-conversations`
- UI **STT mode:** Transcribe (same language) or Code-mix (English + Hindi/Marathi). Prefer **Transcribe** for the English demo clips
- TTS is browser `speechSynthesis` only (Say it aloud).

---

### 4. Run without Docker (optional, local Python)

```bash
cd backend
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 3000
```

Open **[http://localhost:3000](http://localhost:3000)**  
(If you created a root `.env`, the backend loads it automatically.)

## Layout


| Path                | Role                                                 |
| ------------------- | ---------------------------------------------------- |
| `frontend/`         | UI, replay player, bundled demo samples              |
| `frontend/samples/` | 3 short wavs + `samples.json` for no-mic demos       |
| `backend/`          | FastAPI + LiteLLM + Sarvam STT + offline interpreter |
| `docs/`             | Architecture notes                                   |
| `scripts/`          | Smoke tests                                          |
| `tests/`            | Pytest                                               |


## The core flow

1. Tap **Speak** (Saaras when key set, else browser STT), or **Record** / **Upload**, or **Try this sample**.
2. Replay the clip if you recorded/uploaded; raw transcript shown (`Heard: ...`).
3. Server interprets into up to 3 likely sentences (LLM if key set, otherwise offline). Per-student history is disabled in this prototype submit to avoid language drift.
4. Student taps the right option, or **None of these** to edit by typing.
5. Large text; **Say it aloud** speaks it (browser TTS).
6. **Done**.

Nothing is spoken to the teacher until the student confirms an option (or edits their own sentence).

## Demo without a microphone

Use **Try a sample** (three clips at startup) — works with or without an API key.

## Extra audio

Extra short clips on Google Drive so one can try **Upload audio** with cases other than the three in-app samples.

**Files and ground truth** (from the dataset `txt.done.data`):


| File               | Ground truth                         |
| ------------------ | ------------------------------------ |
| `arctic_a0015.wav` | It is the aurora borealis.           |
| `arctic_a0030.wav` | I had faith in them.                 |
| `arctic_a0031.wav` | They were three hundred yards apart. |
| `arctic_a0036.wav` | She turned in at the hotel.          |


- **Drive folder:** [Data_IIT_Madras (extra wavs)](https://drive.google.com/drive/folders/16JO7SdeK0UlSq8yG8l7_H6dIT1V8II8T?usp=sharing)
- How to try: download a file → SpeakEasy → **Upload audio** → confirm an option. Prefer **STT mode → Transcribe** for these English clips.
- These extras are still **not** real classroom student recordings and are **not** proof of general accuracy.

**Whose data:** Indian English Dysarthric Speech — one male speaker — IIT Madras / AIKosh–BHASHINI (CC BY 4.0). Same credit as below.

## Sample audio credit (original source)

This is a **prototype**. Getting first-hand classroom dysarthric speech for this use case is difficult. The bundled clips are short English excerpts from the public **Indian English Dysarthric Speech** dataset (IIT Madras SMT Lab / BHASHINI distribution, CC BY 4.0) — **one male speaker** — used only as a sanity-check demo. They are **not** classroom recordings, not training data, and not evidence of general accuracy. Next step: evaluate on real school/therapist audio with consent.

**Original / catalog source (AIKosh):**  
[Indian English Dysarthric Speech dataset](https://aikosh.indiaai.gov.in/home/datasets/details/indian_english_dysarthric_speech_dataset.html)  
(SMT Lab, IIT Madras / Digital India BHASHINI Division, CC BY 4.0 — one male speaker, ~8.5 minutes / 73 English sentences). We only ship three short excerpts in this repo.

**Paper to cite:**  
Prakash, Reddy and Murthy, “Improvement of Continuous Dysarthric Speech Quality,” SLPAT 2016:  
[https://www.iitm.ac.in/donlab/indictts/downloads/SLPAT16.pdf](https://www.iitm.ac.in/donlab/indictts/downloads/SLPAT16.pdf)  

## Privacy

No audio is stored by SpeakEasy. Uploaded / recorded audio is forwarded in memory only and discarded immediately after transcription.

## Honest limits

- So far we have only sanity-checked with **public audio from one speaker** (the bundled IE dysarthria clips). That is **not** the same as testing with many real students in a classroom.
- **Real student speech testing is still needed** (with consent) before anyone can claim it works for school use.
- Browser speech recognition is not trained on atypical speech, so accuracy on severe dysarthria will be limited. Server STT quality on atypical speech is also unproven here.
- Demo results are **on this sample only** — not general accuracy.

## Further improvements planned (based on testing)

- **Real classroom testing** with consent — beyond one public IE speaker
- **Re-enable per-student history** safely (turned off for this submit: it caused language drift)
- **Richer Saaras output** — `language_probability`, word/segment timestamps for confidence UI
- **Clearer STT errors** — over 30s, bad format, invalid key (friendly messages + retry)
- **Longer audio path** — Batch API or WebSocket if clips exceed REST 30s / need live partials
- **Mic audio normalize** — record/convert to 16 kHz mono WAV when we control capture
- **Eval harness** — WER + interpret recovery on labeled clips; report failures honestly
- **Show latency** — speech end → options on screen
- **More Indic classroom intents** — Hindi/Marathi offline + interpret examples
- **Optional modes for eval** — e.g. verbatim (not student default)
- **Teacher/therapist view** — later

## Config

See `.env.example`: `SARVAM_API_KEY`, `LITELLM_MODEL`, `SARVAM_STT_MODEL`, `SARVAM_STT_MODE`, `LLM_MAX_TOKENS` (default 500), timeouts and session cap.

## Tests

```bash
cd backend
pip install -r requirements.txt
cd ..
PYTHONPATH=backend pytest tests/ -q
```

