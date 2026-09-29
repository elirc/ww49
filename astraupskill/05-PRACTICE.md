# Review a refund and shipment sequence

Exercise one: begin with seeded order_1001, record its total and fulfillment status, and request a refund for a positive amount below the total. Use the customer actor for the request and the permitted approval and execution roles for the later steps. Explain why request, approval and execution remain separate actions even though the store is in memory.

Exercise two: after executing that partial refund, advance the package from PACKED to SHIPPED and then DELIVERED. Predict both status fields before running the commands. Identify the single function that preserves the financial summary, and explain why updating only the legacy status would misrepresent the refund.

Exercise three: reset the store, refund the entire unshipped order and attempt to ship it. The service should reject the transition. Cancel it through the authorized cancellation path, then repeat cancellation. Compare timestamps and audit counts to confirm that the retry is stable while the refund summary remains intact.

Exercise four: create two approved refunds whose combined amounts exceed the remaining balance. Execute the first, then the second. The second must fail using the refreshed balance without changing either its own status or the order total. Approval is not a reservation of funds.

Exercise five: inject a failure at the final refund audit after both writes have occurred. Compare every store collection with the before snapshot. Finally describe what would change if the transaction callback awaited a network provider. Explain why a SQL rollback or a cloned JavaScript object cannot reverse an external payment that has already succeeded.

## Source excerpt

From [src/lib/demo/store.ts](../src/lib/demo/store.ts).

```ts
// A demo-only unit of work. All callbacks must finish synchronously in this process.
let transactionDepth = 0;
export function withStoreTransaction<T>(work: () => T): T {
  if (transactionDepth > 0) return work();
  const previous = getStore();
  globalStore.__MARKETPLACE_DEMO_STORE__ = structuredClone(previous);
  transactionDepth += 1;
  try {
    const result = work();
    if (result && typeof result === "object" && "then" in result) throw new Error("Demo transactions must be synchronous.");
    return structuredClone(result);
  } catch (error) {
    globalStore.__MARKETPLACE_DEMO_STORE__ = previous;
    throw error;
  } finally { transactionDepth -= 1; }
}
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
