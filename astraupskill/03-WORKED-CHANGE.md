# Make refund execution one unit of work

Consider an approved refund whose remaining order balance is still sufficient. The old service updated the order, updated the refund and finally appended an audit. If that final step threw, the earlier mutations remained visible. A caller could see an error while the demo ledger had already changed, and a retry could encounter a confusing terminal refund.

The completed executeRefund runs inside withStoreTransaction. Permission and status checks happen against the current graph. It validates the stored approved amount as positive safe integer cents and verifies paymentCaptured before comparing the amount with the freshly calculated balance. Approval does not reserve money: another approved refund may consume the balance first, so execution must check again.

Only after all preflight checks does the service construct the updated order and EXECUTED refund. Repository writes and the audit use the same cloned working graph. If any operation throws, the transaction helper restores the predecessor. If all operations succeed, the returned refund is cloned so a caller cannot mutate committed state by holding its result.

The test deliberately fails the final audit after both repository writes have occurred. It checks the full store snapshot, not just the refund status. That proves the actual orchestrated demo workflow restores financial totals, refund history and audits together.

## Source excerpt

From [src/services/refundService.ts](../src/services/refundService.ts).

```ts
  executeRefund(actor: SessionActor, refundId: string): Refund {
    return withStoreTransaction(() => {
    assertCanExecuteRefund(actor);
    const refund = refundsRepository.findById(refundId);

    if (!refund) {
      throw new NotFoundError("Refund not found.");
    }

    if (refund.status !== "APPROVED") {
      throw new ConflictError("Only approved refunds can be executed.");
    }

    const order = requireOrder(refund.orderId);

    assertCents(refund.amountCents, "Refund", true);
    if (!order.paymentCaptured) throw new ConflictError("Refunds require a captured payment.");
    if (refund.amountCents > refundableBalance(order)) {
      throw new ConflictError("Refund can no longer be executed because the remaining balance changed.");
    }

    const updatedOrder: Order = {
      ...order,
      refundedCents: sumCents([order.refundedCents, refund.amountCents]),
      status:
        order.refundedCents + refund.amountCents >= order.totalCents ? "REFUNDED" : "PARTIALLY_REFUNDED",
      updatedAt: new Date().toISOString(),
    };
    const updatedRefund: Refund = {
      ...refund,
      status: "EXECUTED",
      executedByUserId: actor.id,
      updatedAt: new Date().toISOString(),
    };

    // ⚠️ SENIOR NOTE: A real system would execute payment-provider calls and local writes inside an idempotent transaction or outbox workflow.
    ordersRepository.update(updatedOrder);
    refundsRepository.update(updatedRefund);

    auditService.record({
      entityType: "REFUND",
      entityId: refund.id,
      action: "executed",
      actorUserId: actor.id,
      summary: `${actor.name} executed refund ${refund.id} for ${order.number}.`,
    });

    return updatedRefund;
    });
  },
};
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
