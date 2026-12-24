import { timingSafeEqual } from 'node:crypto';
import { activeNotice, publicNotice, canRead, officialUrl, koreaTime } from './policy.mjs';
const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const json = (value,status=200,headers={}) => new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers}});
const html = body => new Response('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>예스비드</title><style>body{font:16px/1.6 Arial,sans-serif;background:#f6f8fb;color:#17324d;margin:0}main{max-width:720px;margin:24px auto;padding:16px}h1{font-size:22px}a{display:inline-block;color:#175b91;padding:4px 8px;border:1px solid #bdd1e3;border-radius:4px;text-decoration:none;margin:4px}p{white-space:pre-wrap;overflow-wrap:anywhere}</style><main>'+body+'</main></html>',{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'}});
const allowedFeeds = new Set(['onbid-sale','g2b-sale','g2b-purchase']);
export function createService({db,auth,verifyPurchase,ingestToken,publicOrigin,now=Date.now}) {
  async function access(request) {
    const session=await auth.session(request);
    if(!session?.subject || session.expiresAt<=now()) return {session:null,grant:null};
    // Recheck the trusted provider, including cancellation/refund state, on every protected request.
    const grant=await verifyPurchase(session,now());
    return {session,grant};
  }
  return async function serve(request) {
    try {
      const url=new URL(request.url),path=url.pathname;
      if(path==='/health') return json({status:'ok'});
      if(path.startsWith('/auth/')) return await auth.handle(request);
      if(request.method==='OPTIONS' && path==='/api/notices') return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':publicOrigin,'Access-Control-Allow-Methods':'GET','Vary':'Origin'}});
      if(request.method==='GET' && path==='/api/notices') {
        let rows=(await db.notices()).filter(n=>activeNotice(n,now()));
        const kind=url.searchParams.get('kind')||'sale',q=(url.searchParams.get('q')||'').trim().slice(0,100).toLocaleLowerCase('ko');
        const category=url.searchParams.get('category'),region=url.searchParams.get('region'),period=url.searchParams.get('period'),sort=url.searchParams.get('sort');
        rows=rows.filter(n=>n.disposition===kind && (!q || (n.title+' '+n.organization).toLocaleLowerCase('ko').includes(q)) && (!category || n.categories?.includes(category)) && (!region || (n.region+' '+n.organization).includes(region)));
        const today=new Date(now()+32400000).toISOString().slice(0,10);
        if(period==='today') rows=rows.filter(n=>n.publishedAt===today);
        if(period==='week') { const first=new Date(now()+32400000-6*86400000).toISOString().slice(0,10); rows=rows.filter(n=>n.publishedAt>=first && n.publishedAt<=today); }
        if(period==='closing') rows=rows.filter(n=>koreaTime(n.deadline)<=now()+72*3600000);
        rows.sort((a,b)=>sort==='closing'?a.deadline.localeCompare(b.deadline)||b.publishedAt.localeCompare(a.publishedAt):b.publishedAt.localeCompare(a.publishedAt)||a.deadline.localeCompare(b.deadline));
        const pages=Math.max(1,Math.ceil(rows.length/10));
        const page=Math.min(pages,Math.max(1,Number.parseInt(url.searchParams.get('page')||'1',10)||1));
        return json({total:rows.length,page,pages,notices:rows.slice((page-1)*10,page*10).map(publicNotice) },200,{'Access-Control-Allow-Origin':publicOrigin,'Vary':'Origin'});
      }
      if(request.method==='GET' && path==='/account') {
        const {session,grant}=await access(request);
        return html('<h1>입찰정보 7일 이용권 · 1,000원</h1>'+(session?(grant?'<p>이용 만료: '+escape(new Date(grant.expiresAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))+'</p>':'')+'<a href="/checkout">이용권 구매</a><a href="/auth/logout">로그아웃</a>':'<a href="/auth/login">로그인</a>'));
      }
      if(request.method==='GET' && path==='/checkout') {
        const session=await auth.session(request);
        return Response.redirect(new URL(session?.subject && session.expiresAt>now()?'https://yesmoabid.cafe24.com/surl/P/11':'/auth/login?returnTo=%2Fcheckout',url.origin),302);
      }
      const match=path.match(/^\/(api\/notices|notice)\/([a-f0-9-]{36})(\/original)?$/);
      if(request.method==='GET' && match) {
        const n=await db.notice(match[2]);
        if(!n || !activeNotice(n,now())) return json({error:'not_found'},404);
        const {session,grant}=await access(request),permitted=canRead(session,grant,now());
        if(match[1]==='api/notices') return permitted?json({...n,url:officialUrl(n.url)}):json({error:session?'payment_required':'login_required'},session?402:401);
        if(!permitted) return html('<h1>'+escape(n.title)+'</h1><p>'+escape(n.publishedAt)+' 등록 · '+escape(n.deadline)+' 마감</p><a href="/auth/login?returnTo='+encodeURIComponent(path)+'">로그인</a><a href="/checkout">7일 이용권 · 1,000원</a>');
        if(match[3]) return new Response(null,{status:302,headers:{Location:officialUrl(n.url),'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
        return html('<h1>'+escape(n.title)+'</h1><p>'+escape(n.publishedAt)+' 등록 · '+escape(n.deadline)+' 마감</p><p>'+escape(n.organization)+'</p><p>'+escape(n.items)+'</p><a href="/notice/'+escape(n.id)+'/original">원문 보기</a>');
      }
      const feed=path.match(/^\/internal\/feeds\/([a-z-]+)$/);
      if(request.method==='POST' && feed && allowedFeeds.has(feed[1])) {
        const supplied=request.headers.get('Authorization')||'',expected='Bearer '+ingestToken;
        if(!ingestToken || supplied.length!==expected.length || !timingSafeEqual(Buffer.from(supplied),Buffer.from(expected))) return json({error:'unauthorized'},401);
        const body=await request.json();
        if(body.confirmed!==true || !Array.isArray(body.notices) || body.notices.length>10000) return json({error:'invalid_feed'},400);
        const ids=new Set();
        for(const n of body.notices) {
          if(typeof n.id!=='string'||ids.has(n.id)||typeof n.title!=='string'||n.title.length>2000||!/^\d{4}-\d{2}-\d{2}$/.test(n.publishedAt)||!Number.isFinite(koreaTime(n.deadline))||typeof n.cancelled!=='boolean'||n.disposition!==(feed[1]==='g2b-purchase'?'purchase':'sale')) return json({error:'invalid_notice'},400);
          officialUrl(n.url); ids.add(n.id);
        }
        await db.replaceFeed(feed[1],body.notices);
        return json({accepted:body.notices.length});
      }
      return json({error:'not_found'},404);
    } catch {
      // Provider/database errors never turn into a successful entitlement response.
      return json({error:'service_unavailable'},503);
    }
  };
}
