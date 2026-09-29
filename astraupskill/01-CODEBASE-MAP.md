# Follow commands through validation, services and repositories

Start in src/lib/validation/orderSchemas.ts. parseCreateOrderInput constructs a normalized command with a bounded nonempty item list, unique product IDs, valid quantities and a complete address. The order service invokes this parser itself before consulting users, products or coupons. The HTTP route remains a convenience boundary; the service owns the invariant for every caller.

orderService.ts builds item snapshots from productsRepository, calculates line totals through multiplyCents and combines amounts through sumCents. couponService.ts validates stored coupon configuration before applying its existing eligibility rules. Order creation stores a snapshot of the accepted discount, so later coupon changes do not rewrite historical prices.

refundService.ts owns request, approval and execution. Execution rereads the current refundable balance, validates the stored approved amount, and rejects a second execution. fulfillmentService.ts validates the logistics transition and calls orderStatusFor to preserve financial history. OrderActionPanel displays actions compatible with these rules, including hiding new refund requests when no refundable balance remains.

The repositories all resolve getStore at call time. withStoreTransaction temporarily exposes a cloned graph to those actual repositories; success keeps that graph, while failure restores its predecessor. That wiring is why the service tests exercise real repository mutations instead of merely testing a separate rollback helper.

## Source excerpt

From [src/services/orderService.ts](../src/services/orderService.ts).

```ts
  createOrder(
    actor: SessionActor,
    input: {
      customerId: string;
      couponCode: string | null;
      shippingAddress: AddressSnapshot;
      items: Array<{ productId: string; quantity: number }>;
      notes: string;
    },
  ): Order {
    return withStoreTransaction(() => {
    assertCanCreateOrders(actor);
    input = parseCreateOrderInput(input);

    const customer = usersRepository.findById(input.customerId);

    if (!customer || customer.role !== "CUSTOMER") {
      throw new ValidationError("Orders can only be created for customer accounts.");
    }

    const { products, items, subtotalCents } = buildOrderItems(input.items);
    const couponSnapshot = input.couponCode
      ? couponService.evaluateCoupon(input.couponCode, products, subtotalCents)
      : null;
    const shippingCents = subtotalCents >= 20_000 ? 0 : 1_200;
    const order: Order = {
      id: crypto.randomUUID(),
      number: nextOrderNumber(),
      customerId: input.customerId,
      status: "CONFIRMED",
      fulfillmentStatus: "UNFULFILLED",
      couponId: couponSnapshot?.couponId ?? null,
      couponSnapshot: couponSnapshot
        ? {
            code: couponSnapshot.code,
            type: couponSnapshot.type,
            amount: couponSnapshot.amount,
            discountCents: couponSnapshot.discountCents,
          }
        : null,
      items,
      subtotalCents,
      discountCents: couponSnapshot?.discountCents ?? 0,
      shippingCents,
      totalCents: sumCents([assertCents(subtotalCents - (couponSnapshot?.discountCents ?? 0)), shippingCents]),
      refundedCents: 0,
      paymentCaptured: true,
      shippingAddress: structuredClone(input.shippingAddress),
      notes: input.notes,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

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

    const updatedOrder: Order = {
      ...order,
      status: orderStatusFor(order, "CANCELED"),
      fulfillmentStatus: "CANCELED",
      updatedAt: new Date().toISOString(),
    };

    // ⚠️ SENIOR NOTE: Cancellation rules often branch by payment state, inventory reservations, and shipment handoff. Keep them centralized here.
    ordersRepository.update(updatedOrder);

    auditService.record({
      entityType: "ORDER",
      entityId: updatedOrder.id,
      action: "canceled",
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
