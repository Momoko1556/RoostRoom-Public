import {randomBytes,createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
const hash=s=>createHash('sha256').update(s).digest('hex');
const valid=/^[A-Za-z0-9_-]{43}$/;
export function createLocalEnrollment({origin,data,allowLoopbackTest=false}){
 const base=new URL(origin);
 if(base.username||base.password||base.hash||base.search||base.pathname!=='/'||(base.protocol!=='https:'&&!(allowLoopbackTest&&base.protocol==='http:'&&base.hostname==='127.0.0.1')))throw Error('Trusted HTTPS enrollment origin required');
 const path=join(data,'cloud-enrollment-v1.json');
 let saved=null,busy=false;
 try{saved=JSON.parse(readFileSync(path,'utf8'));if(saved.version!==1||!valid.test(saved.token)||typeof saved.active!=='boolean')throw Error('Invalid enrollment file');}catch(e){if(e.code!=='ENOENT')throw e;}
 if(saved?.origin!==base.origin)saved=null;
 function persist(value){const tmp=path+'.'+randomUUID()+'.tmp';writeFileSync(tmp,JSON.stringify(value),{mode:0o600,flag:'wx'});renameSync(tmp,path);saved=value;}
 return {
  token(){return saved?.active?saved.token:null;},
  enrolled(){return !!saved?.active;},
  async activate(code){
   if(busy)throw Error('正在激活，请稍候');
   if(typeof code!=='string'||!/^RR-[A-Za-z0-9_-]{22}$/.test(code.trim()))throw Error('请输入有效的栖间邀请码');
   busy=true;
   try{
    // Write before redemption so a lost response can be retried with the same installation key.
    const token=saved?.token??randomBytes(32).toString('base64url');
    if(!saved)persist({version:1,origin:base.origin,token,active:false});
    const response=await fetch(base.origin+'/relay/enroll',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({code:code.trim(),installHash:hash(token)}),signal:AbortSignal.timeout(10000)});
    if(!response.ok||!(await response.json()).ok)throw Error('邀请码无效、已使用或名额已满，请联系管理员');
    persist({version:1,origin:base.origin,token,active:true});return true;
   }finally{busy=false;}
  }
 };
}

