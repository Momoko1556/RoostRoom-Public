// Separate loopback-only administrative port. Never reverse proxy this server.
import {createServer} from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';
const hash=v=>createHash('sha256').update(v).digest();
export function createInviteAdminServer(admission,token){
 if(!/^[A-Za-z0-9_-]{43}$/.test(token||''))throw Error('A private random admin credential is required');
 const proof=hash('Bearer '+token);
 return createServer({headersTimeout:5000,requestTimeout:10000,maxHeaderSize:4096},async(req,res)=>{
  const reply=(status,payload)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(payload));};
  if(req.socket.remoteAddress!=='127.0.0.1'||!timingSafeEqual(hash(req.headers.authorization||''),proof))return reply(403,{error:'forbidden'});
  if(req.method!=='POST')return reply(405,{error:'method_not_allowed'});
  try{let body='';for await(const x of req){body+=x;if(Buffer.byteLength(body)>2048)return reply(413,{error:'too_large'});}const p=JSON.parse(body||'{}');
   if(req.url==='/issue')return reply(201,admission.issue(p));
   if(req.url==='/revoke')return reply(200,{ok:admission.revoke(p.id)});
   if(req.url==='/cancel')return reply(200,{ok:admission.cancel(p.id)});
   if(req.url==='/list')return reply(200,admission.list());
   return reply(404,{error:'not_found'});
  }catch{return reply(400,{error:'admin_request_failed'});}
 });
}

