// One-time invite admission. Store only invite/install SHA-256 hashes.
// The room's MCP authorization is a separate, explicit owner approval.
import {randomBytes, createHash} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const hex=/^[a-f0-9]{64}$/;
const secret=/^[A-Za-z0-9_-]{43}$/;
const code=/^RR-[A-Za-z0-9_-]{22}$/;
const DAY=86400000;
export function createInviteAdmission({storage,maxInstallations=24,maxInvites=96,maxRegistrationsPerDay=8,clock=Date.now}={}){
 if(!storage)throw Error('Invite admission requires durable storage');
 if(![maxInstallations,maxInvites,maxRegistrationsPerDay].every(x=>Number.isInteger(x)&&x>0))throw Error('Invalid admission limits');
 const raw=storage.read('admission')??{version:2,invites:[],installations:[]};
 if(raw.version!==2||!Array.isArray(raw.invites)||!Array.isArray(raw.installations)||raw.invites.length>maxInvites||raw.installations.length>maxInstallations)throw Error('Invalid invite metadata');
 const invites=new Map(raw.invites),installations=new Map(raw.installations);
 for(const [k,v] of invites)if(!hex.test(k)||!Number.isSafeInteger(v.expires)||v.installation&&!hex.test(v.installation))throw Error('Invalid invite record');
 for(const [k,v] of installations)if(!hex.test(k)||!Number.isSafeInteger(v.created)||!Number.isSafeInteger(v.until)||!Number.isInteger(v.count)||v.count<0||v.count>maxRegistrationsPerDay)throw Error('Invalid installation record');
 function prune(){const now=clock();for(const [k,v] of invites)if(v.expires<=now)invites.delete(k);}
 function persist(){storage.write('admission',{version:2,invites:[...invites],installations:[...installations]});}
 function change(fn){const i=structuredClone(invites),a=structuredClone(installations);try{const result=fn();persist();return result;}catch(e){invites.clear();installations.clear();for(const [k,v] of i)invites.set(k,v);for(const [k,v] of a)installations.set(k,v);throw e;}}
 function issue({ttlMs=DAY,label=''}={}){
  prune();if(!Number.isSafeInteger(ttlMs)||ttlMs<60000||ttlMs>7*DAY||typeof label!=='string'||label.length>60)throw Error('Invalid invitation settings');
  if(invites.size>=maxInvites||installations.size+[...invites.values()].filter(v=>!v.installation).length>=maxInstallations)throw Error('Invitation capacity reached');
  const value='RR-'+randomBytes(16).toString('base64url'),expires=clock()+ttlMs;
  const id=hash(value);return change(()=>{invites.set(id,{expires,label,installation:null});return {code:value,id,expires};});
 }
 function redeem(value,installHash){
  prune();if(typeof value!=='string'||!code.test(value)||!hex.test(installHash))return false;
  const invite=invites.get(hash(value));
  if(!invite)return false;
  if(invite.installation)return invite.installation===installHash&&installations.has(installHash);
  if(installations.has(installHash)||installations.size>=maxInstallations)return false;
  return change(()=>{const created=clock();installations.set(installHash,{created,label:invite.label,count:0,until:created+DAY});invite.installation=installHash;return true;});
 }
 function verify(token){if(typeof token!=='string'||!secret.test(token))return null;const account=hash(token);return installations.has(account)?account:null;}
 function authorize(account){return installations.has(account);}
 function consume(account){
  const old=installations.get(account);if(!old)return false;
  const now=clock(),reset=old.until<=now,count=reset?0:old.count;
  if(count>=maxRegistrationsPerDay)return false;
  return change(()=>{installations.set(account,{...old,count:count+1,until:reset?now+DAY:old.until});return true;});
 }
 function revoke(account){if(!hex.test(account)||!installations.has(account))return false;return change(()=>{installations.delete(account);for(const [k,v] of invites)if(v.installation===account)invites.delete(k);return true;});}
 function cancel(id){if(!hex.test(id)||!invites.has(id)||invites.get(id).installation)return false;return change(()=>invites.delete(id));}
 function list(){prune();return {maxInstallations,installations:[...installations].map(([id,{created,label,count,until}])=>({id,created,label,count,until})),availableInvites:[...invites].filter(([,v])=>!v.installation).map(([id,{expires,label}])=>({id,expires,label}))};}
 return {issue,redeem,verify,authorize,consume,revoke,cancel,list};
}

