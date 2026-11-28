# SpeakEasy: voice-first assistant for students with speech impairments

Theme: **Inclusive education**. A student speaks (even if unclear), SpeakEasy rebuilds the sentence they most likely meant, the student confirms it, and only then is it shown large or spoken aloud to the teacher.

## Run

```bash
docker compose up --build
```

Open http://localhost:3000 in **Chrome or Edge** (speech recognition uses the browser's Web Speech API, so it needs internet and microphone permission).

No keys are needed to start. Without a key the app uses a built-in offline interpreter (classroom phrase matching in English, Hindi, Marathi and mixed speech) and shows "AI key not set". To use an LLM for interpretation, copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`.

Without Docker: `node server.js` (Node 18+, zero dependencies).

## The core flow

1. Tap **Speak** (language: English / हिन्दी / मराठी).
2. Live waveform-style pulse, raw transcript shown ("Heard: ...").
3. Server interprets the transcript into up to 3 likely sentences (LLM if key set, otherwise offline interpreter; both use the student's last 20 confirmed corrections).
4. Student taps the right option, or **None of these** to edit by typing.
5. Sentence appears in large text; **Say it aloud** speaks it in the matching language.
6. **Done**: "Sent. Want to say something else?"

**Quick mode**: if recognition confidence is at least 0.8, the top option is spoken automatically after a 2-second Cancel window. Careful mode (default) never speaks anything the student has not confirmed.

## When things go wrong

| Situation | Behaviour |
|---|---|
| Mic blocked / no mic | Clear message to allow the microphone |
| Silence or noise ("no-speech") | "It may be noisy here. Move closer and tap Speak again." |
| Low confidence (< 0.6) | "I'm not sure I heard you right", options still shown to choose from |
| Misheard / wrong guess | **None of these** lets the student type; the correction is remembered locally |
| No internet / speech service down | Message, plus **Pick words for me** tiles and demo phrases still work |
| LLM down or key missing | Falls back to the offline interpreter |
| Browser without speech recognition | Message to use Chrome/Edge; demo phrases work |

## Demo without a microphone

Click **Demo phrases (no mic)** and tap one, e.g. "teacher assignment tomorrow submit can".

## Privacy

No audio is stored by SpeakEasy. Corrections are kept only in the browser's localStorage (**Reset my profile** clears them). Browser speech recognition is handled by the browser vendor's service.

## Honest limits

Browser speech recognition is not trained on atypical speech, so accuracy on severe dysarthria will be limited. The prototype relies on the confirm step, phrase tiles and per-student correction memory to stay usable. The offline interpreter covers about 14 classroom intents only.

## Config

See `.env.example`: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`.
