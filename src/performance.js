import {championById} from './champions.js';

export const modelVersion=2;
const labels=['KDA','분당 피해량','성장력','생존력','킬 관여율','시야 장악','피해 효율','탱킹','군중 제어','포탑 파괴'];
const units=['킬과 도움 ÷ 데스(최소 1)','분당 챔피언 피해량','분당 골드 · 분당 CS','10분당 데스 (낮을수록 유리)','우리 팀 킬 중 참여 비율','분당 시야 점수 · 설치 · 제거','1,000골드당 피해량','분당 받은 피해 · 피해 감소','분당 군중 제어','30분당 포탑 파괴'];
const weights=[
  [15,20,15,10,10,5,5,10,5,5],
  [15,15,10,10,20,10,5,5,5,5],
  [15,25,20,10,10,5,10,0,5,0],
  [15,30,20,10,10,5,10,0,0,0],
  [10,5,0,10,25,25,5,5,15,0]
];
// Design targets for a 5.0, not population estimates. Every component is per player.
const targets=[
  [[2.5],[610],[395,6.5],[1.8],[45],[.62,.23,.08],[1600],[850,930],[.8],[1.2]],
  [[3],[540],[390,5.7],[1.7],[60],[.95,.25,.20],[1400],[790,730],[.8],[1]],
  [[3],[650],[410,7],[1.6],[52],[.7,.26,.1],[1600],[620,500],[.72],[1]],
  [[3],[700],[435,7.5],[1.6],[54],[.65,.24,.1],[1650],[590,450],[.45],[1]],
  [[3.2],[330],[280,1],[2],[65],[2.45,1.05,.32],[1150],[860,960],[1.5],[.4]]
];
const roles={
  Tank:['탱커',[0,-9,-4,0,0,0,-3,10,6,0]],
  Fighter:['전사',[0,4,3,2,-2,0,0,-4,-3,0]],
  Assassin:['암살자',[5,3,-3,0,0,0,4,-5,-4,0]],
  Mage:['마법사',[0,3,0,-2,-2,0,2,-5,4,0]],
  Marksman:['원거리 딜러',[0,4,2,1,-2,0,1,-4,-2,0]],
  Support:['유틸 서포터',[0,-3,-3,1,5,5,-2,-5,2,0]]
};
function roleWeights(lane,champ){
  const tags=(championById.get(champ)?.roles||[]).filter(k=>Object.hasOwn(roles,k));
  const tankSupport=lane===4&&tags.includes('Tank');
  const utility=lane===4&&!tankSupport&&tags.includes('Support')&&tags[0]==='Support';
  const active=tankSupport?['Tank']:utility?['Support']:tags;
  const name=tankSupport?'탱커 서포터':active.map(k=>roles[k][0]).join(' · ')||'라인 기본';
  const values=weights[lane].map((v,j)=>{
    if(tankSupport)return [10,3,0,10,23,20,2,14,18,0][j];
    if(lane===4&&j===2)return 0;
    const delta=active.reduce((n,k,i)=>n+roles[k][1][j]*(active.length===1?1:i ? .25 : .75),0);
    return Math.max(0,v+delta);
  });
  return {name,values};
}
function metrics(rows){
  return rows.map((r,i)=>{
    const minutes=/^\d{1,3}:[0-5]\d$/.test(r.time)?r.time.split(':').reduce((n,x,j)=>n+Number(x)/(j?60:1),0):0;
    const rate=(v,m=1)=>minutes>0&&v!=null?v*m/minutes:null;
    const start=i<5?0:5,total=rows.slice(start,start+5).reduce((n,p)=>n+p.k,0);
    const kp=total?Math.min(100,100*(r.k+r.assists)/total):0;
    return [[(r.k+r.assists)/Math.max(1,r.d)],[rate(r.damage)],[rate(r.gold),rate(r.cs)],[rate(r.d,10)],[kp],
      [rate(r.vision),rate(r.wards),rate(r.clears)],[r.gold&&r.damage!=null?1000*r.damage/r.gold:null],
      [rate(r.taken),rate(r.blocked)],[rate(r.cc)],[rate(r.towers,30)]];
  });
}
const clamp=(x,low,high)=>Math.max(low,Math.min(high,x));
export const grade=n=>n>=10?'SSS':n>=9?'S+':n>=8?'S':n>=7?'A':n>=6?'B':n>=5?'C':n>=4?'D':n>=3?'E':'F';
export const blend=n=>n>=100 ? .6 : n>=60 ? .4 : n>=30 ? .2 : 0;
export function historyModel(){
  let count=0;
  const data=targets.map(l=>l.map(group=>group.map(()=>({sum:0,n:0}))));
  return {
    snapshot(){
      const mix=blend(count);
      const refs=mix?targets.map((l,i)=>l.map((group,j)=>group.map((base,k)=>{
        const {sum,n}=data[i][j][k];
        // Require adequate coverage and bound the effect of rare/OCR outliers.
        return n>=20?base*(1-mix)+mix*clamp(sum/n,base*.5,base*1.5):base;
      }))):targets;
      return {count,mix,refs};
    },
    add(rows){
      if(rows.length!==10)return;
      count++;
      metrics(rows).forEach((l,i)=>l.forEach((group,j)=>group.forEach((v,k)=>{
        if(v==null)return;
        const cell=data[i%5][j][k];
        cell.n++;cell.sum+=Math.min(v,targets[i%5][j][k]*3);
      })));
    }
  };
}
export function performance(rows,context={count:0,mix:0,refs:targets}){
  return metrics(rows).map((groups,i)=>{
    const lane=i%5,r=rows[i],role=roleWeights(lane,r.champ);
    const lowDamage=groups[1][0]!=null&&groups[1][0]<(lane===4?50:120);
    const parts=[];
    for(const [j,group] of groups.entries()){
      const weight=role.values[j];
      if(!weight)continue;
      const refs=context.refs[lane][j];
      const values=group.flatMap((v,k)=>{
        if(v==null)return [];
        const ratio=v/refs[k];
        // Saturate high KDA and tower spikes. Death frequency is inverse.
        const points=j===3?10-5*ratio:j===0||j===9?5*Math.log2(1+ratio):5*ratio;
        return [clamp(points,0,10)];
      });
      if(values.length)parts.push({label:labels[j],unit:units[j],weight,actual:group,refs,score:values.reduce((a,b)=>a+b,0)/values.length});
    }
    const used=parts.reduce((n,p)=>n+p.weight,0);
    const raw=clamp(parts.reduce((n,p)=>n+p.weight*p.score,0)/used,0,10);
    for(const part of parts)part.weight=100*part.weight/used;
    const score=Math.round(raw*10)/10;
    return {raw,score,lowDamage,hasTime:groups[3][0]!=null,grade:grade(score),kp:Math.round(groups[4][0]),parts,role:role.name,
      version:modelVersion,prior:context.count,mix:context.mix};
  });
}
