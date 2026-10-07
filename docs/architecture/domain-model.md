# Domain Model

## Mermaid Diagram
```mermaid
erDiagram
  USER ||--o{ SESSION : owns
  USER ||--o{ ORDER : places
  USER ||--o{ REFUND : requests
  COUPON ||--o{ ORDER : applied_to
  ORDER ||--|{ ORDER_ITEM : contains
  ORDER ||--o{ REFUND : has
  USER ||--o{ AUDIT_LOG : acts_in
  ORDER ||--o{ AUDIT_LOG : emits
  REFUND ||--o{ AUDIT_LOG : emits
  COUPON ||--o{ AUDIT_LOG : emits
```

## Entities
### User
- Schema/model file: `src/domain/models.ts` - `User`, `SafeUser`, `Role`
- Primary service file: `src/services/authService.ts` - `login()` and `getActorFromToken()`
- Notes: users carry role information used by `src/lib/auth/permissions.ts`.

### Session
- Schema/model file: `src/domain/models.ts` - `Session`
- Primary service file: `src/services/authService.ts` - `login()`, `logout()`, `getActorFromToken()`
- Notes: the session cookie stores only the token; actor lookup happens through `src/lib/auth/session.ts`.

### Product
- Schema/model file: `src/domain/models.ts` - `Product`
- Primary service file: `src/services/orderService.ts` - `createOrder()` via `buildOrderItems()`
- Notes: product prices are authoritative server data for order math.

### Coupon
- Schema/model file: `src/domain/models.ts` - `Coupon`, `CouponSnapshot`, `CouponType`
- Primary service file: `src/services/couponService.ts` - `createCoupon()` and `evaluateCoupon()`
- Notes: orders snapshot coupon details so later coupon edits do not mutate historical totals.

### Order
- Schema/model file: `src/domain/models.ts` - `Order`, `OrderItem`, `AddressSnapshot`, `OrderStatus`, `FulfillmentStatus`
- Primary service file: `src/services/orderService.ts` - `listOrders()`, `getOrder()`, `createOrder()`, `cancelOrder()`
- Notes: the order is the central aggregate. Fulfillment and refund workflows both pivot on it.

### Refund
- Schema/model file: `src/domain/models.ts` - `Refund`, `RefundStatus`
- Primary service file: `src/services/refundService.ts` - `requestRefund()`, `approveRefund()`, `executeRefund()`
- Notes: refund approval and execution are intentionally separate states.

### AuditLog
- Schema/model file: `src/domain/models.ts` - `AuditLog`
- Primary service file: `src/services/auditService.ts` - `record()`
- Notes: order, refund, coupon, and session actions all record audit entries.

## Relationship Notes
- `Order.customerId` points to a `User` with role `CUSTOMER`. `src/services/orderService.ts` validates that invariant in `createOrder()`.
- `Order.couponId` is optional, but `Order.couponSnapshot` is immutable once the order is created.
- `Refund.orderId` points to exactly one order, and `src/services/refundService.ts` recalculates refundable balance from the order before approving or executing.
  **Correction:** the balance is recalculated when a refund is *requested* (`src/services/refundService.ts:69-71`) and when it is *executed* (`:152-154`), but not when it is *approved*. `approveRefund()` only checks the role, that the refund exists, that its status is `REQUESTED`, and `assertCanViewRefund()` (`:98-112`). Two pending refunds that together exceed the order total can both be approved; the second one then fails at execution with `409` (finding F6 in [README.md](README.md#verified-findings)).
- `Session.userId` maps a cookie token back to a real actor in `src/services/authService.ts`.

## Domain Invariants
- Order totals are server-authoritative.
  Enforced in `src/services/orderService.ts` by `buildOrderItems()` and coupon evaluation.
- Coupon usage is bounded.
  Enforced in `src/services/couponService.ts` by `evaluateCoupon()` and persisted in `src/repositories/couponsRepository.ts`.
  **Clarification:** the bound is checked when the coupon is evaluated (`src/services/couponService.ts:77-79`), and the counter is incremented later without a second check (`src/repositories/couponsRepository.ts:30-37`). That is safe only because the whole call is synchronous (F10). Canceling an order never gives the redemption back (F7).
- Fulfillment transitions are finite.
  Enforced in `src/services/fulfillmentService.ts` by `assertValidFulfillmentTransition()`.
  **Correction:** only the fulfillment route goes through that guard. `orderService.cancelOrder()` writes `fulfillmentStatus: "CANCELED"` directly (`src/services/orderService.ts:182-187`), so a `PACKED` order can be canceled even though `allowedTransitions.PACKED` is `["SHIPPED"]` (`src/services/fulfillmentService.ts:24`) (F3).
- Refunds cannot exceed remaining refundable balance.
  Enforced in `src/services/refundService.ts` by `refundableBalance()` and the guards in `requestRefund()` and `executeRefund()`.

## What A Junior Engineer Often Misses Here
- Historical orders should not point only to live product and coupon records. `src/domain/models.ts` intentionally includes `OrderItem` and `CouponSnapshot` so order history remains stable.
- Refund logic is not just "make a refund row." The order aggregate also changes, which is why `src/services/refundService.ts` updates both the refund and the parent order.

## Audit Events Actually Written
**Clarification:** "session actions" means login only. Logout deletes the session without an audit entry (`src/services/authService.ts:49-55`). The full list of `auditService.record()` calls:

| Entity | Action string | Written by |
| --- | --- | --- |
| SESSION | `login` | `src/services/authService.ts:35-41` |
| COUPON | `created` | `src/services/couponService.ts:53-59` |
| ORDER | `created` | `src/services/orderService.ts:155-161` |
| ORDER | `canceled` | `src/services/orderService.ts:192-198` |
| ORDER | `fulfillment_transition` | `src/services/fulfillmentService.ts:66-72` |
| REFUND | `requested` | `src/services/refundService.ts:86-92` |
| REFUND | `approved` | `src/services/refundService.ts:123-129` |
| REFUND | `executed` | `src/services/refundService.ts:174-180` |
| ORDER, REFUND | `seeded` | `src/lib/demo/store.ts:230-249` |

New entries are added with `unshift()` so the newest is first (`src/repositories/auditLogRepository.ts:16-20`). Nothing reads the log: `auditLogRepository.list()` has no caller (by reading). Failed attempts (403, 409) are not audited, because the services throw before reaching `record()`.

## Seed Data
Created fresh by `createDemoStore()` the first time `getStore()` runs, and again on every `resetStore()` (`src/lib/demo/store.ts:66-280`).

| Kind | Records |
| --- | --- |
| Users | `user_admin` (ADMIN), `user_ops` (OPERATIONS), `user_finance` (FINANCE), `user_warehouse` (WAREHOUSE), `user_customer_alex` and `user_customer_blair` (CUSTOMER). No SUPPORT user (F13). |
| Products | `prod_keyboard` KEY-001 12,900; `prod_mouse` MOU-021 7,900; `prod_dock` DOC-144 15,900 (cents) |
| Coupons | `LAUNCH15` PERCENT 15, min 15,000, limit 25, used 1, all products; `DOCK50` FIXED 5,000, min 10,000, limit 10, used 0, only `prod_dock` |
| Orders | `ORD-1001` Alex, PACKED/PACKED, keyboard + mouse, subtotal 20,800, discount 3,120, shipping 1,200, total 18,880; `ORD-1002` Blair, SHIPPED/SHIPPED, dock + mouse, subtotal 23,800, shipping 1,800, total 25,600 |
| Refunds | `refund_2001` on `ORD-1002`, REQUESTED, 7,900 |
| Sessions | none |

Two seed values do not follow the rules that `createOrder()` applies to new orders: `ORD-1001` pays 1,200 shipping on a subtotal over 20,000, and `ORD-1002` pays 1,800, a value `createOrder()` never produces (`src/services/orderService.ts:120` gives 0 or 1,200). Treat the seed as hand-written fixtures, not as output of the service.

## Two Status Fields On One Order
An order carries `status` (8 values, `src/domain/models.ts:23-32`) and `fulfillmentStatus` (6 values, `:36-43`). Three different code paths write `status`:

| Writer | Sets `status` to | Sets `fulfillmentStatus` to | Evidence |
| --- | --- | --- | --- |
| `createOrder()` | `CONFIRMED` | `UNFULFILLED` | `src/services/orderService.ts:125-126` |
| `fulfillmentService.transition()` | `orderStatusFor(order, nextStatus)` | the requested status | `src/services/fulfillmentService.ts:56-61` |
| `cancelOrder()` | `orderStatusFor(order, "CANCELED")` | `CANCELED` | `src/services/orderService.ts:182-187` |
| `executeRefund()` | `REFUNDED` or `PARTIALLY_REFUNDED` | unchanged | `src/services/refundService.ts:156-162` |

`orderStatusFor(order, fulfillment)` (`src/lib/order-status.ts:6-12`):

| Condition | Order status written |
| --- | --- |
| `refundedCents > totalCents` | throws `ValidationError` (line 8) |
| `refundedCents === totalCents > 0` | `REFUNDED` |
| `0 < refundedCents < totalCents` | `PARTIALLY_REFUNDED` |
| no refund, fulfillment `UNFULFILLED` | `CONFIRMED` |
| no refund, `PICKING` | `READY_TO_PICK` |
| no refund, `PACKED` / `SHIPPED` / `DELIVERED` / `CANCELED` | the same name |

Refund state takes priority (line 9), so a later fulfillment move or a cancel no longer erases a refund (F5, fixed). An order shipped after a partial refund keeps `PARTIALLY_REFUNDED`; its logistics state is only in `fulfillmentStatus`. `executeRefund()` still computes its status inline (`src/services/refundService.ts:159-160`) instead of calling `orderStatusFor()`, so the rule lives in two places.

## Fulfillment State Machine
From `allowedTransitions` (`src/services/fulfillmentService.ts:21-28`):

```text
UNFULFILLED --> PICKING --> PACKED --> SHIPPED --> DELIVERED
     |             |
     +-> CANCELED <+
```

Plus one path outside the table: `cancelOrder()` can move `UNFULFILLED`, `PICKING` and `PACKED` to `CANCELED` (`src/services/orderService.ts:178-187`); an already `CANCELED` order is returned unchanged (`:176`). `order-state-transitions.test.ts` checks only `PACKED -> PICKING` (`src/tests/order-state-transitions.test.ts:7-15`); `commerce-workflows.test.ts` adds unknown-state and refund interactions (`src/tests/commerce-workflows.test.ts:46-67`).

## Refund State Machine
```text
REQUESTED --approve--> APPROVED --execute--> EXECUTED
REJECTED  (declared in models.ts:47-52, never assigned by any code)
```

| From | Event | Guard | Result |
| --- | --- | --- | --- |
| (none) | request | role `refunds:request`; customer owns order; `paymentCaptured`; `amount <= total - refunded` | `REQUESTED` (`refundService.ts:55-96`) |
| `REQUESTED` | approve | role `refunds:approve`; status is `REQUESTED`; `assertCanViewRefund` | `APPROVED` (`:98-133`) |
| `APPROVED` | execute | role `refunds:execute`; status is `APPROVED`; `amount <= total - refunded` | `EXECUTED`, order `refundedCents += amount` (`:135-184`) |
| `EXECUTED` | execute again | status is not `APPROVED` | `409` |
| `APPROVED` | execute after balance used up | balance check | `409`, refund stays `APPROVED` with no exit (F6) |

The dashboard counts every refund that is not `EXECUTED` or `REJECTED` as open (`src/services/dashboardService.ts:34-35`), so a stuck `APPROVED` refund stays in the "Open refunds" metric forever.

## Coupon Evaluation, Step By Step
`evaluateCoupon(code, products, subtotalCents)` (`src/services/couponService.ts:64-108`) checks in this order and stops at the first failure:

| Step | Check | Error and status |
| --- | --- | --- |
| 1 | coupon exists with that exact code and `active` | `ValidationError` "Coupon is not active." (400) |
| 2 | `usedCount < usageLimit` | `ConflictError` "Coupon usage limit has been reached." (409) |
| 3 | `subtotalCents >= minSubtotalCents` | `ValidationError` (400) |
| 4 | if `applicableProductIds` is non-empty, at least one cart product is in it | `ValidationError` (400) |
| 5 | discount = PERCENT: `floor(subtotal * amount / 100)`; FIXED: `amount`; both clamped to `[0, subtotal]` | none |

Notes:
- The code match is exact. The HTTP parser upper-cases `couponCode` (`src/lib/validation/orderSchemas.ts:56-59`), and the coupon parser upper-cases `code` on creation (`src/lib/validation/couponSchemas.ts:37`), so mixed case works over HTTP but not when calling the service directly.
- Step 5 uses the whole subtotal even when step 4 limited the coupon to some products (F8).
- `createCoupon()` rejects PERCENT above 90 (`src/services/couponService.ts:43-45`). FIXED coupons can be up to 10,000 cents (`src/lib/validation/couponSchemas.ts:39`). `applicableProductIds` are not checked against the catalog, so a coupon can point at a product that does not exist.

## Money Math, Worked Examples
All amounts are integer cents (`src/lib/money.ts:13-32`).

| Cart | Subtotal | Coupon | Discount | Shipping rule (`orderService.ts:120`) | Total |
| --- | --- | --- | --- | --- | --- |
| 1 x mouse | 7,900 | none | 0 | 7,900 < 20,000 so 1,200 | 9,100 |
| keyboard + mouse | 20,800 | LAUNCH15 | `floor(20,800 * 15 / 100)` = 3,120 | 20,800 >= 20,000 so 0 | 17,680 |
| keyboard + mouse | 20,800 | 50% limited to mouse | 10,400 (whole subtotal, F8) | 0 | 10,400 |

`totalCents = subtotalCents - discountCents + shippingCents` (`src/services/orderService.ts:140`). Free shipping uses the subtotal *before* the discount.

## Invariants That Are Not Enforced
Each of these follows from reading the cited service code (see [README.md](README.md#verified-findings) for the evidence and [README.md](README.md#how-to-confirm-these-findings) for how to confirm them).

| Expected invariant | What actually happens | Finding |
| --- | --- | --- |
| Approved refunds can always be executed or closed | an over-balance approval stays APPROVED forever | F6 |
| A canceled order frees its coupon use | `usedCount` stays incremented | F7 |
| A product-restricted coupon only discounts that product | whole subtotal is discounted | F8 |
| Requester, approver and executor are different people | ADMIN can do all three | F9 |
| Revenue excludes canceled orders | it includes them | F11 |
