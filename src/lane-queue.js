// The first two active preferred entries carry priority in the existing Firestore
// array. Read older single/multiple preference flags without changing saved tiers.
export function choices(player){
  const active=player.stats.filter(s=>!s.disabled);
  return [...active.filter(s=>s.preferred),...active.filter(s=>!s.preferred)].slice(0,2);
}
export function setChoices(player,primary,secondary){
  const active=player.stats.filter(s=>!s.disabled);
  const ordered=[];
  for(const lane of [primary,secondary,...choices(player).map(s=>s.lane)]){
    const s=active.find(s=>s.lane===lane);
    if(s&&!ordered.includes(s)&&ordered.length<2)ordered.push(s);
  }
  player.stats=[...ordered,...player.stats.filter(s=>!ordered.includes(s))]
    .map(s=>({...s,preferred:ordered.includes(s)}));
}
export const modes={
  ranked:['주·부라인 우선','주·부라인으로 먼저 편성해요. 빈자리만 자동 배정하고 점수 차이 50점 구간 안에서 선호와 보호를 고려해요.'],
  even:['밸런스 우선','필요한 최소 인원만 자동 배정하고 양 팀 총점 차이를 먼저 줄여요.'],
  main:['주라인 우선','자동 배정을 최소화한 뒤 주라인 인원을 최대화해요.'],
  strict:['자동 배정 금지','주·부라인으로만 편성해요. 자리가 부족하면 편성을 멈춰요.']
};
export const labels={primary:'주라인',secondary:'부라인',fill:'자동 배정'};
export function roleFor(player,lane){
  const [main,sub]=choices(player);
  return main?.lane===lane?'primary':sub?.lane===lane?'secondary':'fill';
}
export function available(player,lane,mode){
  const s=player.stats.find(s=>s.lane===lane);
  if(s?.disabled)return false;
  if(!Object.hasOwn(modes,mode))return !!s;
  return mode!=='strict'||roleFor(player,lane)!=='fill';
}
// Transfer is stronger between solo lanes and between the two bot positions.
const discounts=[
  [0,400,200,300,400],
  [350,0,300,400,300],
  [200,350,0,200,350],
  [350,450,250,0,200],
  [400,300,350,250,0]
];
export function estimate(player,lane,lanes,tiers,points){
  const active=choices(player);
  if(!active.length)return;
  const idx=l=>lanes.findIndex(x=>x.id===l);
  const from=stat=>points(stat)-discounts[idx(stat.lane)][idx(lane)];
  const score=active.length===1?from(active[0]):from(active[0])*.65+from(active[1])*.35;
  const n=Math.max(100,Math.round(score/100)*100);
  const index=n<3000?Math.min(27,n/100-1):Math.min(9,7+Math.floor((n-3000)/300));
  return {lane,preferred:false,estimated:true,tier:tiers[n<3000?Math.floor(index/4):index],
    division:n<3000?4-index%4:1,lp:n<3000?0:Math.min(3000,(n-3000-(index-7)*300)*2)};
}
export function protection(matches){
  const byPlayer=new Map();
  for(const m of matches.filter(m=>!m.deleted&&['blue','red'].includes(m.result)).sort((a,b)=>b.createdAt-a.createdAt)){
    for(const e of [...m.blue,...m.red]){
      const id=e.player.id;
      if(!byPlayer.has(id))byPlayer.set(id,[]);
      const games=byPlayer.get(id);
      if(games.length<5)games.push(e.stat.assignment==='fill');
    }
  }
  return Object.fromEntries([...byPlayer].map(([id,games])=>[id,{previous:games[0],recent:games.filter(Boolean).length}]));
}
export function laneCounts(blue,red){
  const all=[...blue,...red];
  const count=(side,k)=>side.filter(e=>e.stat.assignment===k).length;
  return {primary:count(all,'primary'),secondary:count(all,'secondary'),fill:count(all,'fill'),
    blueFill:count(blue,'fill'),redFill:count(red,'fill'),estimated:all.filter(e=>e.stat.estimated).length};
}
