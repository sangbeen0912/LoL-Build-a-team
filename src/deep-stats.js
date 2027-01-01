import {average,sum} from './record-book.js';
import {LANES} from './domain.js';

export const dnaNames=['공격성','안정성','성장 집중도','교전 관여도','자원 효율성','팀 지원 성향','캐리력','저점 방어력'];
const ratio=(a,b)=>a!=null&&b>0?a/b:null;
const clamp=x=>Math.max(0,Math.min(100,x));
const mean=(rows,get)=>average(rows.map(get));
const fifth=rows=>Math.ceil(rows.length/5);
function features(p,side){
  const {r}=p;
  const part=label=>r.parts.find(v=>v.label===label)?.score;
  const kills=sum(side,'k'),gold=ratio(r.gold,sum(side,'gold'));
  const damage=side.every(t=>t.damageCheck!=='mismatch')?ratio(r.damage,sum(side,'damage')):null;
  const efficiency=ratio(damage,gold);
  const numbers=[
    average([ratio(r.k,kills),ratio(part('분당 피해량'),10),
      part('생존력')!=null?(10-part('생존력'))/10:null]),
    part('생존력'),
    part('성장력')==null?null:average([part('성장력')/10,gold]),
    average([kills?r.kp/100:null,ratio(r.assists,kills)]),
    r.excluded.includes('피해 효율')?null:efficiency,
    average([ratio(part('시야 장악'),10),ratio(part('군중 제어'),10),ratio(r.assists,kills)])
  ];
  return {...p,gold,damage,efficiency,numbers};
}
function vector(rows,refs){
  const axes=dnaNames.slice(0,6).map((_,i)=>mean(rows,x=>{
    const v=x.numbers[i],ref=refs.get(x.lane)[i];
    return v==null?null:v+ref?100*v/(v+ref):50;
  }));
  const shares=rows.map(x=>x.r.share).sort((a,b)=>a-b);
  const avg=average(shares);
  const dev=Math.sqrt(average(shares.map(x=>(x-avg)**2)));
  axes[1]=average([axes[1],clamp(100-150*dev)]);
  axes.push(mean(rows,x=>65*Number(x.r.share>=1.2)+35*Number(!!x.r.award)),
    clamp(50*average(shares.slice(0,fifth(rows)))));
  return axes;
}
export function deepStats(games,id,lane=''){
  const cards=new Map(),byLane=new Map(),plays=[];
  for(const g of games){
    for(const p of g.members){
      if(lane&&p.lane!==lane)continue;
      if(p.id===id)plays.push(p);
      if(!p.r)continue;
      const row=features(p,p.team==='blue'?g.rows.slice(0,5):g.rows.slice(5));
      for(const [map,key] of [[cards,p.id],[byLane,p.lane]]){
        if(!map.has(key))map.set(key,[]);
        map.get(key).push(row);
      }
    }
  }
  const sample=cards.get(id)||[],sorted=[...sample].sort((a,b)=>a.r.share-b.r.share);
  const known=plays.filter(p=>p.champ);
  const counts=new Map();
  for(const p of known)counts.set(p.champ,(counts.get(p.champ)||0)+1);
  const most=[...counts.keys()].sort((a,b)=>counts.get(b)-counts.get(a)).slice(0,3);
  const group=xs=>({n:xs.length,w:xs.filter(x=>x.won).length,share:mean(xs,x=>x.r?.share),
    analyzed:xs.filter(x=>x.r).length,awards:xs.filter(x=>x.r?.award).length});
  const efficiency=sample.filter(x=>x.efficiency!=null);
  const perMinute=key=>mean(sample,x=>x.r[key]!=null&&x.minutes>0?x.r[key]/x.minutes:null);
  const result={sample,most,main:group(known.filter(x=>most.includes(x.champ))),
    other:group(known.filter(x=>!most.includes(x.champ))),win:group(plays.filter(x=>x.won)),loss:group(plays.filter(x=>!x.won)),
    overall:group(sample),top:group(sorted.slice(-fifth(sample))),bottom:group(sorted.slice(0,fifth(sample))),
    gold:mean(efficiency,x=>x.gold),damage:mean(efficiency,x=>x.damage),efficiency:mean(efficiency,x=>x.efficiency),
    valid:efficiency.length,provisional:sample.filter(x=>x.r.provisional).length,
    kp:mean(sample,x=>x.r.kp),deaths:mean(sample,x=>x.r.d),taken:perMinute('taken'),
    blocked:perMinute('blocked'),cs:perMinute('cs'),gpm:perMinute('gold'),vision:perMinute('vision'),
    high:sample.filter(x=>x.r.share>=1.2).length};
  if(sample.length<5)return result;
  const refs=new Map([...byLane].map(([key,rows])=>[key,Array.from({length:6},(_,i)=>mean(rows,x=>x.numbers[i]))]));
  const axes=vector(sample,refs);
  const peers=[];
  for(const [key,rows] of cards){
    if(key===id||rows.length<5)continue;
    const v=vector(rows,refs);
    const distances=axes.flatMap((n,i)=>n==null||v[i]==null?[]:[Math.abs(n-v[i])]);
    if(distances.length>=5)peers.push({name:rows.at(-1).name,similarity:Math.round(100-average(distances))});
  }
  const best=axes.indexOf(Math.max(...axes.filter(Number.isFinite)));
  return {...result,axes,similar:peers.sort((a,b)=>b.similarity-a.similarity)[0],
    type:['공격 지향형','안정 지향형','성장 집중형','교전 합류형','고효율형','팀 지원형','캐리형','저점 방어형'][best]};
}

// Read-only projection from rating changes. A correction is never treated as a win.
export function tierFit(period,id,lane=''){
  if(period.off)return [];
  return LANES.filter(l=>!lane||l.id===lane).flatMap(l=>{
    const row=period.rows.get(id+'/'+l.id);
    if(!row?.games)return [];
    const series=row.series.slice(row.correctionIndex??0).slice(-11);
    const n=series.length-1;
    const trend=series.at(-1)-series[0];
    const estimate=n>=5?Math.max(100,row.score+Math.max(-100,Math.min(100,Math.round(trend/2)))):null;
    return [{lane:l.name,n,score:row.score,trend,estimate,trust:row.games+(row.inherited||0)}];
  });
}
