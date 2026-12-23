import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,buildTeams} from '../src/domain.js';
import {computeLeague} from '../src/league.js';
import {champions} from '../src/champions.js';
import {matchEntries} from '../src/match-stats.js';
import {parseAliases,prepareReport,reportRows,mergeStats,performance} from '../src/analysis.js';

const m={...buildTeams(demoState().players.slice(0,10)).results[0],id:'one',createdAt:1};
const rows=matchEntries(m).map(({player},i)=>({id:player.id,champ:champions[i].id,k:i,d:2,assists:3,cs:100,gold:10000+i,crop:'private'}));
test('aliases trim and deduplicate without splitting spaced names',()=>{
  assert.deepEqual(parseAliases(' a, 닉 네임 , a, 태그#KR1 '),['a','닉 네임','태그#KR1']);
  assert.throws(()=>parseAliases('1,2,3,4,5,6'));
  assert.throws(()=>parseAliases('x'.repeat(33)));
});
test('match stats by side, KDA and gold instead of scoreboard position',()=>{
  const order=[4,3,2,0,1,5,6,7,8,9];
  const data={board:{rows},kda:order.map(i=>i+'/2/3'),gold:order.map(i=>10000+i),damage:order.map(i=>i*100)};
  assert.deepEqual(mergeStats(data).map(r=>r.damage),rows.map(r=>r.k*100));
  data.gold[0]=800;
  assert.equal(mergeStats(data)[4].damage,undefined);
  delete data.gold;data.kda[0]=data.kda[1];
  assert.equal(mergeStats(data)[3].damage,undefined);
});
test('review reorders by locked roster, excludes private crops, preserves empty metrics and zeroes',()=>{
  const input=structuredClone(rows);
  input[0].vision=0;
  [input[0],input[3]]=[input[3],input[0]];
  const patch=prepareReport(m,input,'blue','33:48');
  assert.ok(!patch.analysis.includes('private'));
  const report=reportRows({...m,...patch});
  assert.equal(report[0].vision,0);
  assert.equal(report[1].vision,null);
  assert.equal(report[0].k,0);
  assert.equal(report[0].time,'33:48');
  assert.deepEqual(reportRows(m),[]);
  assert.deepEqual(reportRows({analysis:'garbage'}),[]);
});
test('reject duplicate members, wrong sides, bad time, missing results and invalid scores',()=>{
  for(const change of [{id:rows[2].id},{champ:'fake'},{d:-1},{cs:''},{gold:1.2}])
    assert.throws(()=>prepareReport(m,[{...rows[0],...change},...rows.slice(1)],'blue',''));
  assert.throws(()=>prepareReport(m,rows.slice().reverse(),'blue',''));
  assert.throws(()=>prepareReport(m,rows,'blue','00:79'));
  assert.throws(()=>prepareReport(m,rows,'',''));
});
test('performance uses own stats, handles zero deaths, has no rating effect',()=>{
  const match={...m,...prepareReport(m,rows,'red','')};
  const {analysis,...plain}=match;
  const after=computeLeague([match]),before=computeLeague([plain]);
  assert.deepEqual(after.changes,before.changes);
  assert.deepEqual(after.periods[0].rows,before.periods[0].rows);
  const report=reportRows(match);
  const scores=performance(report);
  assert.ok(scores[0].score<scores[5].score);
  report[0].damage=99999;
  assert.ok(performance(report)[0].score>scores[0].score);
  assert.deepEqual(performance(report)[5],scores[5]);
  const equal=performance(report.map(r=>({...r,k:0,d:0,assists:0,gold:0})));
  assert.ok(equal.every(s=>s.score>=0&&s.score<=10&&s.kp===0));
});
