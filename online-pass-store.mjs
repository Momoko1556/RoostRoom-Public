import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';

// Windows DPAPI CurrentUser: ciphertext is usable only by this OS account,
// and the encrypted record includes the original server and Agent binding.
// Do not fall back to a plaintext token on unsupported systems.
const entropy='RoostRoom Online Agent permission v1';
function dpapi(mode,input){
 const script="$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;"+
  "$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());"+
  "$e=[Text.Encoding]::UTF8.GetBytes('"+entropy+"');"+
  "$r=[Security.Cryptography.ProtectedData]::"+mode+"($b,$e,[Security.Cryptography.DataProtectionScope]::CurrentUser);"+
  "[Console]::Write([Convert]::ToBase64String($r));";
 const exe=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 const out=spawnSync(exe,['-NoProfile','-NonInteractive','-Command',script],{input:Buffer.from(input).toString('base64'),encoding:'utf8',timeout:8000,maxBuffer:32768,windowsHide:true});
 if(out.status!==0||out.error||!out.stdout?.trim()||!/^[A-Za-z0-9+/=]+$/.test(out.stdout.trim()))throw Error('本机加密通行证不可用。');
 return Buffer.from(out.stdout.trim(),'base64');
}
export function createOnlinePassStore({data,scope,platform=process.platform,protect=b=>dpapi('Protect',b),unprotect=b=>dpapi('Unprotect',b)}){
 if(platform!=='win32')return null;
 const file=join(data,'online-agent-pass-v1.dpapi');
 function clear(){try{unlinkSync(file)}catch(e){if(e.code!=='ENOENT')throw Error('本机通行证清除失败，请在星庭撤销旧许可。')}}
 return {
  load(){
   let cipher;try{cipher=readFileSync(file,'utf8');}catch(e){if(e.code==='ENOENT')return null;throw Error('本机通行证读取失败。')}
   try{
    if(cipher.length>20000||!/^[A-Za-z0-9+/=]+$/.test(cipher))throw Error('invalid ciphertext');
    const record=JSON.parse(unprotect(Buffer.from(cipher,'base64')).toString('utf8'));
    if(record.version!==1||record.scope!==scope||!record.grant)throw Error('invalid scope');
    return record.grant;
   }catch{clear();return null;}
  },
  save(grant){
   const cipher=protect(Buffer.from(JSON.stringify({version:1,scope,grant}),'utf8')).toString('base64');
   const tmp=file+'.'+randomBytes(6).toString('hex')+'.tmp';
   try{writeFileSync(tmp,cipher,{mode:0o600,flag:'wx'});renameSync(tmp,file);}
   catch{try{unlinkSync(tmp)}catch{}throw Error('本机加密通行证保存失败。');}
  },
  clear
 };
}