#!/usr/bin/env python3
"""Generate the RS256 development key pair and write it into `.env`.

ComplianceIQ has exactly one token issuer: the Core Service signs RS256
JWTs with a private key, and every other component only ever *verifies*
them with the public half. That means two values derived from one key:

  JWT_PRIVATE_KEY       PKCS#8 PEM   -> Core   (signs)
  CIQ_JWT_PUBLIC_KEY    RSA JWK JSON -> AI     (verifies)

They must come from the same key pair or the AI Service will reject
every token the Core issues. Generating both here, together, is what
keeps them in step.

There is deliberately no generate-at-boot fallback in either service: a
key created at startup would invalidate every outstanding token on each
restart, and two replicas behind a load balancer would reject each
other's tokens.

Usage:
    python scripts/generate-dev-keys.py            # writes/updates ./.env
    python scripts/generate-dev-keys.py --print    # print, write nothing

DEVELOPMENT ONLY. In production the private key belongs in a secret
manager and should be mounted, never passed as a plain environment
variable, and never committed.
"""

from __future__ import annotations

import argparse
import base64
import json
import re
import sys
from pathlib import Path

try:
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
except ImportError:  # pragma: no cover - guidance, not logic
    sys.exit(
        "This script needs `cryptography`:\n"
        "    pip install cryptography\n"
        "(it is already a dependency of backend/core-service)"
    )

REPO_ROOT = Path(__file__).resolve().parents[1]
ENV_PATH = REPO_ROOT / ".env"
KEY_ID = "core-1"


def _b64url_uint(value: int) -> str:
    """Encode an integer as base64url, per RFC 7518 §2."""
    raw = value.to_bytes((value.bit_length() + 7) // 8, "big")
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def generate() -> tuple[str, str]:
    """Return (private PEM, public JWK JSON) for one fresh RSA key pair."""
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)

    pem = private_key.private_bytes(
        encoding=serialization.Encoding.PEM,
        format=serialization.PrivateFormat.PKCS8,
        encryption_algorithm=serialization.NoEncryption(),
    ).decode("ascii")

    numbers = private_key.public_key().public_numbers()
    jwk = {
        "kty": "RSA",
        "use": "sig",
        "alg": "RS256",
        "kid": KEY_ID,
        "n": _b64url_uint(numbers.n),
        "e": _b64url_uint(numbers.e),
    }
    return pem, json.dumps(jwk, separators=(",", ":"))


def _as_env_value(raw: str) -> str:
    """Quote a value for a `.env` file, keeping real newlines.

    A PEM is multi-line. Escaping the newlines as a literal `\\n` looks
    tidier but is wrong everywhere it matters: neither `set -a; . ./.env`
    in a shell nor Docker Compose unescapes them, so the consumer gets a
    backslash-n and the key fails to parse. A double-quoted value that
    spans lines is understood by the shell, by Docker Compose, and by
    pydantic-settings alike, so the newlines stay real.
    """
    return '"' + raw.strip().replace('"', '\\"') + '"'


def _upsert(text: str, key: str, value: str) -> str:
    """Replace `KEY=...` in place, or append it if absent.

    The pattern has to span lines because a PEM value legitimately
    contains them: matching only to the end of the first line would leave
    the rest of the old key stranded in the file as garbage.
    """
    line = f"{key}={value}"
    # `"[^"]*"` already spans newlines (a newline is not a quote), so the
    # quoted branch covers a multi-line PEM. DOTALL must NOT be used: it
    # would let the unquoted branch's `.` match newlines too, and the
    # first empty `KEY=` in the template would swallow the rest of the
    # file.
    pattern = re.compile(
        rf'^{re.escape(key)}=(?:"[^"]*"|[^\n]*)$',
        re.MULTILINE,
    )
    if pattern.search(text):
        return pattern.sub(lambda _: line, text, count=1)
    return (text.rstrip("\n") + "\n" if text.strip() else "") + line + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--print",
        dest="print_only",
        action="store_true",
        help="print the values instead of writing .env",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="overwrite keys already present in .env",
    )
    args = parser.parse_args()

    pem, jwk = generate()

    if args.print_only:
        print(f"JWT_PRIVATE_KEY={_as_env_value(pem)}")
        print(f"CIQ_JWT_PUBLIC_KEY={_as_env_value(jwk)}")
        return 0

    existing = ENV_PATH.read_text(encoding="utf-8") if ENV_PATH.exists() else ""

    already = "JWT_PRIVATE_KEY=" in existing and not re.search(
        r"^JWT_PRIVATE_KEY=\s*$", existing, re.MULTILINE
    )
    if already and not args.force:
        print(
            f"{ENV_PATH} already carries a signing key; leaving it alone.\n"
            "Re-run with --force to replace it (this invalidates every "
            "token issued by the old key)."
        )
        return 0

    if not existing:
        template = REPO_ROOT / ".env.example"
        existing = template.read_text(encoding="utf-8") if template.exists() else ""

    updated = _upsert(existing, "JWT_PRIVATE_KEY", _as_env_value(pem))
    updated = _upsert(updated, "CIQ_JWT_PUBLIC_KEY", _as_env_value(jwk))
    ENV_PATH.write_text(updated, encoding="utf-8")

    print(f"Wrote a fresh RS256 key pair to {ENV_PATH}")
    print("  JWT_PRIVATE_KEY     -> Core Service (signs tokens)")
    print("  CIQ_JWT_PUBLIC_KEY  -> AI Service   (verifies them)")
    print("\n.env is gitignored. Never commit it.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
