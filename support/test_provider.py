"""Synthetic Responses protocol fixtures. No credentials or network required."""
from io import StringIO
import json
import subprocess
from unittest.mock import patch

from django.test import SimpleTestCase

from . import responses_worker as worker
from .provider import configure


CONFIG = {
    "MIDSA_HELP_PROVIDER": "openai", "MIDSA_HELP_MODEL": "fixture-1",
    "MIDSA_HELP_MONTHLY_CALLS": "2", "MIDSA_HELP_OPENAI_API_KEY": "dummy-only",
}
FIELDS = {"question": "When?", "passage": "In April."}
TEXT = {"type": "output_text", "text": '{"supported":true}'}
MESSAGE = {"type": "message", "status": "completed", "role": "assistant", "content": [TEXT]}
OK = {"status": "completed", "output": [MESSAGE]}


def simulate_worker(argv, *, input, **kwargs):
    with patch.object(worker.sys, "stdin", StringIO(input.decode("ascii"))):
        return subprocess.CompletedProcess(argv, 0, stdout=b"1" if worker.main() else b"0")


class ResponsesTests(SimpleTestCase):
    def setUp(self):
        transport = patch.object(worker, "HTTPSConnection")
        self.https = transport.start()
        self.addCleanup(transport.stop)
        self.connection = self.https.return_value
        self.response = self.connection.getresponse.return_value
        self.response.status = 200
        self.response.length = None
        self.response.read.return_value = json.dumps(OK).encode()
        process = patch("support.provider.subprocess.run", side_effect=simulate_worker)
        self.run_worker = process.start()
        self.addCleanup(process.stop)
        self.check, cap = configure(CONFIG)
        self.assertEqual(cap, 2)

    def test_config_is_explicit(self):
        for field in CONFIG:
            env = CONFIG.copy()
            del env[field]
            env["OPENAI_API_KEY"] = "unrelated"
            self.assertEqual(configure(env), (None, 0))
        for field, values in [
            ("MIDSA_HELP_PROVIDER", ["", "on", "OpenAI"]),
            ("MIDSA_HELP_MONTHLY_CALLS", ["0", "-2", "1.2", "9" * 5000, " 2"]),
            ("MIDSA_HELP_MODEL", ["", "  ", "model\n", "https://example.invalid"]),
            ("MIDSA_HELP_OPENAI_API_KEY", ["", "  ", "x\r\nHeader:value"]),
        ]:
            for value in values:
                self.assertEqual(configure(CONFIG | {field: value}), (None, 0))
        self.run_worker.assert_not_called()

    def test_protocol(self):
        self.assertTrue(self.check(**FIELDS))
        args, kwargs = self.run_worker.call_args
        self.assertEqual(kwargs["timeout"], 5)
        self.assertNotIn("dummy-only", repr((args, kwargs["env"])))
        self.assertEqual(kwargs["stderr"], subprocess.DEVNULL)
        self.https.assert_called_once_with("api.openai.com", timeout=3)
        self.connection.request.assert_called_once()
        method, path, body, headers = self.connection.request.call_args.args
        self.assertEqual((method, path), ("POST", "/v1/responses"))
        self.assertEqual(headers, {"Authorization": "Bearer dummy-only", "Content-Type": "application/json"})
        payload = json.loads(body)
        self.assertTrue(payload.pop("instructions"))
        self.assertEqual(json.loads(payload.pop("input")), FIELDS)
        self.assertIs(payload["store"], False)
        self.assertEqual(payload, {
            "model": "fixture-1", "store": False, "max_output_tokens": 256,
            "text": {"format": {
                "type": "json_schema", "name": "faq_support", "strict": True,
                "schema": {"type": "object", "properties": {"supported": {"type": "boolean"}},
                           "required": ["supported"], "additionalProperties": False},
            }},
        })
        self.response.read.assert_called_once_with(65537)
        self.connection.close.assert_called_once()

    def test_abstain_on_untrusted_output(self):
        invalid = [
            {}, OK | {"status": "incomplete"}, OK | {"error": {"message": "private"}},
            OK | {"refusal": "no"}, OK | {"incomplete_details": {}}, OK | {"output": []}, OK | {"output": [MESSAGE, MESSAGE]},
            OK | {"output": [{"type": "function_call"}, MESSAGE]},
        ]
        for changes in [{"content": []}, {"role": "user"}, {"status": "incomplete"},
                        {"content": [{"type": "refusal"}]}, {"content": [TEXT, {"type": "refusal"}]}]:
            invalid.append(OK | {"output": [MESSAGE | changes]})
        for value in ["malformed", "true", "{}", '{"supported":false}', '{"supported":1}',
                      '{"supported":"true"}', '{"supported":true,"text":"made up"}',
                      '{"supported":false,"supported":true}']:
            invalid.append(OK | {"output": [MESSAGE | {"content": [TEXT | {"text": value}]}]})
        for raw in [b"", b"{", b"\xff", b"x" * 65537, *(json.dumps(item).encode() for item in invalid)]:
            with self.subTest(raw=raw[:150]):
                self.response.read.return_value = raw
                self.assertIs(self.check(**FIELDS), False)

    def test_http_errors_and_truncation(self):
        for status in [201, 301, 401, 429, 500]:
            self.response.status = status
            self.assertFalse(self.check(**FIELDS))
        self.response.status = 200
        self.response.length = 65537
        self.assertFalse(self.check(**FIELDS))
        self.response.read.assert_not_called()
        self.response.length = 65400
        self.assertFalse(self.check(**FIELDS))
        self.assertEqual(self.connection.request.call_count, 7)

    def test_bounds_and_sensitive_input(self):
        for field, value in [("question", "q" * 301), ("passage", "p" * 4001),
                             ("passage", "Ticket 123"), ("passage", "ID 1234"), ("passage", " "), ("passage", "Email someone@example.invalid")]:
            self.assertFalse(self.check(**(FIELDS | {field: value})))
        self.run_worker.assert_not_called()

    def test_timeout_no_retry_or_diagnostics(self):
        with self.assertNoLogs(level="DEBUG"):
            self.connection.getresponse.side_effect = TimeoutError("sensitive body")
            self.assertFalse(self.check(**FIELDS))
            self.connection.request.assert_called_once()
            self.connection.close.assert_called_once()
            self.run_worker.side_effect = subprocess.TimeoutExpired("worker", 5)
            self.assertFalse(self.check(**FIELDS))
            self.assertEqual(self.run_worker.call_count, 2)
