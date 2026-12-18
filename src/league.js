import {points,TIERS,LANES,buildTeams} from './domain.js';

export const dayKey=t=>new Date(t+32400000).toISOString().slice(0,10);
export function divisions(events=[]){
  const periods=[{name:'시즌 1',start:0,carry:0}];
  for(const e of events){
    periods.at(-1).end=e.at;
    const name=e.name?.replace(/\s/g,'')==='시즌1'?e.name+' (별도 시즌)':e.name;
    periods.push({name:name||'비시즌 '+(periods.length/2),start:e.at,carry:e.carry,off:!e.name});
  }
  return periods;
}
export function tierName(n){
  if(n>=3000)return TIERS[Math.min(9,7+Math.floor((n-3000)/300))];
  const i=Math.max(0,Math.min(27,Math.floor(n/100)-1));
  return TIERS[Math.floor(i/4)]+' '+(4-i%4);
}
// Results use the game's ordinal. Team building uses completed games only.
export function ratingBand(games){
  if(games===0)return {weight:0,base:50};
  if(games<=5)return {weight:40,base:50};
  if(games<=10)return {weight:60,base:40};
  if(games<=20)return {weight:80,base:30};
  return {weight:90,base:25};
}

export function appliedWeight(period,id,lane,setting='auto'){
  if(period.off)return 0;
  const key=id+'/'+lane,row=period.rows.get(key);
  if(!row&&period.adjustments?.has(key))return setting==='auto'?ratingBand(1).weight:setting;
  if(!row&&!period.base.get(key))return 0;
  return setting==='auto'?ratingBand(row?.games||0).weight:setting;
}

const duoLanes={
  top:['jungle'], jungle:['top','mid'], mid:['jungle'], adc:['support'], support:['adc']
};

function recordPair(map,other,won){
  const pair=map.get(other.id)||{id:other.id,games:0,wins:0};
  pair.name=other.name;
  pair.games++;
  pair.wins+=Number(won);
  map.set(other.id,pair);
}

// Corrections are replayed between matches. They never create a game or edit its outcome.
export function computeLeague(matches,events=[],corrections=[]){
  const periods=divisions(events),changes=new Map();
  const ordered=matches.filter(m=>!m.deleted).sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id));
  let previous=new Map(),cursor=0;
  for(const period of periods){
    const rows=new Map(),records=[],base=new Map();
    for(const [id,r] of previous)base.set(id,r.offset*period.carry/100);
    if(!period.off)previous=new Map();
    const pending=corrections.filter(c=>!period.off&&c.at>=period.start&&c.at<(period.end??Infinity))
      .sort((a,b)=>a.at-b.at);
    const adjustments=new Map();
    function applyThrough(time){
      while(pending.length&&pending[0].at<=time){
        const c=pending.shift(),key=c.id+'/'+c.lane,row=rows.get(key);
        adjustments.set(key,c.score);
        if(row){
          row.score=c.score;
          row.offset=c.score-row.raw;
          row.correctionIndex=row.series.length;
          row.series.push(c.score);
        }
      }
    }
    while(cursor<ordered.length && ordered[cursor].createdAt<(period.end??Infinity)){
      const m=ordered[cursor++];
      applyThrough(m.createdAt);
      records.push(m);
      if(!['blue','red'].includes(m.result))continue;
      const sides=['blue','red'].map(color=>m[color].map((p,i)=>{
        const lane=LANES[i].id,id=p.player.id,key=id+'/'+lane;
        if(!rows.has(key)){
          const raw=points({...p.stat,adjusted:undefined});
          const initial=adjustments.get(key)??(raw+Math.round(base.get(key)||0));
          rows.set(key,{id,lane,name:p.player.name,initial,raw,score:initial,wins:0,games:0,series:[initial],duos:new Map(duoLanes[lane].map(role=>[role,new Map()])),foes:new Map(),picks:new Map()});
        }
        const row=rows.get(key);
        row.name=p.player.name;
        return row;
      }));
      const totals=sides.map(team=>team.reduce((s,r)=>s+r.score,0));
      const winner=m.result==='blue'?0:1;
      const difficulty=Math.round(10*Math.tanh((totals[1-winner]-totals[winner])/1000));
      const delta=new Map();
      sides.forEach((team,i)=>team.forEach((r,position)=>{
        const gain=period.off?0:ratingBand(r.games+1).base+difficulty;
        const won=i===winner,d=won?gain:-gain;
        r.games++;r.wins+=Number(won);r.score+=d;r.offset=r.score-r.raw;
        r.series.push(r.score);
        delta.set(r.id,d);
        const pick=m.championPicks?.[r.id];
        if(pick)r.picks.set(pick,(r.picks.get(pick)||0)+1);
        // Confirmed lineup order is the lane assignment, even after a roster edit.
        recordPair(r.foes,sides[1-i][position],won);
        for(const [role,partners] of r.duos){
          recordPair(partners,team.find(other=>other.lane===role),won);
        }
        if(!period.off)previous.set(r.id+'/'+r.lane,r);
      }));
      if(!period.off)changes.set(m.id,delta);
    }
    applyThrough(Infinity);
    Object.assign(period,{rows,records,base,adjustments});
  }
  return {periods,changes};
}
export function currentRating(period,playerId,stat){
  const key=playerId+'/'+stat.lane,row=period.rows.get(key);
  const raw=points({...stat,adjusted:undefined});
  const carry=Math.round(period.base.get(key)||0);
  const score=period.off?raw:row?.score??period.adjustments?.get(key)??raw+carry;
  return {score,tier:tierName(score),games:row?.games||0,carry};
}
export function rated(players,period,setting='auto'){
  return players.map(p=>({...p,stats:p.stats.map(s=>{
    const {adjusted,...raw}=s;
    const weight=appliedWeight(period,p.id,s.lane,setting);
    if(!weight)return raw;
    const rating=currentRating(period,p.id,raw).score;
    return {...raw,adjusted:Math.round((points(raw)*(100-weight)+rating*weight)*2/100)/2};
  })}));
}
export function earnedTitles(player,definitions=[]){
  return definitions.filter(item=>item.unlocked(player)).map(item=>item.name);
}
function mergePairs(target,source){
  for(const [id,v] of source){
    const old=target.get(id);
    target.set(id,{...v,games:v.games+(old?.games||0),wins:v.wins+(old?.wins||0)});
  }
}
export function standings(period,lane){
  const list=new Map();
  for(const r of period.rows.values()){
    if(lane && r.lane!==lane)continue;
    if(!list.has(r.id))list.set(r.id,{id:r.id,name:r.name,games:0,wins:0,total:0,lanes:[],mates:new Map(),foes:new Map(),picks:new Map()});
    const p=list.get(r.id);
    p.games+=r.games;p.wins+=r.wins;p.total+=r.games*r.score;p.lanes.push(r);
    mergePairs(p.foes,r.foes);
    for(const partners of r.duos.values())mergePairs(p.mates,partners);
    for(const [id,n] of r.picks)p.picks.set(id,n+(p.picks.get(id)||0));
  }
  return [...list.values()].map(p=>{
    p.score=Math.round(p.total/p.games);
    p.lanes.sort((a,b)=>b.games-a.games||a.lane.localeCompare(b.lane));
    p.titles=earnedTitles(p);
    return p;
  }).sort((a,b)=>a.name.localeCompare(b.name,'ko')||a.id.localeCompare(b.id));
}
export const turns=['blue','red','blue','red','blue','red','blue','red','blue','red'];
export function draftOptions(players,options,picks){
  const teamLocks={...options.teamLocks};
  if(new Set(picks).size!==picks.length||picks.length>10)throw Error('중복 지명할 수 없어요.');
  picks.forEach((id,i)=>{
    if(!players.some(p=>p.id===id)||teamLocks[id]&&teamLocks[id]!==turns[i])throw Error('참가자와 팀 고정을 확인해주세요.');
    teamLocks[id]=turns[i];
  });
  const next={...options,teamLocks};
  if(!buildTeams(players,{...next,firstOnly:true}).results.length)throw Error('이 지명으로는 라인과 팀 조건을 충족할 수 없어요. 다른 멤버를 선택해주세요.');
  return next;
}
