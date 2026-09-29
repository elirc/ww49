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
