import {championById} from './champions.js';

export const modelVersion=3;
const labels=['전투 성과','분당 피해량','성장력','생존력','킬 관여율','시야 장악','피해 효율','탱킹','군중 제어','포탑 파괴','회복'];
const units=['10분당 킬 · 도움 · 합계','분당 챔피언 피해량','분당 골드 · 분당 CS','10분당 데스 (낮을수록 유리)','우리 팀 킬 중 참여 비율','분당 시야 점수 · 설치 · 제거','1,000골드당 피해량','데스당 받은 피해(최소 1데스) · 분당 피해 감소','분당 군중 제어','30분당 포탑 파괴','분당 회복량 (자가 회복 포함)'];
// Damage per gold shares the damage budget. Deaths only directly penalize survival.
const weights=[
  [20,12,15,10,10,5,3,11,7,5,2],
  [20,12,10,10,20,10,3,4,5,5,1],
  [25,20,20,10,10,5,5,0,4,0,1],
  [25,24,20,10,10,5,6,0,0,0,0],
  [15,4,0,10,25,20,1,7,15,0,3]
];
const targets=[
  [[1.8,2.6,4.4],[610],[395,6.5],[1.8],[45],[.62,.23,.08],[1600],[4700,930],[.8],[1.2],[260]],
  [[2,3.6,5.6],[540],[390,5.7],[1.7],[60],[.95,.25,.20],[1400],[4600,730],[.8],[1],[350]],
  [[2.3,2.6,4.9],[650],[410,7],[1.6],[52],[.7,.26,.1],[1600],[3900,500],[.72],[1],[200]],
  [[2.4,2.6,5],[700],[435,7.5],[1.6],[54],[.65,.24,.1],[1650],[3700,450],[.45],[1],[160]],
  [[.8,5,5.8],[330],[280,1],[2],[65],[2.45,1.05,.32],[1150],[4300,960],[1.5],[.4],[200]]
];
const roles={
  Tank:['탱커',[0,-6,-3,0,0,0,-2,7,4,0,0]],
  Fighter:['전사',[0,2,1,1,-1,0,0,-2,-2,0,1]],
  Assassin:['암살자',[4,2,-2,0,0,0,0,-2,-2,0,0]],
  Mage:['마법사',[0,1,0,-1,0,0,0,-3,3,0,0]],
  Marksman:['원거리 딜러',[0,1,1,0,-1,0,0,-1,0,0,0]],
  Support:['유틸 서포터',[0,-2,0,0,2,3,-1,-5,2,0,1]]
};
function roleWeights(lane,champ){
  const tags=(championById.get(champ)?.roles||[]).filter(k=>Object.hasOwn(roles,k));
  if(lane===4&&tags.includes('Tank'))return {name:'탱커 서포터',values:[15,3,0,10,22,20,1,12,16,0,1]};
  const active=lane===4&&tags[0]==='Support'?['Support']:tags;
  const name=active.map(k=>roles[k][0]).join(' · ')||'라인 기본';
  const values=weights[lane].map((v,j)=>{
    if(lane===4&&j===2)return 0;
    const delta=active.reduce((n,k,i)=>n+roles[k][1][j]*(active.length===1?1:i ? .25 : .75),0);
    return Math.max(0,v+delta);
  });
  return {name,values};
}
const clamp=(x,low,high)=>Math.max(low,Math.min(high,x));
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
export const grade=n=>n>=9.5?'SSS':n>=9?'S+':n>=8.5?'S':n>=7.5?'A':n>=6.5?'B':n>=5.5?'C':n>=4.5?'D':n>=3?'E':'F';
export const blend=n=>n>=100? .6:n>=60? .4:n>=30? .2:0;
const levels=['부진','아쉬움','준수','우수','캐리','압도적인 캐리'];
const optional=['damage','vision','cc','heal','taken','blocked','wards','clears','towers'];
function evaluate(r,lane,total){
  const [min,sec]=(r.time||'').split(':').map(Number);
  const minutes=min+sec/60;
  const rate=(v,m=1)=>minutes>0&&v!=null?v*m/minutes:null;
  const kp=total?Math.min(100,100*(r.k+r.assists)/total):0;
  const lowDamage=rate(r.damage)!=null&&rate(r.damage)<(lane===4?50:120);
  const warning=r.damageCheck==='mismatch'?'피해 합계 불일치':lowDamage?'낮은 분당 피해량':
    rate(r.damage)>3500?'높은 분당 피해량':r.k+r.assists>total?'팀 킬 합계 초과':'';
  const filled=optional.filter(k=>r[k]!=null).length;
  const confidence=warning?'확인 필요':!(minutes>0)||!filled?'낮음':
    filled===9&&r.damageCheck==='verified'?'매우 높음':
    filled>=6&&r.damage!=null&&r.vision!=null?'높음':'보통';
  const role=roleWeights(lane,r.champ);
  const groups=[
    [rate(r.k,10),rate(r.assists,10),rate(r.k+r.assists,10)],[rate(r.damage)],
    [rate(r.gold),rate(r.cs)],[rate(r.d,10)],[kp],[rate(r.vision),rate(r.wards),rate(r.clears)],
    [r.gold&&r.damage!=null?1000*r.damage/r.gold:null],
    [r.taken==null?null:r.taken/Math.max(1,r.d),rate(r.blocked)],
    [rate(r.cc)],[rate(r.towers,30)],[rate(r.heal)]
  ];
  const parts=[];
  for(const [j,group] of groups.entries()){
    const weight=role.values[j],refs=targets[lane][j];
    if(!weight)continue;
    const values=group.flatMap((v,k)=>{
      if(v==null)return [];
      const ratio=v/refs[k];
      const points=j===3?10-4.5*ratio:j===0||j===9||j===7||j===10?5.5*Math.log2(1+ratio):5.5*ratio;
      return [clamp(points,0,10)];
    });
    if(values.length)parts.push({label:labels[j],unit:units[j],weight,actual:group,refs,score:mean(values)});
  }
  if(!(minutes>0)){
    const kda=(r.k+r.assists)/Math.max(1,r.d);
    parts.push({label:'KDA',unit:'시간 미기록 시 전투 성과 대체',weight:role.values[0],actual:[kda],refs:[3],
      score:clamp(5.5*Math.log2(1+kda/3),0,10)});
  }
  const used=parts.reduce((n,p)=>n+p.weight,0);
  for(const part of parts)part.weight=100*part.weight/used;
  const base=clamp(parts.reduce((n,p)=>n+p.weight*p.score/100,0),0,10);
  return {base,lowDamage,warning,confidence,filled,provisional:!!warning||confidence==='낮음',
    hasTime:minutes>0,kp:Math.round(kp),parts,role:role.name};
}
function assess(rows){
  const kills=[0,5].map(start=>rows.slice(start,start+5).reduce((n,p)=>n+p.k,0));
  return rows.map((r,i)=>evaluate(r,i%5,kills[i<5?0:1]));
}
// Snapshot a bounded window per lane. Only prior, usable games can enter it.
const empty={count:0,mix:0,refs:[[],[],[],[],[]]};
export function historyModel(){
  let count=0;
  const refs=empty.refs.map(()=>[]);
  return {
    snapshot(){return {count,mix:blend(count),refs:refs.map(pool=>pool.slice())}},
    add(rows){
      if(rows.length!==10)return;
      count++;
      assess(rows).forEach((r,i)=>{
        if(r.provisional||r.filled<4)return;
        const pool=refs[i%5];
        pool.push({champ:rows[i].champ,base:r.base});
        if(pool.length>240)pool.shift();
      });
    }
  };
}
// Piecewise interpolation keeps grade and contribution thresholds explicit.
// The prior is an estimate, not a population statistic.
function interpolate(x,knots){
  for(let i=1;i<knots.length;i++){
    const [x1,y1]=knots[i],[x0,y0]=knots[i-1];
    if(x<=x1)return y0+(x-x0)*(y1-y0)/(x1-x0);
  }
  return knots.at(-1)[1];
}
const priorCurve=[[0,0],[2.8,10],[4.3,30],[5.5,50],[6,65],[6.6,80],[7.2,90],[7.7,95],[8.6,99],[10,100]];
const scale=[[0,0],[10,3],[30,4.5],[50,5.5],[65,6.5],[80,7.5],[90,8.5],[95,9],[99,9.5],[100,10]];
const shares=[[0,0],[4.5,.8],[5.5,1],[6.5,1.2],[7.5,1.5],[9.5,2],[10,2.25]];
function percentile(pool,base){
  return 100*mean(pool.map(r=>r.base===base? .5:Number(r.base<base)));
}
export function performance(rows,context=empty){
  return assess(rows).map((result,i)=>{
    const pool=context.refs[i%5],champ=rows[i].champ;
    const same=champ?pool.filter(v=>v.champ===champ):[];
    const mix=pool.length>=20?context.mix:0;
    const champMix=same.length>=5?Math.min(.65,same.length/(same.length+15)):0;
    let pct=interpolate(result.base,priorCurve);
    if(mix){
      const lane=percentile(pool,result.base);
      const reference=champMix?lane*(1-champMix)+champMix*percentile(same,result.base):lane;
      pct=pct*(1-mix)+mix*reference;
    }
    const raw=interpolate(pct,scale),score=Math.round(raw*10)/10;
    const share=Math.round(interpolate(score,shares)*100)/100;
    return {...result,raw,score,grade:grade(score),share,
      contribution:levels[[.8,1,1.2,1.5,2].filter(x=>share>=x).length],
      top:Math.max(1,Math.round(100-pct)),laneSamples:pool.length,champSamples:same.length,
      version:modelVersion,prior:context.count,mix,champMix:mix?champMix:0};
  });
}
