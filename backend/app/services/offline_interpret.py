"""Offline classroom intent matcher (no API key). Port of the original Node localInterpret."""
from __future__ import annotations

import re
from typing import Any

# Classroom intents: keywords (en/hi/mr, romanised) + clean sentence per language.
INTENTS: list[dict[str, Any]] = [
    {
        "kw": ["teacher", "assignment", "homework", "submit", "tomorrow", "kal", "udya", "jama"],
        "en": "Teacher, can I submit the assignment tomorrow?",
        "hi": "सर, क्या मैं असाइनमेंट कल जमा कर सकता हूँ?",
        "mr": "सर, मी असाइनमेंट उद्या जमा करू का?",
    },
    {
        "kw": ["toilet", "washroom", "bathroom", "restroom"],
        "en": "May I go to the toilet, please?",
        "hi": "क्या मैं शौचालय जा सकता हूँ?",
        "mr": "मी शौचालयात जाऊ का?",
    },
    {
        "kw": ["water", "paani", "pani", "pyaas", "thirsty", "pyas"],
        "en": "May I drink some water, please?",
        "hi": "क्या मैं पानी पी सकता हूँ?",
        "mr": "मी पाणी पिऊ का?",
    },
    {
        "kw": ["repeat", "again", "phir", "punha", "once", "dobara"],
        "en": "Could you please repeat that?",
        "hi": "क्या आप दोबारा बोल सकते हैं?",
        "mr": "तुम्ही पुन्हा सांगाल का?",
    },
    {
        "kw": ["understand", "samajh", "samjhal", "explain", "confused", "samjha"],
        "en": "I did not understand. Could you explain it again?",
        "hi": "मुझे समझ नहीं आया। क्या आप फिर समझा सकते हैं?",
        "mr": "मला समजले नाही. तुम्ही पुन्हा समजावून सांगाल का?",
    },
    {
        "kw": ["question", "doubt", "sawal", "prashn", "puchna", "vichar"],
        "en": "I have a question.",
        "hi": "मेरा एक सवाल है।",
        "mr": "माझा एक प्रश्न आहे.",
    },
    {
        "kw": ["help", "madad", "madat", "sahayata"],
        "en": "I need help, please.",
        "hi": "मुझे मदद चाहिए।",
        "mr": "मला मदत हवी आहे.",
    },
    {
        "kw": ["time", "more", "extra", "finish", "complete", "waqt", "vel"],
        "en": "Could I have a little more time to finish?",
        "hi": "क्या मुझे पूरा करने के लिए थोड़ा और समय मिल सकता है?",
        "mr": "मला पूर्ण करण्यासाठी थोडा जास्त वेळ मिळेल का?",
    },
    {
        "kw": ["sick", "unwell", "ill", "pain", "headache", "dard", "tabyat", "feverish", "fever"],
        "en": "I am not feeling well.",
        "hi": "मेरी तबीयत ठीक नहीं है।",
        "mr": "माझी तब्येत ठीक नाही.",
    },
    {
        "kw": ["parents", "mother", "father", "mummy", "papa", "call", "phone", "ghar", "home"],
        "en": "May I call my parents, please?",
        "hi": "क्या मैं अपने माता-पिता को फ़ोन कर सकता हूँ?",
        "mr": "मी माझ्या पालकांना फोन करू का?",
    },
    {
        "kw": ["group", "sit", "partner", "friends", "saath", "sobat"],
        "en": "May I sit with my group?",
        "hi": "क्या मैं अपने ग्रुप के साथ बैठ सकता हूँ?",
        "mr": "मी माझ्या गटासोबत बसू का?",
    },
    {
        "kw": ["library", "book", "books", "kitab", "pustak"],
        "en": "May I go to the library?",
        "hi": "क्या मैं पुस्तकालय जा सकता हूँ?",
        "mr": "मी वाचनालयात जाऊ का?",
    },
    {
        "kw": ["slow", "slowly", "fast", "dheere", "halu"],
        "en": "Could you please speak a little slower?",
        "hi": "क्या आप थोड़ा धीरे बोल सकते हैं?",
        "mr": "तुम्ही थोडे हळू बोलाल का?",
    },
    {
        "kw": ["thank", "thanks", "dhanyavad", "shukriya", "aabhar"],
        "en": "Thank you, teacher.",
        "hi": "धन्यवाद, सर।",
        "mr": "धन्यवाद, सर.",
    },
]


def lang_key(lang: str | None) -> str:
    if (lang or "").startswith("hi"):
        return "hi"
    if (lang or "").startswith("mr"):
        return "mr"
    return "en"


def tokens(s: str | None) -> list[str]:
    cleaned = re.sub(r"[^\w\s]", " ", (s or "").lower(), flags=re.UNICODE)
    return [t for t in cleaned.split() if t]


def _token_score(toks: list[str], keywords: list[str]) -> int:
    score = 0
    for t in toks:
        for k in keywords:
            if t == k or (len(t) > 3 and k.startswith(t)):
                score += 1
                break
    return score


def _hist_field(h: Any, name: str) -> str:
    if isinstance(h, dict):
        return str(h.get(name, "") or "")
    return str(getattr(h, name, "") or "")


def offline_interpret(
    transcript: str,
    lang: str = "en-IN",
    history: list[Any] | None = None,
) -> list[str]:
    """Keyword overlap against classroom intents + the student's past corrections."""
    toks = tokens(transcript)
    key = lang_key(lang)
    out: list[str] = []
    norm = " ".join(toks)

    for h in history or []:
        raw = _hist_field(h, "raw")
        final = _hist_field(h, "final")
        if " ".join(tokens(raw)) == norm and final and final not in out:
            out.append(final)

    scored: list[tuple[int, dict[str, Any]]] = []
    for it in INTENTS:
        s = _token_score(toks, it["kw"])
        if s > 0:
            scored.append((s, it))
    scored.sort(key=lambda x: x[0], reverse=True)

    for _, it in scored:
        sentence = it[key]
        if len(out) < 3 and sentence not in out:
            out.append(sentence)

    if not out and toks:
        t = transcript.strip()
        if t and not re.search(r"[.?!]$", t):
            t = t[0].upper() + t[1:] + "."
        elif t:
            t = t[0].upper() + t[1:]
        out.append(t)

    return out[:3]
