"""Exceptions for the Core <-> AI Service contract boundary.

Deliberately not a subclass of ``domain.shared.errors.DomainError`` —
``contracts/`` is not the Domain, it is the translation/boundary layer
sitting outside it (blueprint §21, §26.12). A translation failure is a
boundary concern, not a business-rule violation.
"""

from __future__ import annotations


class ContractTranslationError(Exception):
    """Raised when a domain object cannot be deterministically translated
    into its external contract representation — e.g. a ``Finding`` whose
    ``framework``/``domain`` string is not one of the AI Service's closed
    vocabulary values, or whose status is ``INDETERMINATE`` (which must
    never cross this boundary).
    """


class InconclusiveFinding(ContractTranslationError):
    """The finding has no verdict to translate.

    ``UNKNOWN`` and ``INDETERMINATE`` alike. This is a **designed**
    outcome, not a defect: the external status vocabulary is two-valued,
    so the only way to emit such a finding would be to invent a verdict.
    A list projection may legitimately omit these, because omitting them
    is what the contract says happens — and `/findings` still shows them.
    """


class UnmappableVocabulary(ContractTranslationError):
    """The finding has a verdict, but a field falls outside the AI
    Service's closed vocabulary.

    Split out from ``InconclusiveFinding`` because the two failures mean
    opposite things and must be handled oppositely. An inconclusive
    finding is the Core correctly declining to decide. **This** is a real,
    determinate finding that the boundary cannot carry — a scanner result
    the AI Service will never learn about.

    Silently skipping one produces a page that claims to be complete and
    is not, which is indistinguishable from "no such risk exists". It is
    a catalog defect (a rule tagged outside the agreed vocabulary), so it
    must surface loudly enough to be fixed rather than absorbed.
    """
