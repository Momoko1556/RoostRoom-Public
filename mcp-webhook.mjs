import {request} from 'node:https';
import {lookup} from 'node:dns/promises';
import {BlockList,isIP} from 'node:net';
import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';

const reserved=new BlockList();
for(const cidr of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
 '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16',
 '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
 const [ip,prefix]=cidr.split('/');
 reserved.addSubnet(ip,Number(prefix));
}
export function publicAddress(ip){
 return isIP(ip)===4&&!reserved.check(ip);
}
export function callbackURL(value,hosts){
 if(typeof value!=='string'||value.length>4096)throw Error('invalid_url');
 const u=new URL(value);
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||isIP(u.hostname)||!hosts.includes(u.hostname))throw Error('invalid_url');
 return u.href;
}
export function secretBytes(value){
 if(typeof value!=='string'||!/^whsec_[A-Za-z0-9+/]{32,86}={0,2}$/.test(value))throw Error('invalid_secret');
 const key=Buffer.from(value.slice(6),'base64');
 if(key.length<24||key.length>64||key.toString('base64').replace(/=+$/,'')!==value.slice(6).replace(/=+$/,''))throw Error('invalid_secret');
 return key;
}
export function same(a,b){
 if(typeof a!=='string'||typeof b!=='string')return false;
 const x=Buffer.from(a),y=Buffer.from(b);
 return x.length===y.length&&timingSafeEqual(x,y);
}

// Pin an approved public IPv4 address for this request. Keep the DNS name for TLS.
export async function deliver(url,headers,body,signal){
 const target=new URL(url);
 const addresses=await lookup(target.hostname,{family:4,all:true});
 if(!addresses.length||addresses.some(item=>!publicAddress(item.address)))throw Error('invalid_address');
 signal.throwIfAborted();
 return new Promise((resolve,reject)=>{
  const req=request(target,{method:'POST',headers,agent:false,signal,family:4,
   lookup:(_host,_options,done)=>done(null,addresses[0].address,4)},res=>{
    let size=0;
    const parts=[];
    res.on('error',reject);
    res.on('data',chunk=>{
     size+=chunk.length;
     if(size>16384)res.destroy(Error('oversize'));
     else parts.push(chunk);
    });
    res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(parts).toString()}));
   });
  req.on('error',reject);
  req.end(body);
 });
}
export function postSigned(sub,payload,transport,signal){
 const body=JSON.stringify(payload);
 const id=payload.eventId??randomUUID();
 const stamp=String(Math.floor(Date.now()/1000));
 const keys=[sub.secret];
 if(sub.previousUntil>Date.now())keys.push(sub.previous);
 const signatures=keys.map(secret=>'v1,'+createHmac('sha256',secretBytes(secret))
  .update(id+'.'+stamp+'.'+body).digest('base64'));
 const headers={'content-type':'application/json','webhook-id':id,'webhook-timestamp':stamp,
  'webhook-signature':signatures.join(' '),'X-MCP-Subscription-Id':sub.id};
 return transport(sub.url,headers,body,AbortSignal.any([signal,AbortSignal.timeout(8000)]));
}
