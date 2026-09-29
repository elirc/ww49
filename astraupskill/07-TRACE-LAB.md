# Trace an order creation that fails at audit

Start with a valid operations actor, a customer, a keyboard and mouse, and the LAUNCH15 coupon. The service parses the command and verifies the customer account. Product records supply prices; the request supplies only product IDs and quantities. The calculated line amounts and subtotal pass safe-integer checks before coupon evaluation.

The coupon service verifies active status, usage limit, minimum subtotal and product eligibility using the existing policy. The completed validation additionally rejects malformed stored amounts and counters. The discount snapshot is copied into the new order and used to calculate its total. The shipping address is cloned so later caller edits cannot rewrite history.

Inside the working graph, the repository inserts the order and increments the coupon's usage. Now force the final audit operation to fail. withStoreTransaction catches the error, restores the original global graph and rethrows. The caller sees failure, but no new order, coupon increment or success audit remains.

Repeat without the injected failure. The working graph remains committed and the result is cloned before being returned. Modify the returned address and inspect the repository again: the stored address must remain unchanged. This trace demonstrates both atomicity and ownership of mutable data at the actual service boundary.

Inspect the test implementation for its late-failure condition. The important evidence is that the order and coupon changes happened before the throw, followed by equality of the entire restored graph. That is the scenario the original sequential writes could not satisfy.

## Source excerpt

From [src/services/orderService.ts](../src/services/orderService.ts).

```ts
    ordersRepository.create(order);

    if (order.couponId) {
      couponsRepository.incrementUsage(order.couponId);
    }

    auditService.record({
      entityType: "ORDER",
      entityId: order.id,
      action: "created",
      actorUserId: actor.id,
      summary: `${actor.name} created order ${order.number} for ${customer.name}.`,
    });

    return order;
    });
  },

  cancelOrder(actor: SessionActor, orderId: string): Order {
    return withStoreTransaction(() => {
    assertCanCancelOrders(actor);
    const order = ordersRepository.findById(orderId);

    if (!order) {
      throw new NotFoundError("Order not found.");
    }

    if (order.fulfillmentStatus === "CANCELED") return order;

    if (order.fulfillmentStatus === "SHIPPED" || order.fulfillmentStatus === "DELIVERED") {
      throw new ConflictError("Shipped orders cannot be canceled.");
    }
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
