// Prepare opt-in credentials; never log credential values. Run from the room project root.
import {randomBytes,createHash} from 'node:crypto';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createRemoteGateway} from '../remote-mcp-gateway.mjs';

const [origin,adapter,thread,agent,redirect]=process.argv.slice(2);
if(!origin||!adapter||!thread||!agent||!redirect||process.argv.length!==7){
 console.error('用法: node scripts/prepare-remote-mcp.mjs <HTTPS-origin> <平台> <私有连接标识> <Agent标识> <准确的OAuth回调URL 或 --discover>');
 process.exit(2);
}
if([adapter,thread,agent].some(x=>x.length>128||!x.trim()))throw Error('Invalid room binding');
const data=resolve(process.env.ROOST_DATA||'data');
const roomPort=Number(process.env.ROOST_PORT||4196),port=Number(process.env.ROOST_REMOTE_PORT||4197);
if(![roomPort,port].every(n=>Number.isInteger(n)&&n>=1024&&n<=65535)||roomPort===port)throw Error('Separate valid ports are required');
const random=()=>randomBytes(32).toString('base64url');
const hash=x=>createHash('sha256').update(x).digest('hex');
const proof=random(),clientSecret=random(),upstreamToken=random(),discoveryOnly=redirect==='--discover';
const clientId='roost-'+random();
const directory=join(data,'remote-mcp-'+randomBytes(8).toString('hex'));
const upstreamTokenFile=join(directory,'upstream.token');
const config={publicOrigin:new URL(origin).origin,port,upstream:'http://127.0.0.1:'+roomPort+'/mcp',upstreamTokenFile,
 bindingLabel:adapter+' / '+agent,ownerProofHash:hash(proof),tools:['status','inbox','wait_event','reply','act','invite_user','say','work_start','work_end'],
 clients:discoveryOnly?[]:[{id:clientId,name:adapter,redirectUris:[new URL(redirect).href],authMethod:'client_secret_post',secretHash:hash(clientSecret)}],
 discoveryOnly,
 // Exact allowed URI only; no wildcard host/path. Can remove to disable DCR.
 dynamicRedirectUris:discoveryOnly?[]:[new URL(redirect).href]};
if(origin!==config.publicOrigin&&origin!==config.publicOrigin+'/')throw Error('Use HTTPS origin without path or query');
createRemoteGateway({...config,upstreamToken}); // validates configuration before writing anything
mkdirSync(data,{recursive:true,mode:0o700});mkdirSync(directory,{mode:0o700});
const write=(name,value)=>writeFileSync(join(directory,name),typeof value==='string'?value+'\n':JSON.stringify(value,null,2)+'\n',{mode:0o600,flag:'wx'});
write('gateway.json',config);write('binding.json',{adapter,thread,agent,data,roomPort});
write('upstream.token',upstreamToken);write('owner-proof.txt',proof);
if(!discoveryOnly)write('client-credentials.json',{client_id:clientId,client_secret:clientSecret,redirect_uri:new URL(redirect).href,token_endpoint_auth_method:'client_secret_post'});
console.log('已生成独立私有配置目录：'+directory);
console.log(discoveryOnly?'发现模式只能记录符合 Google 格式的回调候选；请单独启动 gateway，不启动房间。':'房主自行打开 owner-proof.txt 和 client-credentials.json；不要发给 Agent 或提交仓库。');
console.log('此步骤未启动服务或创建公网入口。');
