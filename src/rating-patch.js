// Scope the release adjustment to one pre-existing workspace and two unique
// roster identities. Do not ship a plaintext roster with the site.
// Freeze qualifying lanes from the season 1 export. Do not cap future promotions.
const upperAt=Date.parse('2026-12-19T11:10:06.590Z');
const upperLanes=new Map([
  ['c4d591059dabd7517aba319c27d403bf391eff300e82b64ee57cbe04134c01c1','adc'],
  ['a8c4423078ee7f63d409eba3ab1b7989f5ab849b6b7a9408ae2c333547cf4931','top']
]);

const at=Date.parse('2026-12-19T01:46:00+09:00');
const groupTag='ed06da85c76fa20d4f8b7939b6a57ca5f3e190f768070d7657d2786bc09cd90d';
const targets=[
  {tag:'ec50fdb7c36a991d41655f2631f163661307b1c23f526e9562934cdaba74f5cc',lane:'mid',score:2500},
  {tag:'172249dae14814605ecc97a11c8d4b0c7785039b82876396df8c555238d27e8b',lane:'adc',score:2800}
];

async function tag(value){
  const bytes=new TextEncoder().encode(value.normalize('NFC').trim());
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}

export async function releaseCorrections(group,players,matches){
  if(!group?.name||!(group.createdAt<at)||!players.length)return [];
  if(await tag(group.name.replace(/\s/g,''))!==groupTag)return [];
  const prior=await initialCorrections(players,matches);
  if(group.seasonEvents?.some(event=>event.at<=upperAt))return prior;
  const result=[...prior];
  for(const [id,key] of await Promise.all(players.map(async p=>[p.id,await tag(p.id)]))){
    const lane=upperLanes.get(key);
    if(lane)result.push({id,lane,at:upperAt,score:2800});
  }
  return result;
}

async function initialCorrections(players,matches){
  const names=new Map();
  function remember(p){
    if(!p?.id||typeof p.name!=='string')return;
    const name=p.name.trim().normalize('NFC');
    if(!names.has(name))names.set(name,new Set());
    names.get(name).add(p.id);
  }
  for(const m of matches){
    if(m.createdAt>=at)continue;
    for(const side of [m.blue,m.red])for(const entry of side)remember(entry.player);
  }
  for(const p of players)if(p.updatedAt<=at)remember(p);
  const idsByTag=new Map(await Promise.all([...names].map(async ([name,ids])=>[await tag(name),ids])));
  const result=[];
  for(const {tag:key,lane,score} of targets){
    const ids=idsByTag.get(key);
    if(ids?.size!==1)return [];
    const [id]=ids;
    if(!players.some(p=>p.id===id)||result.some(c=>c.id===id))return [];
    result.push({id,lane,at,score});
  }
  return result;
}
