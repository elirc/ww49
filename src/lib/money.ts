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
