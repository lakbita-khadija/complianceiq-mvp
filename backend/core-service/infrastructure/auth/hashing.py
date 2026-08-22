"""Two hashers, and the reason there are two.

| | Password | API key secret |
|---|---|---|
| Entropy behind it | whatever a human chose | 256 bits of CSPRNG |
| Feasible to brute-force | **yes**, offline, at speed | no |
| Correct hash | memory-hard KDF (Argon2id) | fast digest (SHA-256) |
| Runs per request | no — once, at login | **yes**, on every call |

Using one for the other is wrong in both directions. SHA-256 on a
password gives an attacker with the database billions of guesses per
second against a secret humans reuse. Argon2 on an API key spends ~50ms
of CPU and ~64MB of RAM per request to protect a secret nobody can
guess anyway, which is a denial-of-service surface bought with no
security.

So they are separate classes implementing separate ports, and neither
can be substituted for the other by a type error.
"""

from __future__ import annotations

import hashlib
import hmac

from argon2 import PasswordHasher as _Argon2
from argon2 import Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from application.ports.auth import ApiKeyHasher, PasswordHasher

#: OWASP Password Storage Cheat Sheet's Argon2id baseline (19 MiB, 2
#: iterations, 1 degree of parallelism) rounded up on memory. These are
#: a floor, not a ceiling: raising them later is safe because
#: `needs_rehash` upgrades each user transparently on their next login.
_MEMORY_KIB = 65536  # 64 MiB
_TIME_COST = 3
_PARALLELISM = 4
_HASH_LENGTH = 32
_SALT_LENGTH = 16


class Argon2PasswordHasher(PasswordHasher):
    """Argon2**id** — the hybrid variant.

    Not Argon2i (weaker against time-memory trade-offs) and not Argon2d
    (data-dependent memory access, so side-channel exposed). Argon2id is
    the variant RFC 9106 recommends when you do not have a specific
    reason to choose otherwise, and this codebase does not.

    Salting is not configured here because argon2-cffi generates a
    random salt per hash and embeds it in the encoded output. A
    "pepper" is deliberately absent: it would have to live in
    configuration, which means it is either in an environment variable
    next to the database URL — where a database leak likely takes it
    too — or in a secret manager, at which point the operational cost
    exceeds the marginal benefit for this system's threat model.
    """

    def __init__(
        self,
        *,
        memory_cost: int = _MEMORY_KIB,
        time_cost: int = _TIME_COST,
        parallelism: int = _PARALLELISM,
    ) -> None:
        self._hasher = _Argon2(
            time_cost=time_cost,
            memory_cost=memory_cost,
            parallelism=parallelism,
            hash_len=_HASH_LENGTH,
            salt_len=_SALT_LENGTH,
            type=Type.ID,
        )

    def hash(self, password: str) -> str:
        return self._hasher.hash(password)

    def verify(self, *, password: str, encoded_hash: str) -> bool:
        """False on mismatch, never an exception.

        Every argon2 failure mode collapses to False on purpose. A
        malformed stored hash is a data problem, but surfacing it as a
        500 while a wrong password returns 401 tells an attacker which
        accounts have corrupt rows — and, worse, an exception escaping
        here would skip the audit record the caller writes on failure.
        """

        try:
            return self._hasher.verify(encoded_hash, password)
        except (VerifyMismatchError, VerificationError, InvalidHashError):
            return False

    def needs_rehash(self, encoded_hash: str) -> bool:
        try:
            return self._hasher.check_needs_rehash(encoded_hash)
        except (InvalidHashError, ValueError):
            # Unparseable: it certainly does not meet current policy, so
            # rehashing on next successful login is the right answer.
            return True


class Sha256ApiKeyHasher(ApiKeyHasher):
    """SHA-256, unsalted, and both of those are deliberate.

    **Unsalted** because lookup is by hash equality against a single
    candidate row: a per-key salt would mean the stored value could not
    be recomputed from the presented secret without first fetching the
    salt, which is fine — but it buys nothing here. Salt defeats
    precomputation across *many* low-entropy secrets; a rainbow table
    covering 256-bit random strings cannot exist.

    **Fast** because this runs on every authenticated machine request.
    See the module docstring.

    The comparison uses `hmac.compare_digest`, not `==`. String equality
    short-circuits on the first differing byte, which leaks how much of
    a guess was correct — the classic remote timing attack, and the one
    place in this file where the naive version is genuinely exploitable.
    """

    def hash(self, secret: str) -> str:
        return hashlib.sha256(secret.encode("utf-8")).hexdigest()

    def verify(self, *, secret: str, stored_hash: str) -> bool:
        return hmac.compare_digest(self.hash(secret), stored_hash)


__all__ = ["Argon2PasswordHasher", "Sha256ApiKeyHasher"]
