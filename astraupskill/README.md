# Atomic commerce demo workflows

This marketplace demo creates orders from server-owned product prices, applies coupons, separates refund approval from execution, and tracks warehouse progress. The completed change strengthens the points where those workflows modify several related records. Creating an order now commits the order, coupon usage and audit together. Executing a refund commits the financial balance, refund lifecycle and audit together. Failure restores the complete previous in-memory graph.

The original fulfillment mapper replaced the order status with SHIPPED or DELIVERED even after a refund. The completed mapper gives financial refund history priority in the legacy status field while fulfillmentStatus continues to describe logistics. A partially refunded order may move through shipping without losing PARTIALLY_REFUNDED. A fully refunded unshipped order cannot advance toward shipment; an already shipped package can still be recorded as delivered. Cancellation preserves the financial summary too.

Direct service inputs now pass through runtime parsers, so an internal caller cannot bypass quantity, line-list, refund amount or reason rules simply by avoiding the route. Integer money helpers reject unsafe values and arithmetic overflow. Duplicate products are rejected explicitly instead of depending on the product repository's returned row count. Inputs and returned records are cloned at the transaction boundary.

This is a synchronous, process-local teaching store. It is not a SQL transaction, a durable payment ledger, a real payment capture, or a multi-worker coordination mechanism. Existing simulated paymentCaptured data remains simulated. Read the source excerpts, follow the rollback trace, and compare the accepted test evidence with those limits before adapting this design to a real commerce backend.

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
