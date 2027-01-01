// Public list addresses only. No login, article content, private repo or medical package.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const feeds = [
  ['internal','https://www.mp.pl/interna/aktualnosci/aktualizacje-podrecznika'],
  ['cardio','https://kardiologia.mp.pl/'],
  ['sugar','https://diabetologia.mp.pl/'],
  ['kidney','https://www.mp.pl/nefrologia/'],
  ['lung','https://www.mp.pl/pulmonologia/'],
  ['portal','https://www.mp.pl/']
];
const path = new URL('mobile.dat',import.meta.url);
const bytes = text=>new TextEncoder().encode(text);
const aad=bytes('medico-mp-list/1');
export async function pack(data,key) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,bytes(JSON.stringify(data)));
  return Buffer.concat([iv,new Uint8Array(body)]);
}
export async function unpack(blob,key) {
  const body=await crypto.subtle.decrypt({name:'AES-GCM',iv:blob.subarray(0,12),additionalData:aad},key,blob.subarray(12));
  return JSON.parse(new TextDecoder().decode(body));
}
export function collect(old,load,now){
  const diff=[];
  const sections=feeds.map(([key,base])=>{
    const prev=old?.sections.find(s=>s.key===key);
    const cached=prev?.items||[];
    try {
      const html=load(base), found=new Map();
      for(const match of html.matchAll(/\bhref\s*=\s*["']([^"'<>\s]{1,390})["']/gi)){
        const url=match[1].startsWith('/')?new URL(base).origin+match[1]:match[1];
        const valid=url.match(/^https:\/\/(?:www|diabetologia|kardiologia)\.mp\.pl\/[a-z0-9/_-]+\/(\d{5,8}),[a-z0-9_-]+\/?$/i);
        if(!valid||!url.startsWith(base)||found.has(valid[1]))continue;
        const id=valid[1], prior=cached.find(item=>item.id===id);
        found.set(id,{id,url,first:prior?.first||now});
        if(found.size>=32)break;
      }
      if(!found.size)throw Error('empty');
      const fresh=[...found.values()];
      const changes=[];
      if(prev?.success)for(const entry of fresh){
        const seen=cached.find(x=>x.id===entry.id);
        if(seen?.url!==entry.url)changes.push({...entry,change:seen?'Zmieniony adres':'Nowy na liście'});
      }
      for(const item of changes)diff.push({key,url:item.url,change:item.change});
      return {key,success:now,ok:true,baseline:!prev?.success,items:[...fresh,...cached.filter(x=>!found.has(x.id))].slice(0,60),changes};
    } catch {
      return {key,success:prev?.success||null,ok:false,baseline:false,items:cached,changes:[]};
    }
  });
  const count=sections.filter(x=>x.ok).length;
  return {version:1,checked:now,lastFull:count===feeds.length?now:old?.lastFull||null,sections,
    history:[{at:now,count,diff,baseline:!old},...(old?.history||[])].slice(0,16)};
}
export function due(now){
  const date=new Date(now);
  const start=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()-date.getUTCDay(),5,17);
  return start>+date?start-604800000:start;
}
async function run(){
  const raw=Buffer.from(process.env.MP_MOBILE_V1||'','base64');
  if(raw.length!==32)throw Error('Missing mobile update configuration');
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const old=existsSync(path)?await unpack(readFileSync(path),key):null;
  const now=new Date().toISOString();
  if(process.env.RETRY==='true'&&old?.lastFull&&Date.parse(old.lastFull)>=due(now)){
    console.log('Current week already complete');return;
  }
  const data=collect(old,url=>execFileSync('curl',['--silent','--fail','--max-time','20','--max-filesize','2500000','--proto','=https',url],
    {encoding:'utf8',maxBuffer:2600000,env:{PATH:process.env.PATH}}),now);
  const out=await pack(data,key);
  if(out.length>2000000 || (await unpack(out,key)).checked!==now)throw Error('Invalid update');
  writeFileSync(path,out);
  console.log('Sources refreshed:',data.history[0].count,'of',feeds.length,'; new or changed links:',data.history[0].diff.length);
  if(data.history[0].count!==feeds.length)process.exitCode=2;
}
if(process.argv[1]===fileURLToPath(import.meta.url))await run();
