// Opt-in entry point for an already bound, private MCP connection.
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {serve} from '../server.mjs';

const [adapter,thread,agent,...hosts]=process.argv.slice(2);
if(!adapter||!thread||!agent||!hosts.length||hosts.some(h=>!/^[a-z0-9.-]+$/.test(h))){
 console.error('用法: node scripts/start-events.mjs <平台> <连接标识> <角色标识> <回调主机名> [...]');
 process.exit(2);
}
const data=resolve(process.env.ROOST_DATA||'data');
const binding={adapter,thread,agent};
const saved=JSON.parse(readFileSync(join(data,'room.json'),'utf8')).binding;
if(!Object.keys(binding).every(k=>binding[k]===saved?.[k]))throw Error('请先确认房间绑定，平台、连接标识、角色必须一致');
const identity=createHash('sha256').update(JSON.stringify(binding)).digest('hex').slice(0,24);
const file=join(data,'mcp-events-'+identity+'.token');
try{writeFileSync(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});}
catch(e){if(e.code!=='EEXIST')throw e;}
const token=readFileSync(file,'utf8').trim();
const server=serve({port:Number(process.env.ROOST_PORT||4196),data,mcp:{binding,hosts,token}});
server.on('listening',()=>console.log('栖间 MCP · http://127.0.0.1:'+server.address().port+'/mcp · 用 node bridge.mjs events 检查订阅 · 私有令牌文件 '+file));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{
 server.closeAllConnections();
 server.close();
});
