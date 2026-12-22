import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,buildTeams,LANES} from '../src/domain.js';
import {computeLeague} from '../src/league.js';
import {prepareReport} from '../src/analysis.js';
import {champions} from '../src/champions.js';
import {ranked,analyze,insightsView} from '../src/insights.js';
import {matchesQuery,daily,compare} from '../src/record-view.js';
import {blankDraft,assign,freeOptions} from '../src/free-draft.js';
import {collectTitles} from '../src/titles.js';
import {CloudStore} from '../src/cloud.js';

const roster=demoState().players.slice(0,10);
const m=buildTeams(roster).results[0],p=m.blue[0].player,q=m.red[0].player;
const rows=[...m.blue,...m.red].map(({player},i)=>({id:player.id,champ:champions[i].id,k:i===0?25:i===6?15:0,d:i===0?0:i===5?15:3,assists:1,cs:100,gold:i===0?21000:10000,vision:5}));
const match=(i,stats=rows,result='blue')=>({...m,createdAt:i,id:String(i),...prepareReport(m,stats,result,'25:00')});
const games=Array.from({length:20},(_,i)=>match(i+1));
const keys=games=>collectTitles(computeLeague(games)).get(p.id).keys;

test('performance, notes and awards do not affect ratings or rewrite historical matches',()=>{
  const before=structuredClone(games),league=computeLeague(games);
  const legacy=games.map(({analysis,...x})=>x);
  assert.deepEqual(league.changes,computeLeague(legacy).changes);
  assert.deepEqual(league.changes,computeLeague(games.map((x,i)=>({...match(i+1,rows.toReversed().map((r,j)=>({...r,id:rows[j].id}))),memo:'test'}))).changes);
  const a=analyze(league.periods[0],p.id,'',p);
  assert.equal(a.now,a.before);assert.equal(a.dev,0);assert.equal(a.count,20);
  assert.equal(a.main.n,20);assert.equal(a.picks[0].n,20);
  const old=analyze({records:legacy},p.id,'',p);
  assert.equal(old.count,0);assert.equal(old.picks[0].scores.length,0);
  assert.equal(analyze(league.periods[0],p.id,LANES[1].id,p).count,0);
  assert.deepEqual(before,games);
});
test('match ranks, stats, search and daily recap respect missing fields and snapshots',()=>{
  const x={...match(1),memo:'첫 결승전'},r=ranked(x);
  assert.equal(r[0].rank,1);assert.equal(r[0].award,'MVP');assert.equal(r[6].award,'ACE');
  assert.match(compare(r),/골드/);assert.doesNotMatch(compare(r),/받은 피해/);
  for(const term of ['결승',p.name,rows[0].champ,champions[0].name])assert.ok(matchesQuery(x,term));
  assert.ok(!matchesQuery(x,'존재하지않는메모'));
  assert.match(daily([x,{...x,result:null}]),/블루 1승/);
  assert.match(insightsView({records:[x]},p.id,'',p),/표본 부족/);
  assert.equal(analyze({records:[{...x,deleted:true},{...x,result:null}]},p.id,'',p).count,0);
});
test('hidden titles require their own streaks and verified statistics',()=>{
  const unlocked=keys(games.slice(0,3));
  for(const k of ['tank25','immortal','carry3'])assert.ok(unlocked.has(k),k);
  assert.ok(!keys([match(1),{...match(2),analysis:null},match(3)]).has('immortal'));
  assert.ok(keys(games.map((x,i)=>({...x,result:i%2?'red':'blue'}))).has('alternating'));
  assert.ok(keys(games.map((x,i)=>({...x,result:i<10?'red':'blue'}))).has('recovery'));
  assert.ok(keys(games.map((x,i)=>({...x,championPicks:{[p.id]:champions[i].id}}))).has('diverse10'));
  assert.ok(keys(games.map(x=>({...x,metrics:{...x.metrics,blueTotal:1000,redTotal:3000}}))).has('miracle'));
  for(const [k,d,assists] of [['buddha',0,20],['passenger',10,1]]){
    assert.ok(keys([match(1,[{...rows[0],k:0,d,assists},...rows.slice(1)])]).has(k));
  }
  const flip={...match(2),blue:[m.blue[0],...m.red.slice(1)],red:[m.red[0],...m.blue.slice(1)],analysis:null};
  assert.ok(keys([match(1),flip]).has('traitor'));
});
test('manual assignments combine with fixed lanes and constraints, captain clears on transfer',()=>{
  const base={locks:{[p.id]:LANES[0].id},teamLocks:{},different:[[p.id,q.id]],same:[[p.id,m.blue[1].player.id]]};
  const side=assign(roster,base,blankDraft(),p.id,'side','blue');
  const plan=assign(roster,base,side,p.id,'captain');
  assert.equal(plan.captains.blue,p.id);assert.deepEqual(side.captains,{});
  assert.throws(()=>assign(roster,base,plan,p.id,'lane',''));
  assert.throws(()=>assign(roster,base,plan,q.id,'side','blue'));
  const result=buildTeams(roster,freeOptions(base,plan)).results[0];
  assert.equal(result.blue[0].player.id,p.id);
  assert.ok(result.red.some(e=>e.player.id===q.id));
  assert.deepEqual(assign(roster,base,plan,p.id,'side','red').captains,{});
  const disabled=roster.map(r=>r.id===q.id?{...r,stats:r.stats.map(s=>({...s,disabled:true}))}:r);
  assert.throws(()=>assign(disabled,base,plan,q.id,'lane',LANES[0].id));
});
test('memo save rejects concurrent edits and deleted matches, only writes memo and author',async()=>{
  const store=new CloudStore();let current={memo:'old'},patch;
  store.user={uid:'u'};store.ref=()=>1;
  store.f={runTransaction:(_,fn)=>fn({get:async()=>({data:()=>current}),update:(_,data)=>patch=data})};
  await assert.rejects(store.saveMemo('m','','new'));
  await store.saveMemo('m','old','new');assert.deepEqual(patch,{memo:'new',updatedBy:'u'});
  current.deleted=true;await assert.rejects(store.saveMemo('m','old','new'));
});
