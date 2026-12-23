import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,buildTeams} from '../src/domain.js';
import {champions} from '../src/champions.js';
import {computeLeague} from '../src/league.js';
import {collectTitles} from '../src/titles.js';
import {prepareReport,performance,prepareScores,scoreContext} from '../src/analysis.js';
import {ranked,analyze} from '../src/insights.js';
import {grade,blend} from '../src/performance.js';
import {scoreDetail} from '../src/score-view.js';

const m=buildTeams(demoState().players.slice(0,10)).results[0];
const rows=[...m.blue,...m.red].map(({player},i)=>({
  id:player.id,champ:champions[i].id,time:'30:00',k:5,d:5,assists:8,damage:18000,
  gold:11500,cs:175,vision:20,cc:18,wards:8,clears:4,towers:1,taken:20000,blocked:18500
}));
const game=(i,input=rows)=>({...m,createdAt:i,id:String(i),...prepareReport(m,input,'blue','30:00')});
const total=r=>r.parts.reduce((n,p)=>n+p.weight,0);
test('opponents never change a player score, even when they omit their entire optional report',()=>{
  const fixed=performance(rows);
  const changed=performance(rows.map((r,i)=>i<5?r:{...r,k:30,d:0,gold:23000,vision:null,damage:null,cs:323,assists:20}));
  assert.deepEqual(changed.slice(0,5),fixed.slice(0,5));
  assert.notEqual(changed[7].score,fixed[7].score);
  for(const r of changed){
    assert.ok(Math.abs(total(r)-100)<1e-9);
    assert.ok(r.raw>=0&&r.raw<=10);
    assert.ok(Math.abs(r.parts.reduce((s,p)=>s+p.weight*p.score/100,0)-r.raw)<1e-9);
  }
});
test('time, missing values, zero deaths, role tags and grade boundaries',()=>{
  const score=patch=>performance([{...rows[0],...patch},...rows.slice(1)])[0];
  const damage=r=>r.parts.find(p=>p.label==='분당 피해량');
  assert.ok(damage(score({time:'20:00'})).score>damage(score({time:'50:00'})).score);
  assert.equal(damage(score({time:''})),undefined);
  assert.equal(damage(score({damage:null})),undefined);
  assert.equal(damage(score({damage:0})).score,0);
  assert.equal(score({damage:0}).lowDamage,true);
  assert.ok(Number.isFinite(score({d:0,gold:0,time:'00:00'}).raw));
  assert.ok(damage(score({champ:'Malphite'})).weight<damage(score({champ:'Fiora'})).weight);
  assert.deepEqual([10,9,8,7,6,5,4,3,2.9].map(grade),['SSS','S+','S','A','B','C','D','E','F']);
  assert.match(scoreDetail({...score({}),name:'<img>',i:0,rank:1}),/&lt;img&gt;/);
});
test('a losing overall leader gets ACE only and changing winner leaves every score intact',()=>{
  const match=game(1,rows.map((r,i)=>i===8?{...r,k:25,d:0,assists:20,gold:24000,damage:65000,cs:360,vision:45}:r));
  const result=ranked(match);
  assert.equal(result[8].rank,1);assert.equal(result[8].award,'ACE');
  assert.equal(result.filter(r=>r.award==='MVP'&&r.team==='blue').length,1);
  assert.equal(result.filter(r=>r.award).length,2);
  const reversed=ranked({...match,result:'red'});
  assert.equal(reversed[8].award,'MVP');
  assert.deepEqual(reversed.map(r=>r.raw),result.map(r=>r.raw));
  for(const inactive of [{result:null},{deleted:true}])assert.ok(ranked({...match,...inactive}).every(r=>!r.award));
  const books=collectTitles(computeLeague(Array.from({length:5},(_,i)=>({...match,id:String(i),createdAt:i}))));
  const keys=books.get(rows[8].id).keys;
  assert.ok(keys.has('driver')&&keys.has('evo:ace:0')&&!keys.has('evo:mvp:0'));
});
test('chronological calibration ignores incomplete, deleted, simultaneous and future games',()=>{
  const games=Array.from({length:101},(_,i)=>game(i+1));
  const before=structuredClone(games);
  prepareScores([games[30],...games.slice(0,30)]);
  const fixed=ranked(games[30]);
  prepareScores([...games.reverse(),{...game(31),id:'same'},{...game(0),result:null},{...game(0),deleted:true},{...game(0),analysis:null}]);
  games.reverse();
  assert.deepEqual(ranked(games[30]),fixed);
  assert.equal(fixed[0].prior,30);
  assert.equal(scoreContext(games[29]).mix,0);
  assert.notDeepEqual(scoreContext(games[30]).refs,scoreContext(games[29]).refs);
  assert.deepEqual([29,30,59,60,99,100].map(blend),[0,.2,.2,.4,.4,.6]);
  assert.deepEqual(games,before);
});
test('old reports work without rewriting snapshots and scores have no league effect',()=>{
  const games=Array.from({length:31},(_,i)=>game(i+1));
  const legacy=games.map(m=>{const {model,...data}=JSON.parse(m.analysis);return {...m,analysis:JSON.stringify(data)}});
  const before=structuredClone(legacy);
  const league=computeLeague(legacy);collectTitles(league);
  const original=computeLeague(games.map(({analysis,...m})=>m));
  assert.deepEqual(league.changes,original.changes);
  assert.deepEqual(league.periods[0].rows,original.periods[0].rows);
  assert.equal(analyze(league.periods[0],rows[0].id,'',m.blue[0].player).count,31);
  assert.deepEqual(legacy,before);
});
