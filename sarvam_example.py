import json
import os
import sys
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


def get_api_key():
    key = os.environ.get("SARVAM_API_KEY", "").strip()
    if key:
        return key

    env_file = Path(__file__).resolve().parent / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            name, separator, value = line.partition("=")
            if separator and name.strip() == "SARVAM_API_KEY":
                return value.strip()
    return ""


def main():
    key = get_api_key()
    if not key:
        print("Set SARVAM_API_KEY in .env or your environment.", file=sys.stderr)
        return 1

    payload = {
        "model": "sarvam-105b-conversations",
        "messages": [{"role": "user", "content": "Hello! Introduce yourself briefly."}],
    }
    request = Request(
        "https://api.sarvam.ai/v1/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={"api-subscription-key": key, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=30) as response:
            print(response.read().decode("utf-8"))
    except HTTPError as exc:
        print(f"Sarvam API request failed: HTTP {exc.code} {exc.reason}", file=sys.stderr)
        return 1
    except URLError as exc:
        print(f"Could not reach Sarvam API: {exc.reason}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
