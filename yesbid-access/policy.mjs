export const PASS = Object.freeze({ productNo: 11, code: 'YESBID-PASS-7D', price: 1000, currency: 'KRW', milliseconds: 168 * 60 * 60 * 1000 });
const completedStatuses = new Set(['N10','N20','N21','N22','N30','N40','N50']);
export function koreaTime(value) {
  if (typeof value !== 'string') return NaN;
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(value)) return Date.parse(value.replace(' ','T') + (value.length === 16 ? ':00' : '') + '+09:00');
  if (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return NaN;
  return Date.parse(value);
}
// Only pass trusted Cafe24 server responses here; never browser-supplied orders.
export function passFromOrder(order, now = Date.now()) {
  if (!order || order.paid !== 'T' || order.canceled !== 'F' || order.cancel_date || order.currency !== PASS.currency) return null;
  if (Number(order.payment_amount) !== PASS.price || !Array.isArray(order.items) || order.items.length !== 1) return null;
  const item = order.items[0];
  if (Number(item.product_no) !== PASS.productNo || Number(item.quantity) !== 1 || !completedStatuses.has(item.order_status)) return null;
  if (Number(item.product_price) !== PASS.price || Number(item.option_price || 0) !== 0 || (item.cancel_quantity && Number(item.cancel_quantity) !== 0)) return null;
  if (Array.isArray(order.refunds) && order.refunds.length) return null;
  const startsAt = koreaTime(order.payment_date), expiresAt = startsAt + PASS.milliseconds;
  if (!Number.isFinite(startsAt) || startsAt > now || expiresAt <= now || typeof order.order_id !== 'string') return null;
  return { orderId: order.order_id, startsAt, expiresAt };
}
export function entitlement(orders, now = Date.now()) {
  return orders.map(o => passFromOrder(o, now)).filter(Boolean).sort((a,b) => b.expiresAt-a.expiresAt)[0] || null;
}
export function activeNotice(notice, now = Date.now()) {
  return notice.cancelled === false && koreaTime(notice.deadline) > now && ['sale','purchase'].includes(notice.disposition);
}
export function publicNotice(notice) {
  return { id: notice.id, title: notice.title, publishedAt: notice.publishedAt, deadline: notice.deadline };
}
export function canRead(session, grant, now = Date.now()) {
  return Boolean(session?.subject && session.expiresAt > now && grant?.startsAt <= now && grant.expiresAt > now);
}
export function officialUrl(value) {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || !['www.onbid.co.kr','www.g2b.go.kr'].includes(u.hostname)) throw new Error('Unapproved notice URL');
  return u.href;
}
