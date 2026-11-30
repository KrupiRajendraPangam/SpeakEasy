from io import BytesIO

from fastapi.testclient import TestClient

from app.main import app
from app.services.stt import normalize_audio_content_type
from app.services.voice_ai import _filter_history, _parse_options

client = TestClient(app)


def test_status_no_key():
    r = client.get("/api/status")
    assert r.status_code == 200
    data = r.json()
    assert data["llm"] is False
    assert data["model"] is None
    assert data["extra"]["stt"]["available"] is False
    assert "transcribe" in data["extra"]["stt"]["modes"]
    assert "codemix" in data["extra"]["stt"]["modes"]


def test_interpret_offline():
    r = client.post(
        "/api/interpret",
        json={"transcript": "toilet go can sir", "lang": "en-IN", "history": []},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["source"] == "offline"
    assert data["note"] == "key not set"
    assert "toilet" in data["options"][0].lower()


def test_interpret_empty():
    r = client.post("/api/interpret", json={"transcript": "", "lang": "en-IN"})
    assert r.status_code == 400


def test_transcribe_requires_key():
    r = client.post(
        "/api/transcribe",
        files={"file": ("sample.webm", BytesIO(b"abc"), "audio/webm")},
        data={"lang": "en-IN", "mode": "codemix"},
    )
    assert r.status_code == 503
    assert r.json()["detail"] == "key not set"


def test_transcribe_rejects_translate_mode():
    r = client.post(
        "/api/transcribe",
        files={"file": ("sample.webm", BytesIO(b"abc"), "audio/webm")},
        data={"lang": "en-IN", "mode": "translate"},
    )
    assert r.status_code == 400
    assert "transcribe or codemix" in r.json()["detail"]


def test_samples_json_served():
    r = client.get("/samples/samples.json")
    assert r.status_code == 200
    data = r.json()
    assert isinstance(data, list) and len(data) == 3
    assert data[0]["file"].endswith(".wav")
    for item in data:
        assert item.get("ground_truth") or item.get("transcript")
        assert "Classroom" not in (item.get("label") or "")
        wav = client.get("/samples/" + item["file"])
        assert wav.status_code == 200
        assert len(wav.content) > 1000


def test_index():
    r = client.get("/")
    assert r.status_code == 200
    assert "SpeakEasy" in r.text
    assert "stt-mode" in r.text
    assert "Try a sample" in r.text
    assert "dysarthric" in r.text.lower() or "public dataset" in r.text.lower()


def test_normalize_webm_content_type():
    assert normalize_audio_content_type("audio/webm;codecs=opus", "recording.webm") == "audio/webm"
    assert normalize_audio_content_type("audio/webm;codecs=opus") == "audio/webm"
    assert normalize_audio_content_type(None, "speak.webm") == "audio/webm"


def test_parse_options_pydantic():
    assert _parse_options('["Hello", "Hi there"]') == ["Hello", "Hi there"]
    assert _parse_options("not json") == []
    assert _parse_options("[]") == []
    assert _parse_options('Here: ["a", 1, "b"]') == ["a", "b"]


def test_filter_history_keeps_same_script():
    hist = [
        {"raw": "yards", "final": "ते तीनशे यार्ड दूर होते."},
        {"raw": "forget", "final": "Will we again forget it."},
    ]
    kept = _filter_history("They were three hundred yards apart.", hist)
    assert len(kept) == 1
    assert kept[0][1].startswith("Will we")
