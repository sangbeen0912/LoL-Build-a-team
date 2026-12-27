import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTeams,demoState,LANES,TIERS,points,validatePlayer,summarize,compareTeamMetrics } from '../src/domain.js';
const sample=()=>demoState().players.slice(0,10);
test('tier divisions increase by 100 and higher tiers stay ordered',()=>{
  let previous=0;
  for(const tier of TIERS.slice(0,7))for(const division of [4,3,2,1]){const value=points({tier,division});assert.equal(value-previous,100);previous=value;}
  assert.ok(points({tier:'마스터',lp:0})>previous);
  assert.equal(points({tier:'마스터',lp:200})-points({tier:'마스터',lp:0}),100);
});
test('player validation rejects duplicate lanes and invalid divisions',()=>{
  const p=sample()[0];assert.equal(validatePlayer(p),null);
  assert.ok(validatePlayer({...p,stats:[p.stats[0],p.stats[0]]}));
  assert.ok(validatePlayer({...p,stats:[{...p.stats[0],division:0}]}));
  assert.ok(validatePlayer({...p,name:'   '}));
  assert.ok(validatePlayer({...p,stats:[{lane:'mid',tier:'마스터',division:1,lp:-1}]}));
});
test('requires exactly ten distinct players',()=>{
  assert.ok(buildTeams(sample().slice(0,9)).error);
  const players=sample();players[9]=players[0];assert.ok(buildTeams(players).error);
});
test('every recommendation uses ten people once with all five registered lanes',()=>{
  const {results,error}=buildTeams(sample());assert.equal(error,null);assert.ok(results.length>=1&&results.length<=3);
  for(const r of results){assert.equal(new Set([...r.blue,...r.red].map(p=>p.player.id)).size,10);
    for(const team of [r.blue,r.red])team.forEach((p,i)=>{assert.equal(p.stat.lane,LANES[i].id);assert.ok(p.player.stats.some(s=>s.lane===p.stat.lane));});
    assert.deepEqual(r.metrics,summarize(r.blue,r.red));
  }
  assert.equal(new Set(results.map(r=>r.key)).size,results.length);
  assert.ok(results.every((r,i)=>!i||compareTeamMetrics(results[i-1].metrics,r.metrics)<=0));
});
test('reported missing role is understandable',()=>{
  const players=sample().map(p=>({...p,stats:p.stats.filter(s=>s.lane!=='support')}));
  assert.match(buildTeams(players,{mode:'strict'}).error,/서포터/);
});
test('lane locks and different-team constraint are respected',()=>{
  const players=sample(), pair=[players[0].id,players[1].id];
  const {results}=buildTeams(players,{locks:{[players[0].id]:'top'},different:[pair]});assert.ok(results.length);
  for(const r of results){const all=[...r.blue,...r.red];assert.equal(all.find(p=>p.player.id===players[0].id).lane,'top');
    assert.notEqual(r.blue.some(p=>p.player.id===pair[0]),r.blue.some(p=>p.player.id===pair[1]));}
});
test('same-team constraint is respected',()=>{
  const players=sample(), pair=[players[0].id,players[1].id];const {results}=buildTeams(players,{same:[pair]});assert.ok(results.length);
  for(const r of results)assert.equal(r.blue.some(p=>p.player.id===pair[0]),r.blue.some(p=>p.player.id===pair[1]));
});
test('contradictory conditions produce no invented assignment',()=>{
  const players=sample(), pair=[players[0].id,players[1].id];const {results,error}=buildTeams(players,{same:[pair],different:[pair]});assert.equal(results.length,0);assert.ok(error);
});
test('a flexible player cannot occupy two roles simultaneously',()=>{
  const players=sample().map((p,i)=>({...p,stats:[{lane:LANES[Math.floor(i/2)].id,tier:'골드',division:2,lp:0,preferred:true}]}));
  const {results}=buildTeams(players);assert.ok(results.length);assert.equal(results[0].metrics.totalGap,0);
});
test('stored match snapshots do not follow later player edits',()=>{
  const players=sample(), result=buildTeams(players).results[0];const saved=structuredClone(result);const before=saved.blue[0].stat.tier;
  players.forEach(p=>p.stats.forEach(s=>s.tier='아이언'));assert.equal(saved.blue[0].stat.tier,before);
});
test('preference mode adds a stronger penalty for non-preferred placements',()=>{
  const {blue,red}=buildTeams(sample()).results[0];const ordinary=summarize(blue,red,'balance'),preferred=summarize(blue,red,'preference');
  assert.equal(preferred.score-ordinary.score,(10-ordinary.preferenceCount)*550);
});
