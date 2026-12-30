import {readFileSync,writeFileSync} from 'node:fs';

const page=new URL('../public/index.html',import.meta.url);
const guide=readFileSync(new URL('../AGENT-SETUP.md',import.meta.url),'utf8')
 .replaceAll('\r\n','\n').replaceAll('&','&amp;').replaceAll('<','&lt;');
const html=readFileSync(page,'utf8');
const target=/(<textarea [^>]*id="agent-text">)[\s\S]*?<\/textarea>/;
if(!target.test(html))throw Error('未找到接入提示文本框');
const result=html.replace(target,(_,tag)=>tag+guide+'</textarea>');
if(process.argv.includes('--check')){
 if(result.replaceAll('\r\n','\n')!==html.replaceAll('\r\n','\n'))throw Error('请运行 node scripts/sync-agent-guide.mjs 同步接入提示');
}else writeFileSync(page,result);
