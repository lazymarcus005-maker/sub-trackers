# SubTrackers — Decisions Log

| ID | Date | Decision | Rationale |
|---|---|---|---|
| DEC-001 | 2026-11-28 | Create dedicated implementation branch `feat/subtrackers-mvp` from `main` (`4ebf74c`) | Master Prompt Section 12 prohibits committing unverified changes directly to `main`. |
| DEC-002 | 2026-11-28 | Author missing companion specs (`docs/architecture.md`, `docs/implement-plan.md`, `docs/design.html`) from `docs/spec.md` | Master Prompt Section 2 requires recording gaps, resolving non-blocking technical details with ADRs, and preserving business requirements verbatim. |
| DEC-003 | 2026-11-28 | Use real local PostgreSQL via Docker Compose for backend dev and integration tests | Docker Compose v5.4.0 is running on this host; avoids placeholder or mocked persistence. |
| DEC-004 | 2026-11-28 | Enforce P0-only MVP release boundary (`FR-01`..`FR-16`); keep P1/P2 (`FR-17`..`FR-23`) out of active UI | Matches `docs/spec.md` Section 7 and prevents unauthorized scope expansion (Gate G1). |
