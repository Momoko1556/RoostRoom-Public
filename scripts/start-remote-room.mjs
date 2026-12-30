// Start the local room and gateway together; never bind either to a public interface.
import {readFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {once} from 'node:events';
import {createRemoteGateway} from '../remote-mcp-gateway.mjs';
import {serve} from '../server.mjs';

const file=process.argv[2];
if(!file)throw Error('用法: node scripts/start-remote-room.mjs <gateway.json>');
const filename=resolve(file),directory=dirname(filename);
const config=JSON.parse(readFileSync(filename,'utf8'));
const {upstreamTokenFile,...gatewayConfig}=config;
if(config.discoveryOnly)throw Error('发现模式请只启动 remote-mcp-gateway.mjs，不要启动房间');
if(Object.hasOwn(gatewayConfig,'upstreamToken')||resolve(upstreamTokenFile)!==join(directory,'upstream.token'))throw Error('Invalid private upstream token location');
const upstreamToken=readFileSync(upstreamTokenFile,'utf8').trim();
const {data,roomPort,...binding}=JSON.parse(readFileSync(join(directory,'binding.json'),'utf8'));
if(![roomPort,config.port].every(n=>Number.isInteger(n)&&n>=1024&&n<=65535)||roomPort===config.port||config.upstream!=='http://127.0.0.1:'+roomPort+'/mcp')throw Error('Invalid local ports');
const saved=JSON.parse(readFileSync(join(data,'room.json'),'utf8')).binding;
if(!['adapter','thread','agent'].every(k=>typeof binding[k]==='string'&&binding[k]===saved?.[k]))throw Error('房间绑定不匹配：须先由房主确认换绑，再启动远程网关');
const gateway=createRemoteGateway({...gatewayConfig,upstreamToken});
let room,closing=false;
async function close(){
 if(closing)return;closing=true;
 for(const s of [gateway,room])if(s){s.closeAllConnections();if(s.listening)await new Promise(r=>s.close(r));else s.close();}
}
try{
 // No callback subscription is advertised or forwarded by this gateway.
 room=serve({data,port:roomPort,mcp:{binding,token:upstreamToken,hosts:['no-callback.invalid'],revokeAfterUnbind:true}});
 await once(room,'listening');
 gateway.listen(config.port,'127.0.0.1');
 await once(gateway,'listening');
 console.log('栖间：127.0.0.1:'+roomPort+'；安全 MCP 网关：127.0.0.1:'+config.port);
 console.log('公网 HTTPS 入口需要另行授权并配置；此进程未开放外部端口。');
}catch(e){
 await close();console.error('启动失败：'+(e.code??'检查配置、绑定和端口'));process.exitCode=1;
}
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>void close());
