import test from 'node:test';
import assert from 'node:assert/strict';
import {readTeamPairs,pruneTeamPairs,MAX_TEAM_PAIRS} from '../src/team-conditions.js';
import {LANES,buildTeams,arrangementError,swapAssignments,optimizeTeamLanes,summarize} from '../src/domain.js';
const players=Array.from({length:10},(_,i)=>({id:'p'+i,name:'p'+i,stats:[{lane:LANES[Math.floor(i/2)].id,tier:'골드',division:2,lp:0,preferred:true}]}));
const ids=players.map(p=>p.id);
const same=[['p0','p2'],['p2','p4'],['p4','p6'],['p6','p8'],['p1','p3']];
const different=Array.from({length:5},(_,i)=>['p'+i*2,'p'+(i*2+1)]);

test('empty optional rows are excluded while all completed rows are copied',()=>{
  const rows=[['',''],['p0','p2'],['',''],['p4','p6'],['','']],before=structuredClone(rows);
  assert.deepEqual(readTeamPairs(rows,ids,'같은 팀'),[['p0','p2'],['p4','p6']]);
  assert.deepEqual(readTeamPairs([],ids,'같은 팀'),[]);assert.deepEqual(rows,before);assert.equal(MAX_TEAM_PAIRS,5);
});
test('incomplete, duplicate-person, nonparticipant and excessive rows are explicit errors',()=>{
  assert.throws(()=>readTeamPairs([['',''],['p0','']],ids,'같은 팀'),/같은 팀 조건 2.*두 명/);
  assert.throws(()=>readTeamPairs([['p0','p0']],ids,'같은 팀'),/서로 다른/);
  assert.throws(()=>readTeamPairs([['p0','absent']],ids,'같은 팀'),/참가 중/);
  assert.throws(()=>readTeamPairs(Array.from({length:6},()=>['','']),ids,'같은 팀'),/최대 5쌍/);
  assert.match(buildTeams(players,{same:[...same,same[0]]}).error,/최대 5쌍/);
});
test('removing a participant clears affected rows without erasing unrelated conditions',()=>{
  const rows=[['p0','p2'],['p4','p6'],['p8',''],['','']],before=structuredClone(rows);
  const next=pruneTeamPairs(rows,ids.filter(id=>id!=='p2'));
  assert.deepEqual(next,[['',''],['p4','p6'],['p8',''],['','']]);assert.deepEqual(rows,before);
});
test('five same-team and five different-team conditions apply together to every recommendation',()=>{
  const options={same,different},before=structuredClone(options),built=buildTeams(players,options);
  assert.equal(built.error,null);assert.ok(built.results.length);
  for(const r of built.results){assert.equal(arrangementError(r,options),null);assert.deepEqual(r.blue.map(e=>e.player.id).sort(),['p0','p2','p4','p6','p8']);}
  assert.deepEqual(options,before);
  assert.equal(arrangementError(optimizeTeamLanes(built.results[0],options),options),null);
});
test('zero through four conditions work without filling five rows',()=>{
  for(let count=0;count<5;count++){
    const rows=[...same.slice(0,count),...Array.from({length:5-count},()=>['',''])];
    const active=readTeamPairs(rows,ids,'같은 팀'),options={same:active,different:different.slice(0,count)};
    assert.equal(active.length,count);const built=buildTeams(players,options);assert.equal(built.error,null);
    for(const r of built.results)assert.equal(arrangementError(r,options),null);
  }
});
test('contradictions across multiple same and different pairs do not create an invalid team',()=>{
  const built=buildTeams(players,{same:[['p0','p2'],['p2','p4']],different:[['p0','p4']]});
  assert.ok(built.error);assert.deepEqual(built.results,[]);
});
test('manual swaps check the fifth condition as well as the first',()=>{
  const make=color=>LANES.map((lane,i)=>{const player={id:color+i,name:color+i,stats:LANES.map(l=>({lane:l.id,tier:'골드',division:2,lp:0}))};return {player,stat:player.stats[i],lane:lane.id};});
  const blue=make('blue'),red=make('red'),r={blue,red,metrics:summarize(blue,red)},before=structuredClone(r);
  const options={same:[...Array.from({length:4},()=>['blue0','blue1']),['blue3','blue4']]};
  assert.throws(()=>swapAssignments(r,'blue4','red4',options),/같은 팀/);assert.deepEqual(r,before);
});
