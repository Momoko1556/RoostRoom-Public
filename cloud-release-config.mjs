// The official release optionally ships a public, non-secret origin file.
// Development trees have no release-cloud.json and remain local-only.
import {readFileSync} from 'node:fs';
const defaultFile=new URL('./release-cloud.json',import.meta.url);
export function readCloudReleaseConfig({env=process.env,file=defaultFile}={}){
 if(env.ROOST_RELAY_ORIGIN)return {origin:env.ROOST_RELAY_ORIGIN,inviteMode:env.ROOST_RELAY_INVITE_MODE==='1'};
 if(env.ROOST_RELAY_INVITE_MODE==='0')return {origin:undefined,inviteMode:false};
 try{
  const v=JSON.parse(readFileSync(file,'utf8'));
  if(v.version!==1||v.inviteMode!==true||typeof v.origin!=='string')throw Error('Invalid release configuration');
  const u=new URL(v.origin);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash||!u.hostname.includes('.'))throw Error('Invalid release origin');
  return {origin:u.origin,inviteMode:true};
 }catch(e){
  if(e.code!=='ENOENT')return {origin:undefined,inviteMode:false,warning:'云端发布配置无效，已保留本机模式'};
  return {origin:undefined,inviteMode:false};
 }
}
