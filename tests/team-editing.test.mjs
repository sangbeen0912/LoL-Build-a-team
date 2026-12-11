import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTeams,demoState,LANES,summarize,arrangementError,swapAssignments,swapTeamColors,optimizeTeamLanes,placementOptionsError,compareTeamMetrics} from '../src/domain.js';

function fixture(){
  const make=(color)=>LANES.map((lane,i)=>{
    const player={id:color+i,name:color+i,stats:LANES.map((l,j)=>({lane:l.id,tier:color==='blue'?'다이아몬드':'골드',division:1+(j%4),lp:0,preferred:j===i}))};
    return {player,stat:player.stats[i],lane:lane.id,index:i+(color==='red'?5:0)};
  });
  const blue=make('blue'),red=make('red');return {blue,red,metrics:summarize(blue,red),key:31};
}
const ids=team=>team.map(e=>e.player.id).sort();
test('fixed team colors do not lose valid assignments through symmetry pruning',()=>{
  const players=Array.from({length:10},(_,i)=>({id:'p'+i,name:'p'+i,stats:[{lane:LANES[Math.floor(i/2)].id,tier:'골드',division:2,lp:0}]}));
  const teamLocks=Object.fromEntries(players.map((p,i)=>[p.id,i%2?'blue':'red']));
  const {results,error}=buildTeams(players,{teamLocks,locks:{p1:'top',p3:'jungle'}});
  assert.equal(error,null);assert.ok(results.length);
  for(const result of results){assert.equal(arrangementError(result,{teamLocks,locks:{p1:'top',p3:'jungle'}}),null);assert.ok(result.blue.every(e=>Number(e.player.id.slice(1))%2));}
});
test('partial team and lane locks auto-place the remaining nine with pair constraints',()=>{
  const players=demoState().players.slice(0,10),options={teamLocks:{[players[0].id]:'red'},locks:{[players[0].id]:'top'},same:[[players[0].id,players[1].id]],different:[[players[0].id,players[7].id]]};
  const built=buildTeams(players,options);assert.equal(built.error,null);assert.ok(built.results.length);
  for(const r of built.results)assert.equal(arrangementError(r,options),null);
});
test('conflicting team capacity, duplicate fixed slots and team pairs have actionable errors',()=>{
  const r=fixture(),ps=[...r.blue,...r.red].map(e=>e.player);
  assert.match(placementOptionsError(ps,{teamLocks:Object.fromEntries(ps.slice(0,6).map(p=>[p.id,'blue']))}),/6명/);
  assert.match(placementOptionsError(ps,{teamLocks:{blue0:'blue',blue1:'blue'},locks:{blue0:'top',blue1:'top'}}),/중복/);
  assert.match(placementOptionsError(ps,{teamLocks:{blue0:'red',blue1:'blue'},same:[['blue0','blue1']]}),/충돌/);
  assert.match(placementOptionsError(ps,{teamLocks:{blue0:'red',blue1:'red'},different:[['blue0','blue1']]}),/충돌/);
  assert.match(placementOptionsError(ps,{locks:{blue0:'top',blue1:'top',red0:'top'}}),/세 명/);
  assert.match(placementOptionsError(ps,{same:[['blue0','missing']]}),/서로 다른/);
});
test('same-team lane swaps use the destination lane tier and are immutable',()=>{
  const r=fixture(),before=structuredClone(r),next=swapAssignments(r,'blue0','blue1');
  assert.equal(next.blue[0].player.id,'blue1');assert.equal(next.blue[1].player.id,'blue0');
  assert.equal(next.blue[0].stat,next.blue[0].player.stats[0]);assert.equal(next.blue[1].stat.division,2);
  assert.deepEqual(next.metrics,summarize(next.blue,next.red));assert.equal(arrangementError(next),null);assert.deepEqual(r,before);assert.equal(next.key,undefined);
});
test('cross-team cross-lane swaps preserve all ten distinct people and recalculate totals',()=>{
  const r=fixture(),next=swapAssignments(r,'blue0','red3');
  assert.equal(next.blue[0].player.id,'red3');assert.equal(next.red[3].player.id,'blue0');
  assert.notEqual(next.metrics.blueTotal,r.metrics.blueTotal);assert.equal(arrangementError(next),null);
  assert.deepEqual(next.metrics,summarize(next.blue,next.red));
});
test('unregistered destination lanes fail without inventing tier data or changing the draft',()=>{
  const r=fixture();r.blue[0].player.stats=r.blue[0].player.stats.filter(s=>s.lane==='top');const before=structuredClone(r);
  assert.throws(()=>swapAssignments(r,'blue0','blue1'),e=>e.playerId==='blue0'&&/정글.*미등록/.test(e.message));assert.deepEqual(r,before);
  assert.throws(()=>swapAssignments(r,'blue0','missing'),/현재 조합/);assert.throws(()=>swapAssignments(r,'blue0','blue0'),/서로 다른/);
});
test('all manual swaps including team colors enforce lane, team and pair locks atomically',()=>{
  const r=fixture(),before=structuredClone(r);
  assert.throws(()=>swapAssignments(r,'blue0','blue1',{locks:{blue0:'top'}}),/탑 고정/);
  assert.throws(()=>swapAssignments(r,'blue0','red0',{teamLocks:{blue0:'blue'}}),/블루 팀 고정/);
  assert.throws(()=>swapAssignments(r,'blue0','red0',{same:[['blue0','blue1']]}),/같은 팀/);
  assert.throws(()=>swapAssignments(r,'blue0','red0',{different:[['blue0','red1']]}),/다른 팀/);
  assert.throws(()=>swapTeamColors(r,{teamLocks:{blue0:'blue'}}),/블루 팀 고정/);
  assert.deepEqual(r,before);
  const colors=swapTeamColors(r,{locks:{blue0:'top'},same:[['blue0','blue1']]});assert.deepEqual(ids(colors.blue),ids(r.red));assert.equal(arrangementError(colors),null);
});
test('lane optimization keeps both five-person teams and locks while improving the objective',()=>{
  const r=fixture(),before=structuredClone(r),options={locks:{blue0:'top'},teamLocks:{red0:'red'},same:[['blue0','blue1']],different:[['blue0','red0']]};
  const next=optimizeTeamLanes(r,options);
  assert.deepEqual(ids(next.blue),ids(r.blue));assert.deepEqual(ids(next.red),ids(r.red));
  assert.equal(next.blue[0].player.id,'blue0');assert.ok(compareTeamMetrics(next.metrics,r.metrics)<=0);assert.equal(arrangementError(next,options),null);assert.deepEqual(r,before);
});
test('repeated editing and undo snapshots never change a confirmed match or its statistics',()=>{
  const r=fixture(),confirmed=structuredClone({...r,id:'old',result:'blue',championPicks:{blue0:'Ahri'},deleted:false}),stored=JSON.stringify(confirmed),stack=[];
  stack.push(structuredClone(r));let current=swapAssignments(r,'blue0','red3');
  stack.push(structuredClone(current));current=swapAssignments(current,'red0','red1');
  current=stack.pop();assert.equal(current.blue[0].player.id,'red3');current=stack.pop();assert.deepEqual(current,r);assert.equal(JSON.stringify(confirmed),stored);
});
