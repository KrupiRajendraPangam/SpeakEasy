from app.services.offline_interpret import offline_interpret


def test_water_english():
    opts = offline_interpret("pani peena hai", "en-IN", [])
    assert opts
    assert "water" in opts[0].lower() or "पानी" in opts[0]


def test_assignment_english():
    opts = offline_interpret("teacher assignment tomorrow submit can", "en-IN", [])
    assert opts[0].startswith("Teacher")


def test_history_preferred():
    hist = [{"raw": "xyz water", "final": "Custom water please."}]
    opts = offline_interpret("xyz water", "en-IN", hist)
    assert opts[0] == "Custom water please."


def test_emptyish_returns_capitalized():
    opts = offline_interpret("hello world", "en-IN", [])
    assert opts[0].endswith(".")
