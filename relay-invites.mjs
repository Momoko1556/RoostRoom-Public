// Run on the relay host, never on a public web endpoint.
import {readFileSync} from 'node:fs';
const action=process.argv[2];
if(!['issue','list','cancel','revoke'].includes(action)||!process.env.ROOST_RELAY_ADMIN_FILE){
 console.error('Set ROOST_RELAY_ADMIN_FILE. Usage: node relay-invites.mjs issue [label] [hours] | list | cancel <id> | revoke <id>');process.exit(1);
}
const port=Number(process.env.ROOST_RELAY_ADMIN_PORT||4200);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid local admin port');
const token=readFileSync(process.env.ROOST_RELAY_ADMIN_FILE,'utf8').trim();
if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error('Invalid private admin credential');
const data=action==='issue'?{label:process.argv[3]??'',ttlMs:Number(process.argv[4]??24)*3600000}:action==='list'?{}:{id:process.argv[3]};
const response=await fetch('http://127.0.0.1:'+port+'/'+action,{method:'POST',redirect:'error',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(5000)});
const result=await response.json();if(!response.ok){console.error('操作未完成，请检查资格、名额或参数。');process.exitCode=1;}else console.log(JSON.stringify(result,null,2));

