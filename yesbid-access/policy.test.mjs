import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PASS, passFromOrder, entitlement, canRead, publicNotice, activeNotice, officialUrl } from './policy.mjs';
const paidAt = Date.parse('2026-12-24T18:00:00+09:00');
const order = (patch={}) => ({ order_id:'20261224-0000001', paid:'T', canceled:'F', cancel_date:null, currency:'KRW', payment_amount:'1000.00', payment_date:'2026-12-24T18:00:00+09:00', items:[{product_no:11,quantity:1,product_price:'1000.00',option_price:'0',order_status:'N10'}], ...patch });
test('7 days begins at verified payment time and expires exactly at 168 hours', () => {
  const grant = passFromOrder(order(), paidAt);
  assert.equal(grant.expiresAt, paidAt + PASS.milliseconds);
  assert(passFromOrder(order(), grant.expiresAt-1));
  assert.equal(passFromOrder(order(), grant.expiresAt),null);
  assert.equal(passFromOrder(order(),paidAt-1),null);
  assert.deepEqual(passFromOrder(order(),paidAt+1000),grant);
});
test('unpaid, partial, cancelled, refunded, wrong currency/amount/product and invalid dates never grant access', () => {
  for(const patch of [{paid:'F'},{paid:'M'},{canceled:'T'},{canceled:'M'},{canceled:undefined},{cancel_date:'2026-12-24'},{refunds:[{}]},{currency:'USD'},{payment_amount:0},{payment_amount:999},{payment_date:'yesterday'},{items:[]},{items:[{...order().items[0],product_no:10}]},{items:[{...order().items[0],order_status:'C40'}]},{items:[{...order().items[0],order_status:'R10'}]},{items:[{...order().items[0],quantity:2}]},{items:[{...order().items[0],cancel_quantity:1}]}]) assert.equal(passFromOrder(order(patch),paidAt),null,JSON.stringify(patch));
});
test('login alone and a grant alone are insufficient; expired sessions and refunded orders are denied', () => {
  const grant=entitlement([order()],paidAt), session={subject:'verified-member',expiresAt:paidAt+3600000};
  assert(canRead(session,grant,paidAt));
  assert(!canRead(null,grant,paidAt)); assert(!canRead(session,null,paidAt));
  assert(!canRead({...session,expiresAt:paidAt},grant,paidAt));
  assert(!canRead(session,entitlement([order({canceled:'T'})],paidAt),paidAt));
});
test('public payload contains only opaque ID, title and dates, without original URL or detail fields', () => {
  const n={id:'opaque-uuid',title:'컴퓨터 매각',publishedAt:'2026-12-24',deadline:'2026-12-30 18:00',url:'https://www.onbid.co.kr/secret',items:'private detail',organization:'기관',phone:'051-000-0000',cancelled:false,disposition:'sale'};
  assert.deepEqual(Object.keys(publicNotice(n)),['id','title','publishedAt','deadline']);
  assert(activeNotice(n,paidAt)); assert(!activeNotice({...n,cancelled:true},paidAt)); assert(!activeNotice({...n,deadline:'2026-12-24 17:59'},paidAt));
});
test('only HTTPS official original links are returned to paid users', () => {
  assert.equal(officialUrl('https://www.onbid.co.kr/path?q=1'),'https://www.onbid.co.kr/path?q=1');
  for(const value of ['javascript:alert(1)','http://www.onbid.co.kr/','https://www.onbid.co.kr.evil.example/','https://evil.example/','https://user:pass@www.g2b.go.kr/']) assert.throws(()=>officialUrl(value));
});
