import assert from "node:assert/strict";
import test, { mock } from "node:test";
import { getStore, resetStore } from "@/lib/demo/store";
import { orderService } from "@/services/orderService";
import { refundService } from "@/services/refundService";
import { fulfillmentService, assertValidFulfillmentTransition } from "@/services/fulfillmentService";
import { auditService } from "@/services/auditService";
import { parseCreateOrderInput } from "@/lib/validation/orderSchemas";
import { parseCreateRefundInput } from "@/lib/validation/refundSchemas";
import { ConflictError, ValidationError } from "@/lib/errors";
import { multiplyCents, sumCents } from "@/lib/money";
import type { SessionActor, FulfillmentStatus } from "@/domain/models";
const admin:SessionActor={id:"user_admin",name:"Admin",email:"admin@test.com",role:"ADMIN"};
const customer:SessionActor={id:"user_customer_alex",name:"Alex",email:"alex@test.com",role:"CUSTOMER"};
const input=()=>({customerId:"user_customer_alex",couponCode:"LAUNCH15",shippingAddress:{name:"Alex Carter",line1:"100 Main Street",city:"Oakland",state:"CA",postalCode:"94601",country:"US"},items:[{productId:"prod_keyboard",quantity:2}],notes:"Test order"});
const snapshot=()=>structuredClone(getStore());
function refund(orderId:string,amount:number){const request=refundService.requestRefund(admin,orderId,{amountCents:amount,reason:"Approved customer adjustment"});refundService.approveRefund(admin,request.id);return refundService.executeRefund(admin,request.id);}
test.beforeEach(()=>resetStore());test.afterEach(()=>mock.restoreAll());
for(const amountCents of [-1,0,NaN,Infinity,1.5,Number.MAX_SAFE_INTEGER+1])test(`direct refund and route parser reject unsafe cents ${amountCents}`,()=>{
 const before=snapshot();const payload={amountCents,reason:"Valid customer adjustment"};assert.throws(()=>parseCreateRefundInput(payload),ValidationError);assert.throws(()=>refundService.requestRefund(admin,"order_1001",payload),ValidationError);assert.deepEqual(snapshot(),before);
});
test("empty, duplicate and malformed quantities fail before any order or coupon mutation",()=>{
 for(const items of [[],[{productId:"prod_keyboard",quantity:0}],[{productId:"prod_keyboard",quantity:1.5}],[{productId:"prod_keyboard",quantity:1},{productId:"prod_keyboard",quantity:1}]]){
  const before=snapshot();assert.throws(()=>parseCreateOrderInput({...input(),items}),ValidationError);assert.throws(()=>orderService.createOrder(admin,{...input(),items}),ValidationError);assert.deepEqual(snapshot(),before);
 }
});
test("server price arithmetic rejects overflow and corrupt coupon amounts",()=>{
 assert.throws(()=>multiplyCents(Number.MAX_SAFE_INTEGER,2),ValidationError);assert.throws(()=>sumCents([Number.MAX_SAFE_INTEGER,1]),ValidationError);
 getStore().products[0].unitPriceCents=Number.MAX_SAFE_INTEGER;let before=snapshot();assert.throws(()=>orderService.createOrder(admin,input()),ValidationError);assert.deepEqual(snapshot(),before);
 resetStore();getStore().coupons[0].amount=NaN;before=snapshot();assert.throws(()=>orderService.createOrder(admin,input()),ValidationError);assert.deepEqual(snapshot(),before);
});
test("successful creation uses server totals and cloned input/output snapshots",()=>{
 const payload=input();const created=orderService.createOrder(admin,payload);assert.equal(created.subtotalCents,25800);assert.equal(created.discountCents,3870);assert.equal(created.totalCents,21930);assert.equal(getStore().coupons[0].usedCount,2);
 payload.shippingAddress.city="Changed";payload.items[0].quantity=20;created.items[0].quantity=99;created.shippingAddress.city="Changed";
 const stored=orderService.getOrder(admin,created.id);assert.equal(stored.shippingAddress.city,"Oakland");assert.equal(stored.items[0].quantity,2);
});
test("late create audit failure rolls back order and consumed coupon together",()=>{
 const before=snapshot();let reached=false;mock.method(auditService,"record",()=>{reached=getStore().orders.length===before.orders.length+1&&getStore().coupons[0].usedCount===2;throw new Error("audit failed");});
 assert.throws(()=>orderService.createOrder(admin,input()),/audit failed/);assert.equal(reached,true);assert.deepEqual(snapshot(),before);
});
test("refund execution audit failure restores order, refund status and complete audit history",()=>{
 const request=refundService.requestRefund(admin,"order_1001",{amountCents:1000,reason:"Customer adjustment"});refundService.approveRefund(admin,request.id);const before=snapshot();let reached=false;
 mock.method(auditService,"record",()=>{reached=getStore().orders.find(item=>item.id==="order_1001")?.refundedCents===1000&&getStore().refunds.find(item=>item.id===request.id)?.status==="EXECUTED";throw new Error("audit failed");});
 assert.throws(()=>refundService.executeRefund(admin,request.id),/audit failed/);assert.equal(reached,true);assert.deepEqual(snapshot(),before);
});
test("partial refund remains visible while warehouse status progresses",()=>{
 refund("order_1001",1000);const shipped=fulfillmentService.transition(admin,"order_1001","SHIPPED");assert.equal(shipped.fulfillmentStatus,"SHIPPED");assert.equal(shipped.status,"PARTIALLY_REFUNDED");
 const delivered=fulfillmentService.transition(admin,"order_1001","DELIVERED");assert.equal(delivered.fulfillmentStatus,"DELIVERED");assert.equal(delivered.status,"PARTIALLY_REFUNDED");
});
test("remaining refund reaches exact full amount; unshipped full refund blocks advancement and cancellation preserves it",()=>{
 refund("order_1001",1000);refund("order_1001",17880);const order=orderService.getOrder(admin,"order_1001");assert.equal(order.refundedCents,order.totalCents);assert.equal(order.status,"REFUNDED");
 assert.throws(()=>fulfillmentService.transition(admin,order.id,"SHIPPED"),ConflictError);
 const canceled=orderService.cancelOrder(admin,order.id);assert.equal(canceled.status,"REFUNDED");assert.equal(canceled.fulfillmentStatus,"CANCELED");const before=snapshot();assert.deepEqual(orderService.cancelOrder(admin,order.id),canceled);assert.deepEqual(snapshot(),before);
});
test("a shipment already handed off can record delivery after its full refund",()=>{refund("order_1002",25600);const result=fulfillmentService.transition(admin,"order_1002","DELIVERED");assert.equal(result.status,"REFUNDED");assert.equal(result.fulfillmentStatus,"DELIVERED");});
test("two approved refunds recheck the live balance and an executed refund cannot repeat",()=>{
 const first=refundService.requestRefund(admin,"order_1001",{amountCents:12000,reason:"First adjustment"});const second=refundService.requestRefund(admin,"order_1001",{amountCents:12000,reason:"Second adjustment"});
 refundService.approveRefund(admin,first.id);refundService.approveRefund(admin,second.id);refundService.executeRefund(admin,first.id);const before=snapshot();
 assert.throws(()=>refundService.executeRefund(admin,second.id),ConflictError);assert.throws(()=>refundService.executeRefund(admin,first.id),ConflictError);assert.deepEqual(snapshot(),before);
});
test("legacy invalid approved amount cannot reduce refunded history",()=>{const row=getStore().refunds[0];row.status="APPROVED";row.amountCents=-100;const before=snapshot();assert.throws(()=>refundService.executeRefund(admin,row.id),ValidationError);assert.deepEqual(snapshot(),before);});
test("customer ownership and malformed current/next fulfillment states fail safely",()=>{
 const before=snapshot();assert.throws(()=>refundService.requestRefund(customer,"order_1002",{amountCents:100,reason:"Valid customer reason"}));assert.deepEqual(snapshot(),before);
 for(const current of ["unknown","toString"] as unknown as FulfillmentStatus[])assert.throws(()=>assertValidFulfillmentTransition(current,"SHIPPED"),ConflictError);
 assert.throws(()=>fulfillmentService.transition(admin,"order_1001","INVALID" as FulfillmentStatus),ValidationError);
 assert.throws(()=>refundService.requestRefund(admin,"order_1001",{amountCents:100,reason:" "}),ValidationError);
});
test("fulfillment and cancellation audit failure roll back their writes",()=>{
 const before=snapshot();mock.method(auditService,"record",()=>{throw new Error("audit failed");});assert.throws(()=>fulfillmentService.transition(admin,"order_1001","SHIPPED"),/audit failed/);assert.deepEqual(snapshot(),before);assert.throws(()=>orderService.cancelOrder(admin,"order_1001"),/audit failed/);assert.deepEqual(snapshot(),before);
});
