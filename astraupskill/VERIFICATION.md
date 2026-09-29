# Accepted checks and explicit demo limits

The accepted records below identify commands, terminal exit codes and logs. The test total comes from Node's test-runner summary, including both the original tests and the new commerce workflow suite. A launched or still-running command is not counted as passing. Type checks and the production build verify the final source, including the action panel changes that follow the service rules.

The regressions exercise real services and real in-memory repositories. Fault injection demonstrates rollback after order and coupon writes, refund and financial writes, fulfillment transitions and cancellation. Additional cases cover safe money arithmetic, duplicate lines, direct runtime validation, role and ownership checks, stable cancellation retries and preservation of refund history during logistics changes.

The new unit of work is synchronous and process-local. Its state disappears on restart and is not shared between independent server workers. The helper rejects a returned promise; it is not an asynchronous transaction abstraction. All existing paymentCaptured values and refund execution remain a simulation. No provider was called, no money moved and no original database was reset.

The UI now hides invalid cancellation, fulfillment and refund actions according to the current order data. Server validation remains authoritative when a page is stale or a caller bypasses the browser. The verification does not claim a browser end-to-end run or visual comparison.

Exact original snapshots accompany changed baseline files. Keep those snapshots and the evidence with the course so a reviewer can compare the before behavior, the implementation and the actual accepted checks. Replace the evidence after any later code changes rather than treating these results as permanent certification.

## Source excerpt

From [src/lib/order-status.ts](../src/lib/order-status.ts).

```ts
import type { FulfillmentStatus, Order } from "@/domain/models";
import { assertCents } from "@/lib/money";
import { ValidationError } from "@/lib/errors";

// The legacy status field prioritizes financial refunds; fulfillmentStatus carries logistics.
export function orderStatusFor(order: Order, fulfillment: FulfillmentStatus): Order["status"] {
  assertCents(order.totalCents); assertCents(order.refundedCents);
  if (order.refundedCents > order.totalCents) throw new ValidationError("Refund history exceeds the paid order total.");
  if (order.refundedCents > 0) return order.refundedCents === order.totalCents ? "REFUNDED" : "PARTIALLY_REFUNDED";
  const status: Record<FulfillmentStatus, Order["status"]> = { UNFULFILLED: "CONFIRMED", PICKING: "READY_TO_PICK", PACKED: "PACKED", SHIPPED: "SHIPPED", DELIVERED: "DELIVERED", CANCELED: "CANCELED" };
  return status[fulfillment];
}
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)

Lint reports one pre-existing `no-unused-vars` warning for the discarded password binding in `src/repositories/usersRepository.ts`, with zero errors. That source file matches its original baseline; the returned safe-user object still omits the password.

## Recorded command evidence

The full suite passed **22 tests**. Counts refer to tests, not commands.

| Check | Exact command arguments | Exit | Evidence |
|---|---|---:|---|
| `resume14-tests-01` | `["npm.cmd", "test"]` | 0 | [record](evidence/resume14-tests-01.json), [log](evidence/resume14-tests-01.log) |
| `resume14-types-02` | `["npm.cmd", "run", "typecheck"]` | 0 | [record](evidence/resume14-types-02.json), [log](evidence/resume14-types-02.log) |
| `resume14-lint-01` | `["npm.cmd", "run", "lint"]` | 0 | [record](evidence/resume14-lint-01.json), [log](evidence/resume14-lint-01.log) |
| `resume14-build-01` | `["npm.cmd", "run", "build", "--", "--webpack"]` | 0 | [record](evidence/resume14-build-01.json), [log](evidence/resume14-build-01.log) |
| `resume14-lock-01` | `["npm.cmd", "install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund", "--prefer-offline"]` | 0 | [record](evidence/resume14-lock-01.json), [log](evidence/resume14-lock-01.log) |
