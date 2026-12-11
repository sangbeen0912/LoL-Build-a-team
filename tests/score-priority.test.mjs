import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTeams,LANES,summarize,compareTeamMetrics,optimizeTeamLanes,arrangementError} from '../src/domain.js';

const stat=(lane,tier,division=1,preferred=false)=>({lane,tier,division,lp:0,preferred});
function setup(tied=false){
  const blue=[
    {id:'a',name:'A',stats:[stat('top','실버',3,tied),stat('jungle','실버',tied?3:2,!tied)]},
    {id:'b',name:'B',stats:[stat('top','마스터',1,!tied),stat('jungle','마스터',1,tied)]},
    ...LANES.slice(2).map(l=>({id:'blue-'+l.id,name:l.id,stats:[stat(l.id,'골드',1,true)]}))
  ];
  const red=LANES.map((l,i)=>({id:'red-'+l.id,name:'red-'+l.id,stats:[stat(l.id,i===0?'마스터':i===1?'실버':'골드',i===1?3:1,true)]}));
  const players=[...blue,...red],teamLocks=Object.fromEntries(players.map((p,i)=>[p.id,i<5?'blue':'red']));
  const entry=(p,lane)=>({player:p,stat:p.stats.find(s=>s.lane===lane),lane});
  const resultFor=order=>{const bs=order.map((p,i)=>entry(p,LANES[i].id)),rs=red.map((p,i)=>entry(p,LANES[i].id));return {blue:bs,red:rs,metrics:summarize(bs,rs)};};
  return {players,teamLocks,exact:resultFor(blue),near:resultFor([blue[1],blue[0],...blue.slice(2)])};
}
test('a perfect total outranks a lower legacy weighted score even with worse lanes and preferences',()=>{
  const {players,teamLocks,exact,near}=setup();
  assert.equal(exact.metrics.totalGap,0);assert.equal(near.metrics.totalGap,100);assert.ok(exact.metrics.score>near.metrics.score);
  for(const mode of ['balance','preference'])for(const order of [players,[...players].reverse()]){
    const built=buildTeams(order,{teamLocks,mode});assert.equal(built.error,null);
    assert.equal(built.results[0].metrics.totalGap,0);assert.equal(built.results[0].blue[0].player.id,'a');
    assert.equal(arrangementError(built.results[0],{teamLocks,mode}),null);
  }
});
test('fixed team lane optimization chooses the smallest total gap rather than the old weighted score',()=>{
  const {teamLocks,near}=setup(),before=structuredClone(near);
  for(const mode of ['balance','preference']){
    const next=optimizeTeamLanes(near,{teamLocks,mode,locks:{'blue-mid':'mid'}});
    assert.equal(next.metrics.totalGap,0);assert.ok(next.metrics.score>near.metrics.score);
    for(const c of ['blue','red'])assert.deepEqual(next[c].map(e=>e.player.id).sort(),near[c].map(e=>e.player.id).sort());
  }
  assert.deepEqual(near,before);
});
test('only equal total gaps use the selected lane or preference tie breaker',()=>{
  const {players,teamLocks}=setup(true);
  const balance=buildTeams(players,{teamLocks,mode:'balance'}).results[0],preference=buildTeams(players,{teamLocks,mode:'preference'}).results[0];
  assert.equal(balance.metrics.totalGap,0);assert.equal(preference.metrics.totalGap,0);
  assert.equal(balance.blue[0].player.id,'b');assert.equal(preference.blue[0].player.id,'a');
  assert.ok(balance.metrics.laneGap<preference.metrics.laneGap);assert.ok(preference.metrics.preferenceCount>balance.metrics.preferenceCount);
});
test('a half point total improvement always outranks any secondary metrics',()=>{
  const exact={totalGap:0,laneGap:99999,maxGap:99999,preferenceCount:0},near={totalGap:.5,laneGap:0,maxGap:0,preferenceCount:10};
  for(const mode of ['balance','preference'])assert.ok(compareTeamMetrics(exact,near,mode)<0);
  const tied={...near,totalGap:0};assert.ok(compareTeamMetrics(tied,exact,'balance')<0);
});
test('the best three distinct partitions have globally minimal total gaps',()=>{
  const players=Array.from({length:10},(_,i)=>({id:'p'+i,name:'p'+i,stats:[stat(LANES[Math.floor(i/2)].id,['아이언','실버','골드','플래티넘','에메랄드','다이아몬드','브론즈','골드','실버','마스터'][i],1,true)]}));
  const all=[];
  // One player per lane on each side: enumerate all independent choices without solver pruning.
  for(let mask=0;mask<16;mask++){
    const blue=[],red=[];
    for(let i=0;i<5;i++){const flip=i===0?0:(mask>>(i-1))&1;for(const [team,p] of [[blue,players[i*2+flip]],[red,players[i*2+1-flip]]])team.push({player:p,stat:p.stats[0],lane:LANES[i].id});}
    all.push(summarize(blue,red).totalGap);
  }
  const result=buildTeams(players).results;
  assert.deepEqual(result.map(r=>r.metrics.totalGap),all.sort((a,b)=>a-b).slice(0,3));
  assert.equal(new Set(result.map(r=>r.key)).size,3);
});
