import {homedir} from 'node:os';
import {join} from 'node:path';
import {open,readdir,stat} from 'node:fs/promises';

// Codex Desktop writes UUIDv7 rollouts under the local creation date.
// Check adjacent dates too, for sessions created in another time zone.
async function locate(root,id){
 const created=parseInt(id.replaceAll('-','').slice(0,12),16);
 for(const offset of [0,-1,1]){
  const day=new Date(created+offset*86400000);
  if(!Number.isFinite(day.getTime()))return;
  const dir=join(root,...day.toISOString().slice(0,10).split('-'));
  let entries;
  try{entries=await readdir(dir,{withFileTypes:true});}
  catch(error){if(error.code==='ENOENT')continue;throw error;}
  const entry=entries.find(e=>e.isFile()&&e.name.startsWith('rollout-')&&e.name.endsWith('-'+id+'.jsonl'));
  if(entry)return join(dir,entry.name);
 }
}

// Only recognize a top-level lifecycle record, never text quoted in a message.
// Keep a bounded prefix even for multi-megabyte tool or image records.
const marker=/^\{"timestamp":"[^"]+",(?:"ordinal":\d+,)?"type":"event_msg","payload":\{"type":"(task_started|task_complete|turn_aborted|task_failed)"/;
async function scan(file,cursor,size){
 const handle=await open(file,'r');
 try{
  const buffer=Buffer.allocUnsafe(65536);
  while(cursor.offset<size){
   const {bytesRead}=await handle.read(buffer,0,Math.min(buffer.length,size-cursor.offset),cursor.offset);
   if(!bytesRead)throw Error('rollout changed');
   const part=buffer.subarray(0,bytesRead);
   let start=0;
   while(start<bytesRead){
    const lf=part.indexOf(10,start);
    const end=lf<0?bytesRead:lf;
    cursor.prefix+=part.toString('latin1',start,Math.min(end,start+256-cursor.prefix.length));
    if(lf<0)break;
    const kind=marker.exec(cursor.prefix)?.[1];
    if(kind)cursor.kind=kind;
    cursor.prefix='';
    start=end+1;
   }
   cursor.offset+=bytesRead;
  }
 }finally{await handle.close();}
}

export function createWorkReader(root=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'sessions')){
 let cursor;
 return async function read(thread,now=Date.now()){
  if(!thread||!/^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(thread)){
   cursor=null;return null;
  }
  try{
   if(cursor?.thread!==thread)cursor={thread};
   if(!cursor.file){
    if(now<cursor.retry)return null;
    cursor.retry=now+15000;
    cursor.file=await locate(root,thread);
    if(!cursor.file)return null;
   }
   const info=await stat(cursor.file);
   if(info.ino!==cursor.ino||info.size<cursor.offset)
    Object.assign(cursor,{ino:info.ino,offset:0,prefix:'',kind:null});
   if(info.size>cursor.offset)await scan(cursor.file,cursor,info.size);
   if(cursor.kind==='task_started'&&now-info.mtimeMs>300000)return 'unknown';
   return cursor.kind;
  }catch{
   cursor={thread,retry:now+15000};
   return null;
  }
 };
}

// Explicit bridge jobs keep their own heartbeat and completion semantics.
export function syncWork(s,kind,now){
 if(s.job?.source!=='desktop'&&s.job?.phase==='working'&&s.job.until>now)return;
 if(kind==='task_started'){
  s.job={source:'desktop',id:'desktop',phase:'working',label:'Agent 任务',until:now+45000};
 }else if(s.job?.source==='desktop'&&s.job.phase==='working'){
  if(!kind)return; // Keep the lease during brief read failures.
  s.job.phase=kind==='task_complete'?'finished':kind==='unknown'?'unknown':'failed';
 }
}
