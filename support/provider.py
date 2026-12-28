"""Optional FAQ screen. The HTTP worker runs separately for a hard wall-clock limit."""
import json
import os
from pathlib import Path
import re
import subprocess
import sys


def configure(env):
    if env.get("MIDSA_HELP_PROVIDER") != "openai":
        return None, 0
    model = env.get("MIDSA_HELP_MODEL", "")
    calls = env.get("MIDSA_HELP_MONTHLY_CALLS", "")
    if not (re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{0,127}", model)
            and re.fullmatch(r"[1-9][0-9]{0,8}", calls)):
        return None, 0
    key = env.get("MIDSA_HELP_OPENAI_API_KEY", "")
    if not re.fullmatch(r"[!-~]{1,512}", key):
        return None, 0

    def check(*, question, passage):
        from .answers import PRIVATE, normalize
        from .knowledge_models import UNSAFE

        if not (0 < len(question) <= 300 and 0 < len(passage) <= 4000):
            return False
        if PRIVATE.search(normalize(question)) or PRIVATE.search(normalize(passage)):
            return False
        if any(not value.strip() or re.search(UNSAFE, value) for value in (question, passage)):
            return False
        # A socket timeout alone cannot bound DNS or a trickling response.
        # Keep secrets out of argv, diagnostics and the worker environment.
        try:
            result = subprocess.run(
                [sys.executable, "-I", "-S", "-B", str(Path(__file__).with_name("responses_worker.py"))],
                input=json.dumps([key, model, question, passage]).encode("ascii"),
                env={"SystemRoot": os.environ["SystemRoot"]} if os.name == "nt" else {},
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=5, check=True,
            )
            return result.stdout == b"1"
        except (OSError, subprocess.SubprocessError):
            return False

    return check, int(calls)
