// URL validation only: a visit URL is never proof of membership.
// Authentication and one-use ticket exchange live in online-gateway.mjs.
export const DEFAULT_ONLINE_URL='https://tyxt.site/';
export const LEGACY_ONLINE_URL='http://127.0.0.1:5173/';
export const PRODUCTION_ONLINE_API='https://api-online.tyxt.site';
const localHosts=new Set(['127.0.0.1','localhost','[::1]']);
export function resolveOnlineEntry(config=DEFAULT_ONLINE_URL,roomHost='127.0.0.1'){
 let u;try{u=new URL(config);}catch{return null;}
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password||u.search||u.hash)return null;
 if(u.protocol==='http:'&&!localHosts.has(u.hostname))return null;
 let origin;try{origin=new URL('http://'+roomHost);}catch{return null;}
 if(localHosts.has(u.hostname)&&localHosts.has(origin.hostname)&&u.port===origin.port)return null;
 if(u.hostname===origin.hostname){
  if(!localHosts.has(u.hostname)||u.port===origin.port)return null;
  u.hostname=u.hostname==='localhost'?'127.0.0.1':'localhost';
 }
 return u.href;
}
