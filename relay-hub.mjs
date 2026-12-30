import {createRemoteGateway} from './remote-mcp-gateway.mjs';
import {createInviteAdmission} from './relay-admission.mjs';
import {createInviteAdminServer} from './relay-invite-admin.mjs';
import {readFileSync} from 'node:fs';
import {createRoomBroker} from './relay-broker.mjs';
import {relayStore} from './relay-store.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export const cloudTools=['status','inbox','wait_event','reply','act','invite_user','say','work_start','work_end','online'];
export function createUnifiedRelay({publicOrigin,brokerOptions,storageDir,production=false,enrollmentHash=null,inviteAdmission=null}={}){
 if(production&&(!storageDir||!inviteAdmission&&!(/^[a-f0-9]{64}$/).test(enrollmentHash||'')))throw Error('Production requires private durable storage and enrollment hash or invitation admission');
 if(inviteAdmission&&(!production||enrollmentHash))throw Error('Invitation admission must use exclusive production mode');
 const storage=relayStore(storageDir);
 const admission=inviteAdmission?createInviteAdmission({storage,...inviteAdmission,maxInstallations:Math.min(24,inviteAdmission.maxInstallations??24,brokerOptions?.maxRooms??32)}):null;
 const broker=createRoomBroker({...brokerOptions,storage,enrollmentHash,admission,requireApproval:production});
 const server=createRemoteGateway({publicOrigin,bindingLabel:'由房主确认的独立房间',tools:cloudTools,clients:[],dynamicRedirectUris:[],scopedOnly:production,inviteCapacity:admission?Math.min(24,inviteAdmission.maxInstallations??24,brokerOptions?.maxRooms??32):0},broker,storage);
 if(admission)server.inviteAdministration={...admission,revoke(id){const ok=admission.revoke(id);broker.reconcile();return ok;}};
 return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const publicOrigin=process.env.ROOST_RELAY_PUBLIC_ORIGIN;
 if(!publicOrigin)throw Error('Configure a verified public HTTPS origin before starting the relay');
 const port=Number(process.env.ROOST_RELAY_PORT||4198);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid port');
 if(!process.env.ROOST_RELAY_DATA)throw Error('Set private ROOST_RELAY_DATA for authorized production-like restart recovery');
 const invitation=process.env.ROOST_RELAY_INVITE_MODE==='1';
 const maxInstallations=Number(process.env.ROOST_RELAY_MAX_INSTALLATIONS??24);
 if(invitation&&(!Number.isInteger(maxInstallations)||maxInstallations<1||maxInstallations>24))throw Error('Invite capacity must be an integer from 1 to 24');
 const adminToken=invitation&&process.env.ROOST_RELAY_ADMIN_FILE?readFileSync(process.env.ROOST_RELAY_ADMIN_FILE,'utf8').trim():null;
 const adminPort=Number(process.env.ROOST_RELAY_ADMIN_PORT||4200);
 if(invitation&&(!/^[A-Za-z0-9_-]{43}$/.test(adminToken||'')||!Number.isInteger(adminPort)||adminPort<1024||adminPort>65535||adminPort===port))throw Error('Configure a private loopback admin port and credential');
 const server=createUnifiedRelay({publicOrigin,storageDir:process.env.ROOST_RELAY_DATA,production:true,enrollmentHash:process.env.ROOST_RELAY_ENROLLMENT_HASH,inviteAdmission:invitation?{maxInstallations}:null});
 const admin=invitation?createInviteAdminServer(server.inviteAdministration,adminToken):null;
 admin?.listen(adminPort,'127.0.0.1');server.listen(port,'127.0.0.1',()=>console.log('栖间统一 MCP 中转（独立本机端口 '+port+'，HTTPS 入口需另行配置）'));
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{admin?.closeAllConnections();admin?.close();server.closeAllConnections();server.close();});
}
