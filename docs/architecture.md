# SpeakEasy architecture

## Layout

- `frontend/` — static UI (HTML/CSS/JS). Browser `speechSynthesis` for TTS. Bundled samples under `frontend/samples/`.
- `backend/` — FastAPI. Serves the UI and `/api/*`.
- `docs/` — design notes.
- `scripts/` — smoke helpers.
- `tests/` — unit/API tests.

## Interpret flow

1. Client sends `{ transcript, lang, history }` to `POST /api/interpret` (UI always sends `history: []` for this submit).
2. If `SARVAM_API_KEY` is set, `voice_ai.py` calls LiteLLM (`LITELLM_MODEL`, default `sarvam/sarvam-105b-conversations`).
3. Prompt forbids translation; server can filter history by script if history is re-enabled later.
4. LLM JSON array is validated with Pydantic (`LlmOptionList`); empty/`content=None` falls back to `reasoning_content` then offline.
5. On missing key or LLM failure → `offline_interpret.py` (classroom keyword intents).
6. Client shows up to 3 options; **nothing is spoken without student confirmation** (Quick mode removed).
7. Recent-sentences / localStorage profile UI is disabled for this submit (re-enable after more tuning).

## STT flow

1. When the STT key is set, **Speak**, **Record**, and **Upload** use `MediaRecorder` / file upload → `POST /api/transcribe` → Saaras `saaras:v4` (REST).
2. UI STT mode is **Transcribe** (default) or **Code-mix** only (no translate). Server validates.
3. Up to 50 `keyterms` (classroom + demo-sample words) are attached on v4 REST multipart calls.
4. Content-Type is normalized (e.g. strip `audio/webm;codecs=opus` → `audio/webm`) so Saaras accepts browser recordings.
5. Browser Web Speech API is used for Speak **only when the key is missing**.
6. Audio is never written to disk; replay uses an in-browser object URL.
7. Three bundled samples at startup:
   - **Key set:** live Saaras → interpret
   - **No key:** play audio → **cached Saaras transcript** from our test run (in `samples.json`) → offline interpret  
     (honest demo; not live STT without a key)

## Providers

Chat goes through **LiteLLM** so the model string can change without renaming modules. Auth: `SARVAM_API_KEY` ([Sarvam quickstart](https://docs.sarvam.ai/api/getting-started/quickstart), [LiteLLM Sarvam](https://docs.litellm.ai/docs/providers/sarvam)).

Server-side STT uses **Sarvam Saaras** via direct REST (`/speech-to-text`). Short classroom clips stay under the REST ~30s limit.

TTS is browser `speechSynthesis` only (no Bulbul).

## Docker

- Root `Dockerfile` + `docker-compose.yml` (`build: .`).
- Host port **3001** → container **3000** (`http://localhost:3001`).
- App starts with no `.env`; optional env vars listed in `.env.example`.

## Privacy

No audio stored on disk. Uploads and recordings are held in memory only. Per-student correction history is not persisted in this submit build.
