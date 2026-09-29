# Expected histories and failure outcomes

After a partial refund, status remains PARTIALLY_REFUNDED as fulfillmentStatus advances from PACKED through SHIPPED to DELIVERED. The financial total is unchanged by warehouse actions. orderStatusFor validates total and refunded cents before choosing the financial summary, so a corrupt history with refundedCents greater than totalCents cannot be silently displayed as a normal shipment.

A fully refunded unshipped order cannot advance toward shipment. Cancellation remains permitted through the order cancellation service and changes fulfillmentStatus to CANCELED while retaining REFUNDED. A repeat cancellation returns the saved order without replacing its timestamp or adding another audit. Already shipped orders cannot be canceled, but delivery may still be recorded after a full refund because that shipment already exists.

For two approved refunds, the first execution reduces the current balance. The second must compare its stored amount with that new balance. A failed second execution remains approved; it does not become executed, reduce money again or append a success audit. A previously executed refund also rejects repetition through its terminal-state check.

The rollback exercise succeeds only if the injected failure occurs after the intended writes. Checking a flag that observed those mutations prevents an accidentally early failure from giving false confidence. The final complete-state equality assertion catches coupon, financial or audit leftovers that a narrow status assertion would miss.

Review the helper's synchronous restriction before reusing it. Production payment processing needs durable commands, provider idempotency and reconciliation. This delivery introduces none of those external guarantees and calls no payment provider.

## Source excerpt

From [src/services/fulfillmentService.ts](../src/services/fulfillmentService.ts).

```ts
const allowedTransitions: Record<FulfillmentStatus, FulfillmentStatus[]> = {
  UNFULFILLED: ["PICKING", "CANCELED"],
  PICKING: ["PACKED", "CANCELED"],
  PACKED: ["SHIPPED"],
  SHIPPED: ["DELIVERED"],
  DELIVERED: [],
  CANCELED: [],
};

export function assertValidFulfillmentTransition(
  currentStatus: FulfillmentStatus,
  nextStatus: FulfillmentStatus,
): void {
  if (!Object.hasOwn(allowedTransitions, currentStatus) || !Object.hasOwn(allowedTransitions, nextStatus) || !allowedTransitions[currentStatus].includes(nextStatus)) {
    throw new ConflictError(`Cannot move fulfillment from ${currentStatus} to ${nextStatus}.`);
  }
}

export const fulfillmentService = {
  transition(actor: SessionActor, orderId: string, nextStatus: FulfillmentStatus): Order {
    return withStoreTransaction(() => {
    assertCanUpdateFulfillment(actor);
    nextStatus = parseFulfillmentInput({ nextStatus }).nextStatus;
    const order = ordersRepository.findById(orderId);

    if (!order) {
      throw new NotFoundError("Order not found.");
    }

    assertCanReadOrder(actor, order);
    assertValidFulfillmentTransition(order.fulfillmentStatus, nextStatus);
    if (order.refundedCents === order.totalCents && order.refundedCents > 0 &&
        nextStatus !== "CANCELED" && !(order.fulfillmentStatus === "SHIPPED" && nextStatus === "DELIVERED"))
      throw new ConflictError("Fully refunded unshipped orders cannot advance fulfillment.");

    const updatedOrder: Order = {
      ...order,
      fulfillmentStatus: nextStatus,
      status: orderStatusFor(order, nextStatus),
      updatedAt: new Date().toISOString(),
    };

    // ⚠️ SENIOR NOTE: State-machine rules belong in one file so new statuses do not accidentally bypass validation in a later route.
    ordersRepository.update(updatedOrder);

    auditService.record({
      entityType: "ORDER",
      entityId: updatedOrder.id,
      action: "fulfillment_transition",
      actorUserId: actor.id,
      summary: `${actor.name} moved ${updatedOrder.number} to ${nextStatus}.`,
    });

    return updatedOrder;
    });
  },
};
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
