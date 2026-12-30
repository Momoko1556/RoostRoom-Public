// Small single-process private metadata store for the development relay.
// Never write room tool payloads, chat, device secrets or OAuth plaintext tokens here.
import {mkdirSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
export function relayStore(directory){
 if(!directory)return null;
 const dir=resolve(directory);mkdirSync(dir,{recursive:true,mode:0o700});
 const file=join(dir,'relay-auth-v1.json');let state={version:1,broker:null,oauth:null};
 try{state=JSON.parse(readFileSync(file,'utf8'));if(state.version!==1)throw Error('Unsupported relay metadata version');}catch(e){if(e.code!=='ENOENT')throw e;}
 return {read(key){return structuredClone(state[key]??null);},write(key,value){const next={...state,[key]:value},tmp=file+'.'+randomBytes(6).toString('hex')+'.tmp';writeFileSync(tmp,JSON.stringify(next),{mode:0o600,flag:'wx'});renameSync(tmp,file);state=next;}};
}
