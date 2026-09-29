# Money, history and two independent state dimensions

Amounts are integer cents. A number being finite is insufficient: a fractional cent is malformed, and a value beyond JavaScript's safe-integer range can lose precision before it reaches a ledger. assertCents validates the operands, multiplyCents validates quantity and the resulting product, and sumCents validates every intermediate total. A large positive input can therefore fail even when each individual field initially looks plausible.

Percentage coupons use exact integer multiplication through BigInt and integer division. The established coupon behavior floors the calculated discount. Coupon configuration is checked for known type, positive amount, valid percentage bound and safe counters before the discount is calculated. This prevents a corrupt stored coupon from creating a negative or imprecise order total.

Financial and logistics facts answer different questions. Refunded money does not become unrefunded when a warehouse ships a package. The legacy status field prioritizes REFUNDED or PARTIALLY_REFUNDED whenever refundedCents is positive, while fulfillmentStatus preserves PICKING, PACKED, SHIPPED, DELIVERED or CANCELED. Both are displayed in the order list.

This model deliberately retains the existing status fields instead of inventing a new database. A production design could introduce a separate payment-status enum, but it must migrate historical readers and reporting together. The current change establishes consistent behavior within the existing demo contract.

## Source excerpt

From [src/lib/money.ts](../src/lib/money.ts).

```ts
import { ValidationError } from "@/lib/errors";
/**
 * What this file does:
 * Centralizes money calculations so order and refund logic never duplicate arithmetic.
 * What calls it:
 * Order, coupon, refund services, plus UI presenters that format currency.
 * What it calls:
 * Nothing external.
 * One thing a junior engineer would likely get wrong:
 * Using floating point math for currency and creating rounding bugs that only show up after refunds or discounts.
 */

// ⚠️ SENIOR NOTE: Keeping money in integer cents is the simplest guardrail against refund drift.

export function assertCents(value: number, label = "Amount", positive = false): number {
  if (!Number.isSafeInteger(value) || value < (positive ? 1 : 0)) throw new ValidationError(`${label} must be ${positive ? "positive" : "nonnegative"} safe integer cents.`);
  return value;
}
export function sumCents(values: number[]): number {
  return values.reduce((total, value) => assertCents(total + assertCents(value)), 0);
}
export function multiplyCents(price: number, quantity: number): number {
  assertCents(price, "Price");
  if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new ValidationError("Quantity must be a positive safe integer.");
  return assertCents(price * quantity, "Line total");
}

export function clampMoney(value: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || max < min)
    throw new ValidationError("Money clamp requires safe integer values and ordered bounds.");
  return Math.min(Math.max(value, min), max);
}

export function formatMoney(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}
```

## Course navigation

[README](README.md) / [01-CODEBASE-MAP](01-CODEBASE-MAP.md) / [02-CONCEPTS](02-CONCEPTS.md) / [03-WORKED-CHANGE](03-WORKED-CHANGE.md) / [04-TESTING-AND-DEBUGGING](04-TESTING-AND-DEBUGGING.md) / [05-PRACTICE](05-PRACTICE.md) / [06-SOLUTIONS-AND-REVIEW](06-SOLUTIONS-AND-REVIEW.md) / [07-TRACE-LAB](07-TRACE-LAB.md) / [VERIFICATION](VERIFICATION.md)
