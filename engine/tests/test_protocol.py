import io
import json

import pytest

from urbvocal_engine.protocol import Channel, EngineError, Request


def test_parse_valid_request():
    request = Request.parse('{"id": 7, "method": "ping", "params": {"a": 1}}')
    assert request.id == "7"
    assert request.method == "ping"
    assert request.params == {"a": 1}


@pytest.mark.parametrize("line", ["kein json", "[]", '{"id": 1}', '{"method": "x", "params": 3}'])
def test_parse_rejects_invalid_lines(line):
    with pytest.raises(EngineError):
        Request.parse(line)


def test_channel_writes_one_json_object_per_line():
    out = io.StringIO()
    channel = Channel(out)
    channel.respond("1", {"text": "Größe"})
    channel.emit("job.progress", {"fraction": 0.5})
    channel.fail("2", "internal", "kaputt")

    lines = [json.loads(line) for line in out.getvalue().splitlines()]
    assert lines[0] == {"type": "response", "id": "1", "ok": True, "result": {"text": "Größe"}}
    assert lines[1]["type"] == "event" and lines[1]["event"] == "job.progress"
    assert lines[2]["ok"] is False and lines[2]["error"]["code"] == "internal"
