import {profiles} from './data/evaluation-profiles.js';

// Relative importance before lane adjustments. Control and recovery are kit-specific.
// Name, combat, damage, growth, survival, participation, vision, efficiency, tanking, towers.
const styles={
  assassin:['후방 암살',32,21,15,12,11,4,7,0,0],
  reset:['연속 처치',31,23,16,10,13,4,5,0,0],
  roam:['로밍 · 기습',24,16,13,10,18,8,4,0,3],
  pick:['포착 · 연계',22,17,14,11,17,7,4,0,0],
  burst:['순간 폭딜',25,23,16,11,11,5,5,0,0],
  poke:['장거리 견제',19,27,17,12,10,5,6,0,2],
  siege:['공성',17,22,19,11,9,5,5,0,10],
  control:['지역 장악',18,19,16,10,15,6,4,0,0],
  burn:['광역 지속 피해',19,28,16,7,14,5,6,0,0],
  battleMage:['지속 교전',20,21,15,10,13,5,5,5,0],
  ambush:['한타 기습',21,18,13,10,17,9,4,2,0],
  scaling:['후반 성장',20,22,24,11,10,5,5,0,2],
  carry:['지속 화력',24,25,19,12,9,4,6,0,2],
  utilityADC:['전투 지원형 원딜',20,20,17,10,16,6,4,0,2],
  split:['스플릿 압박',17,16,23,12,5,4,4,0,16],
  duelist:['결투',24,21,20,12,8,4,5,0,5],
  dive:['돌진 · 교전',22,16,14,9,14,5,4,7,1],
  drain:['흡혈 · 전투 유지',20,17,14,10,10,4,4,11,2],
  juggernaut:['전방 압박',18,16,15,10,10,4,3,13,5],
  tank:['전선 유지',14,10,11,9,14,6,2,19,4],
  engage:['교전 개시',14,7,9,9,18,8,2,17,0],
  roamTank:['합류 · 진형 분리',16,10,11,9,17,8,2,15,0],
  guard:['아군 방어',12,6,8,10,21,10,1,16,0],
  hook:['포착 · 그랩',14,6,8,9,21,14,1,12,0],
  roamSupport:['기동 지원',13,6,7,11,23,17,1,5,0],
  enchanter:['아군 강화',11,3,7,12,27,20,0,0,0]
};
const kits=new Map(profiles.map(([id,style,cc,heal,damage,reason])=>
  [id,{style,cc,heal,damage,reason}]));
const front=new Set(['tank','engage','guard','hook','roamTank']);
const helpers=new Set(['roamSupport','enchanter']);
const control=['비중 제외','조건부 제어','단일 대상·연계','주요 교전 수단','광역·연속 제어'];
const healing=['비중 제외','보조 회복','지속 회복','핵심 회복'];
export function evaluationProfile(id,lane,defaults,targets){
  const kit=kits.get(id);
  if(!kit)return {name:'라인 기본',values:defaults,refs:targets};
  const {style,cc,heal,damage,reason}=kit;
  const [name,fight,deal,growth,survive,kp,vision,eff,tank,tower]=styles[style];
  const support=lane===4,jungle=lane===1;
  const protector=helpers.has(style)||front.has(style);
  const values=[fight,deal,growth,survive,kp,vision,eff,tank,[0,2,6,11,16][cc],tower,[0,1,3,5][heal]];
  const refs=targets.map(group=>group.slice());
  const scale=(j,n)=>{refs[j]=refs[j].map(x=>x*n)};
  // Expected output scales with the kit. A higher damage budget also raises
  // the damage-per-gold benchmark, without adding a second full damage weight.
  let damageFactor=damage/100;
  if(support){
    values[2]=values[9]=0;
    values[4]=Math.max(20,kp);
    values[5]=Math.max(20,vision);
    values[0]=Math.round(fight*.78);
    if(!protector){
      values[1]=Math.round(deal*.65);
      damageFactor*=1.3;
    }
    if(id==='Yuumi')scale(5,.8);
    if(id==='Pyke'){
      values[0]=24;values[7]=0;values[1]=11;
      refs[0]=[1.9,4,5.9];
    }
  }else if(jungle){
    values[4]=Math.max(kp,18);
    values[5]=Math.max(vision,10);
    values[9]=Math.min(tower,4);
    values[2]=Math.min(growth,14);
  }else if(lane===3){
    values[2]=Math.max(18,growth);
    values[3]+=2;
  }else if(lane===0&&tank){
    values[7]+=3;
  }
  if(id==='Yuumi'||id==='Soraka'){
    values[1]=values[6]=0;
  }
  if(id==='Karthus')values[3]=4;
  if(id==='Ziggs'&&!support)values[9]=12;
  if(id==='Sion'&&lane===0)values[9]=9;
  if(id==='Senna'&&support)values[1]=15;
  if(id==='Ivern'&&jungle)values[2]=7;
  if(style==='split'&&!jungle&&!support){
    scale(4,.8);
    scale(9,1.25);
  }
  if(protector&&id!=='Pyke'){
    // Supports should not need solo kills to meet their contribution target.
    const [kills,assists]=refs[0];
    const ratio=helpers.has(style) ? .55 : .72;
    refs[0]=[kills*ratio,assists+kills*(1-ratio),kills+assists];
    if(!support)scale(2,.9);
    scale(7,1.1);
  }
  if(style==='assassin'||style==='reset'){
    const [kills,assists]=refs[0];
    refs[0]=[kills*1.12,assists*.88,kills*1.12+assists*.88];
  }
  scale(1,damageFactor);
  scale(6,damageFactor);
  if(cc)refs[8]=[[0,.25,.55,.95,1.4][cc]*(support?1.15:1)];
  if(heal)refs[10]=[[0,110,240,390][heal]*(jungle?1.25:1)];
  const assistFocus=support&&protector&&id!=='Pyke'||id==='Ivern';
  return {name,reason,values,refs,assistFocus,control:control[cc],healing:healing[heal]};
}
