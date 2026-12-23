import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,buildTeams} from '../src/domain.js';
import {champions} from '../src/champions.js';
import {computeLeague} from '../src/league.js';
import {collectTitles} from '../src/titles.js';
import {prepareReport,performance,prepareScores,scoreContext,mergeStats} from '../src/analysis.js';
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
    assert.ok(Math.abs(r.parts.reduce((s,p)=>s+p.weight*p.score/100,0)-r.base)<1e-9);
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
  assert.deepEqual([9.5,9,8.5,7.5,6.5,5.5,4.5,3,2.9].map(grade),['SSS','S+','S','A','B','C','D','E','F']);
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

test('v3 contribution, estimated percentile and class follow the same monotone curve',()=>{
  const ratings=Array.from({length:21},(_,n)=>performance(rows.map(r=>({...r,damage:n*2400})))[3]);
  for(const [i,r] of ratings.entries()){
    assert.equal(r.version,3);
    assert.ok(r.share>=0&&r.share<=2.25&&r.top>=1&&r.top<=100);
    assert.equal(r.grade,grade(r.score));
    if(i){
      assert.ok(r.share>=ratings[i-1].share);
      assert.ok(r.top<=ratings[i-1].top);
    }
  }
  assert.deepEqual([9.49,8.49,7.49,6.49,5.49,4.49,2.99].map(grade),['S+','A','B','C','D','E','F']);
  assert.ok(ratings.at(-1).share>ratings[0].share);
});
test('tank efficiency rewards surviving the same damage, while deaths do not change fighting',()=>{
  const rate=(d,heal)=>performance(rows.map(r=>({...r,d,heal,champ:'Malphite'})))[0];
  const good=rate(3,12000),bad=rate(9,12000);
  const part=(r,name)=>r.parts.find(p=>p.label===name).score;
  assert.equal(part(good,'전투 성과'),part(bad,'전투 성과'));
  assert.ok(part(good,'탱킹')>part(bad,'탱킹'));
  assert.ok(part(good,'생존력')>part(bad,'생존력'));
  assert.ok(good.raw>rate(3,0).raw);
});
test('same-lane champion samples adjust estimates without leaking future games or other roles',()=>{
  const input=rows.map((r,i)=>({...r,champ:i===0?'Malphite':'Ashe'}));
  const games=Array.from({length:31},(_,i)=>game(i,input.map((r,j)=>i<30&&j===0?{...r,damage:55000}:i<30&&j===5?{...r,damage:5000,d:13}:r)));
  prepareScores(games);
  const a=ranked(games.at(-1))[0];
  assert.equal(a.laneSamples,60);
  assert.equal(a.champSamples,30);
  assert.ok(a.champMix>0&&a.champMix<=.65);
  assert.equal(ranked(games[29])[0].champMix,0);
  const cold=performance(input,scoreContext(games.at(-1)))[0];
  assert.equal(cold.top,a.top);
  const copy=structuredClone(scoreContext(games.at(-1)));
  for(const entry of copy.refs[0])entry.champ='Other';
  assert.ok(performance(input,copy)[0].raw>a.raw);
});
test('damage verification follows the matched player, respects manual edits and flags provisional scores',()=>{
  const data={board:{rows:rows.map((r,i)=>({...r,gold:10000+i,heal:1000}))},
    gold:rows.map((_,i)=>10000+i),damage:rows.map(()=>18000),physical:rows.map(()=>10000),
    magic:rows.map(()=>7000),trueDamage:rows.map(()=>1000)};
  [data.gold[0],data.gold[2]]=[data.gold[2],data.gold[0]];
  data.trueDamage[2]=0;
  const merged=mergeStats(data);
  const result=ranked(game(1,merged));
  assert.equal(result[0].confidence,'확인 필요');
  assert.equal(result[0].provisional,true);
  assert.equal(result[2].confidence,'매우 높음');
  merged[0].edited=new Set(['damage']);
  assert.equal(ranked(game(2,merged))[0].confidence,'높음');
  const minimal=performance(rows.map(({k,d,assists,gold,cs})=>({k,d,assists,gold,cs})));
  assert.ok(minimal.every(r=>r.provisional&&r.confidence==='낮음'));
});
