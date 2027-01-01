import {ranked} from './insights.js';
import {LANES,points} from './domain.js';
import {matchEntries} from './match-stats.js';
import {championById} from './champions.js';

export const average=values=>{
  const xs=values.filter(Number.isFinite);
  return xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:null;
};
export const sum=(rows,key)=>rows.length===5&&rows.every(r=>Number.isFinite(r[key]))?rows.reduce((s,r)=>s+r[key],0):null;
export function gamesFor(records){
  return records.filter(m=>!m.deleted&&['blue','red'].includes(m.result))
    .sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id))
    .map(m=>{
      const rows=ranked(m);
      const members=matchEntries(m).map(({team,player,stat},i)=>{
        const r=rows[i],champ=m.championPicks?.[player.id];
        const [min,sec]=(r?.time||'').split(':').map(Number);
        const minutes=min+sec/60;
        return {id:player.id,name:player.name,lane:LANES[i%5].id,team,won:team===m.result,
          champ:championById.has(champ)?champ:null,stat,r,minutes,match:m.id,date:m.createdAt};
      });
      return {m,rows,members};
    });
}

export const categories={
  kills:['최다 킬','킬'],deaths:['최다 데스','데스'],assists:['최다 어시스트','도움'],
  damage:['최고 분당 피해량','피해'],share:['최고 인분','인분'],
  win:['최장 연승','연승'],loss:['최장 연패','연패'],pick:['한 챔피언 최다 연승','연승'],
  mvp:['최다 연속 MVP','회 연속'],upset:['최대 전력 차이 극복','점'],close:['가장 치열한 경기 · 최소 킬 격차','킬 차']
};
export function recordBook(games){
  const boards=Object.fromEntries(Object.keys(categories).map(k=>[k,{holders:[],count:0}]));
  const breaks=new Map(),runs=new Map();
  for(const {m,rows,members} of games){
    const candidates=new Map();
    function add(key,value,p,summary){
      if(!Number.isFinite(value))return;
      if(!candidates.has(key))candidates.set(key,[]);
      candidates.get(key).push({value,player:p,match:m.id,date:m.createdAt,summary});
    }
    for(const p of members){
      const r=p.r;
      const run=runs.get(p.id)||{win:0,loss:0,mvp:0,picks:new Map()};
      runs.set(p.id,run);
      run.win=p.won?run.win+1:0;
      run.loss=p.won?0:run.loss+1;
      run.mvp=r?.award==='MVP'?run.mvp+1:0;
      add('win',run.win,p);add('loss',run.loss,p);
      if(p.champ){
        const n=p.won?(run.picks.get(p.champ)||0)+1:0;
        run.picks.set(p.champ,n);add('pick',n,p);
      }else run.picks.clear();
      if(!r)continue;
      add('kills',r.k,p);add('deaths',r.d,p);add('assists',r.assists,p);
      if(p.minutes>0&&r.damage!=null&&r.damageCheck!=='mismatch')add('damage',Math.round(r.damage/p.minutes),p);
      add('share',r.share,p);add('mvp',run.mvp,p);
    }
    const total=team=>m.metrics?.[team+'Total']??m[team].reduce((s,e)=>s+points(e.stat),0);
    const diff=(total('red')-total('blue'))*(m.result==='blue'?1:-1);
    const winner=m.result==='blue'?'블루 승':'레드 승';
    add('upset',diff,null,`${winner} · ${total('blue')} vs ${total('red')}`);
    if(rows.length===10){
      const blue=sum(rows.slice(0,5),'k'),red=sum(rows.slice(5),'k');
      add('close',Math.abs(blue-red),null,`${winner} · ${blue} vs ${red}`);
    }
    for(const [key,values] of candidates){
      const board=boards[key];
      board.count++;
      const best=(key==='close'?Math.min:Math.max)(...values.map(x=>x.value));
      if(best<=0&&key!=='close')continue;
      const improved=board.value==null||(key==='close'?best<board.value:best>board.value);
      if(improved){
        if(board.count>1){
          if(!breaks.has(m.id))breaks.set(m.id,[]);
          breaks.get(m.id).push(key);
        }
        board.value=best;board.holders=[];
      }
      if(board.value===best)board.holders.push(...values.filter(x=>x.value===best));
    }
  }
  return {boards,breaks};
}
export function comparison(games,a,b,lane=''){
  const career=id=>{
    const plays=games.flatMap(g=>g.members.filter(p=>p.id===id&&(!lane||p.lane===lane)));
    const rows=plays.map(p=>p.r).filter(Boolean);
    const total=k=>rows.reduce((s,r)=>s+r[k],0);
    return {games:plays.length,wins:plays.filter(p=>p.won).length,analyzed:rows.length,
      kda:rows.length?(total('k')+total('assists'))/Math.max(1,total('d')):null,
      share:average(rows.map(r=>r.share)),mvp:rows.filter(r=>r.award==='MVP').length,
      ace:rows.filter(r=>r.award==='ACE').length};
  };
  const pairs={same:[0,0],opposite:[0,0],lane:[0,0]};
  for(const {members} of games){
    const x=members.find(p=>p.id===a),y=members.find(p=>p.id===b);
    if(!x||!y||a===b||(lane&&x.lane!==lane))continue;
    const i=x.won?0:1;
    if(x.team===y.team)pairs.same[i]++;
    else {pairs.opposite[i]++;if(x.lane===y.lane)pairs.lane[i]++}
  }
  return {a:career(a),b:career(b),pairs};
}
