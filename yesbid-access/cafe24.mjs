import * as oidc from 'openid-client';
import { CompactEncrypt, compactDecrypt, createRemoteJWKSet, jwtVerify } from 'jose';
import { randomBytes } from 'node:crypto';
import { entitlement } from './policy.mjs';
const cookieName='__Host-yesbid-access';
const token = () => randomBytes(32).toString('base64url');
function sessionCookie(request) {
  const value=(request.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  return /^[A-Za-z0-9_-]{43}$/.test(value||'')?value:null;
}
function cookie(value,seconds) {return `${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;}
const returnPath=value=>/^\/(?:account|checkout|notice\/[a-f0-9-]{36}(?:\/original)?)$/.test(value||'')?value:'/account';
export async function cafe24({db,origin,clientId,clientSecret,encryptionKey,mallId='yesmoabid',apiVersion='2026-09-01'}) {
  if(!/^[a-z0-9]+$/.test(mallId)||!/^https:\/\//.test(origin)||!clientId||!clientSecret||!/^[a-f0-9]{64}$/i.test(encryptionKey)) throw Error('Missing or invalid Cafe24 server configuration');
  origin=new URL(origin).origin;
  const issuer=`https://${mallId}.cafe24api.com`, api=issuer+'/api/v2',key=Buffer.from(encryptionKey,'hex');
  const metadataResponse=await fetch(api+'/.well-known/openid-configuration',{signal:AbortSignal.timeout(15000)});
  if(!metadataResponse.ok) throw Error('Cafe24 OIDC unavailable');
  const metadata=await metadataResponse.json();
  if(metadata.issuer!==issuer||metadata.authorization_endpoint!==api+'/oauth/authorize'||metadata.token_endpoint!==api+'/oauth/token'||metadata.jwks_uri!==api+'/.well-known/jwks.json') throw Error('Unexpected Cafe24 identity endpoints');
  const config=new oidc.Configuration(metadata,clientId,{client_secret:clientSecret},oidc.ClientSecretBasic(clientSecret));
  const jwks=createRemoteJWKSet(new URL(metadata.jwks_uri));
  async function seal(value) {return new CompactEncrypt(new TextEncoder().encode(JSON.stringify(value))).setProtectedHeader({alg:'dir',enc:'A256GCM'}).encrypt(key);}
  async function read(request) {
    const id=sessionCookie(request);if(!id)return null;
    const saved=await db.getSession(id);if(!saved)return null;
    try {const r=await compactDecrypt(saved,key,{keyManagementAlgorithms:['dir'],contentEncryptionAlgorithms:['A256GCM']});const value=JSON.parse(new TextDecoder().decode(r.plaintext));return {...value,id};} catch {return null;}
  }
  async function save(id,value,expiresAt) {await db.saveSession(id,await seal(value),expiresAt);}
  async function accessToken(session) {
    if(session.tokenExpiresAt>Date.now()+60000)return session.accessToken;
    if(!session.refreshToken)throw Error('Login expired');
    const next=await oidc.refreshTokenGrant(config,session.refreshToken);
    if(!next.access_token||!Number.isFinite(next.expires_in)||next.expires_in<=0)throw Error('Invalid refreshed token');
    if(next.id_token) {const {payload}=await jwtVerify(next.id_token,jwks,{issuer,audience:clientId,algorithms:['RS256']});if(payload.sub!==session.subject)throw Error('Subject changed');}
    session.accessToken=next.access_token;session.refreshToken=next.refresh_token||session.refreshToken;session.tokenExpiresAt=Date.now()+next.expires_in*1000;
    await save(session.id,session,session.expiresAt);
    return session.accessToken;
  }
  async function customerGet(session,path,query={}) {
    const url=new URL(api+'/customers/'+path);
    for(const [k,v] of Object.entries(query))url.searchParams.set(k,String(v));
    const r=await fetch(url,{headers:{Authorization:'Bearer '+await accessToken(session),'X-Cafe24-Api-Version':apiVersion,Accept:'application/json','Cache-Control':'no-cache'},signal:AbortSignal.timeout(15000)});
    if(!r.ok)throw Error('Cafe24 order verification unavailable');
    return r.json();
  }
  return {
    async session(request) {const s=await read(request);return s?.type==='member'&&s.expiresAt>Date.now()?s:null;},
    async handle(request) {
      const url=new URL(request.url);
      if(url.origin!==origin || request.method!=='GET')return new Response(null,{status:400});
      if(url.pathname==='/auth/login') {
        const id=token(),state=oidc.randomState(),nonce=oidc.randomNonce(),verifier=oidc.randomPKCECodeVerifier();
        const pending={type:'pending',state,nonce,verifier,returnTo:returnPath(url.searchParams.get('returnTo')),expiresAt:Date.now()+600000};
        await save(id,pending,pending.expiresAt);
        const target=oidc.buildAuthorizationUrl(config,{redirect_uri:origin+'/auth/callback',scope:'openid read_customer_order',state,nonce,code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'});
        return new Response(null,{status:302,headers:{Location:target.href,'Set-Cookie':cookie(id,600),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
      }
      if(url.pathname==='/auth/callback') {
        const pending=await read(request);
        if(pending?.type!=='pending'||pending.expiresAt<=Date.now())return new Response('로그인을 다시 진행해 주세요.',{status:401});
        // Consume before token exchange so callbacks cannot replay the pending session.
        await db.deleteSession(pending.id);
        const tokens=await oidc.authorizationCodeGrant(config,url,{pkceCodeVerifier:pending.verifier,expectedState:pending.state,expectedNonce:pending.nonce,idTokenExpected:true});
        const {payload}=await jwtVerify(tokens.id_token,jwks,{issuer,audience:clientId,algorithms:['RS256']});
        if(typeof payload.sub!=='string'||!payload.sub||payload.nonce!==pending.nonce||!tokens.access_token||!Number.isFinite(tokens.expires_in)||tokens.expires_in<=0)throw Error('Invalid member identity');
        const id=token(),member={type:'member',subject:payload.sub,accessToken:tokens.access_token,refreshToken:tokens.refresh_token,tokenExpiresAt:Date.now()+tokens.expires_in*1000,expiresAt:Date.now()+8*3600000};
        await save(id,member,member.expiresAt);
        return new Response(null,{status:302,headers:{Location:origin+pending.returnTo,'Set-Cookie':cookie(id,8*3600),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
      }
      if(url.pathname==='/auth/logout') {
        const id=sessionCookie(request);if(id)await db.deleteSession(id);
        return new Response(null,{status:302,headers:{Location:origin+'/account','Set-Cookie':cookie('',0),'Cache-Control':'no-store'}});
      }
      return new Response(null,{status:404});
    },
    async verifyPurchase(session,now) {
      const kstDate=ms=>new Date(ms+32400000).toISOString().slice(0,10);
      const orders=[];
      for(let offset=0;offset<2000;offset+=100) {
        const data=await customerGet(session,'orders',{shop_no:1,start_date:kstDate(now-8*86400000),end_date:kstDate(now),date_type:'pay_date',limit:100,offset,embed:'items'});
        if(!Array.isArray(data.orders))throw Error('Unexpected Cafe24 orders schema');
        for(const brief of data.orders) {
          if(typeof brief.order_id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(brief.order_id))throw Error('Invalid order ID');
          const detail=await customerGet(session,'orders/'+encodeURIComponent(brief.order_id),{shop_no:1,embed:'items'});
          if(!detail.order)throw Error('Unexpected Cafe24 order schema');
          orders.push(detail.order);
        }
        if(data.orders.length<100)return entitlement(orders,now);
      }
      throw Error('Too many orders to verify safely');
    }
  };
}
