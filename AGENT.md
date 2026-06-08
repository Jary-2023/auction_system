# AGENT Working Rules

## Goal Mode Execution

- Work in goal-oriented batches, not ad hoc edits.
- Before each task, write:
  - implementation plan
  - risk analysis for existing business chains
  - justification for whether the task is necessary under current hardware constraints

## Chain Safety

- Do not break the existing capital chain:
  - bid deposit freeze
  - payment
  - settlement
  - refund / release
  - order state transitions
- If a temporary structural break is unavoidable, restore compatibility before the task is considered complete.
- Prefer additive interfaces, helpers, and background ops endpoints over rewriting core semantics.

## Failure Stop-Loss

- If the same task fails to land correctly after 2-3 attempts, stop forcing it.
- Roll back only the code introduced for that task to the last safe task-start commit.
- Record the reason for abandonment and move to the next safe item.

## Git Discipline

- Every task that changes existing code must start from a known safe Git point.
- After a task is implemented and verified, commit once.
- If tests, link validation, and required verification all pass, make the final task commit.
- Do not mix unrelated workspace changes into the same commit.

## Verification

- For backend tasks:
  - run focused automated tests first
  - expand to broader regression checks if the task touches shared paths
- For frontend tasks:
  - at minimum ensure build passes
  - add runtime/event-loop validation when realtime behavior changes
- For performance-sensitive tasks:
  - validate latency impact with lightweight local checks suitable for limited hardware
  - do not introduce heavyweight infra unless clearly necessary

## Production-Adjacency Principle

- The target is production-adjacent engineering quality, not production-scale infrastructure at all costs.
- Prefer solutions that fit constrained local hardware:
  - keep current lightweight Redis / PG based infrastructure where sufficient
  - avoid introducing heavy MQ / cluster dependencies unless the design gap cannot be closed otherwise

## Current Preferred Order

1. Centralize critical consistency rules
2. Close realtime recovery loops
3. Add independent ops and replay interfaces
4. Strengthen tests and observability
5. Revisit heavier infra only if the lighter design proves insufficient
