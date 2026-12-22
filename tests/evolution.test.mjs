import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,buildTeams} from '../src/domain.js';
import {collectTitles,catalog,describe} from '../src/titles.js';
import {computeLeague} from '../src/league.js';
import {champions} from '../src/champions.js';
import {prepareReport} from '../src/analysis.js';
import {changeDisplay} from '../src/cloud.js';
import {standingsFor,evolutions,tracks} from '../src/evolution.js';
import {growth,trackDetail} from '../src/evolution-view.js';

const team=buildTeams(demoState().players.slice(0,10)).results[0];
const id=team.blue[0].player.id;
const games=Array.from({length:12},(_,i)=>({...team,id:'m'+i,createdAt:i+1,result:'blue',championPicks:{[id]:'Leona'}}));
const collect=(ms,events)=>collectTitles(computeLeague(ms,events));
const person=ms=>collect(ms).get(id);
const final='evo:pick-Leona:3';

test('official names are populated for every champion and legacy definitions are distinct',()=>{
  assert.equal(describe(final,[]).name,'여명의 빛');
  assert.equal(describe('evo:pick-Viego:3',[]).name,'몰락한 왕');
  const names=new Set(catalog.map(c=>c.name));
  for(const c of evolutions.values()){assert.ok(!names.has(c.name),c.name);names.add(c.name)}
  for(const c of champions){
    assert.ok(c.title?.trim());
    assert.equal(tracks.get('pick-'+c.id).stages.at(-1).name,c.title);
  }
});
test('first, second, fourth games, four wins or six games, legacy keys and immutable snapshots',()=>{
  const before=structuredClone(games);
  const p=person(games);
  for(const [i,num] of [1,2,4,4].entries())assert.equal(p.stamps.get('evo:pick-Leona:'+i).at,num);
  assert.ok(p.keys.has('human:Leona'));assert.ok(p.keys.has('win5'));
  assert.equal(person(games.map(m=>({...m,result:'red'}))).stamps.get(final).at,6);
  assert.deepEqual(games,before);
});
test('regular seasons accumulate with separate seasonal marks and tied first place',()=>{
  const events=[{at:6,name:'시즌 2',carry:100}];
  const b=collect(games,events),p=b.get(id);
  assert.deepEqual([...p.evolution.get('games').seasons.values()].map(r=>r.value),[5,7]);
  assert.equal(p.evolution.get('games').value,12);
  assert.equal(p.stamps.get('evo:path-wins:0').at,10);
  assert.deepEqual(standingsFor(b,id,'evo:games:0'),{count:10,order:1,rank:1,top:true});
  assert.equal(standingsFor(b,id,final).count,1);
  assert.match(trackDetail('pick-Leona',id,[],b,computeLeague(games,events).periods,[]),/시즌 2 · 7경기/);
});
test('unconfirmed, deleted, missing picks, missing analysis and off-season never count as evidence',()=>{
  const a=person([{...games[0],deleted:true},{...games[1],result:null},{...games[2],championPicks:{}}]);
  assert.equal(a.evolution.get('games').value,1);
  assert.ok(!a.evolution.has('pick-Leona'));assert.ok(!a.evolution.has('kills'));
  assert.equal(collect(games,[{at:4,name:'',carry:0}]).get(id).evolution.get('games').value,3);
  assert.doesNotMatch(growth('growth',a,a.keys,id),/불멸자|secret-immortal/);
  assert.throws(()=>trackDetail('secret-immortal',id,[],new Map([[id,a]]),[],[]));
});
test('separate branches and hidden upgrades use actual reports and survive streak endings',()=>{
  const rows=[...team.blue,...team.red].map(({player},i)=>({id:player.id,champ:champions[i].id,k:i===0?25:i===6?15:0,d:i===0?0:i===5?15:3,assists:20,cs:100,gold:i===0?21000:10000,vision:5}));
  const analyzed=games.map(m=>({...m,...prepareReport(m,rows,'blue','30:00')}));
  const p=person(analyzed);
  for(const k of ['path-kills:0','path-wins:0','path-helps:0','secret-kills:0','secret-mvp:0','secret-immortal:0'])assert.ok(p.keys.has('evo:'+k),k);
  assert.equal(p.stamps.get('evo:secret-kills:0').at,4);
  assert.equal(p.stamps.get('evo:secret-immortal:0').at,5);
  assert.deepEqual(computeLeague(analyzed).changes,computeLeague(analyzed.map(({analysis,...x})=>x)).changes);
});
test('display pins are independent of the equipped title and limited to three',()=>{
  let b={key:'home'};
  for(const key of ['win5','win10',final])b=changeDisplay(b,key,true);
  assert.throws(()=>changeDisplay(b,'ruler',true));
  assert.equal(b.key,'home');assert.equal(changeDisplay(b,'').pins.length,3);
  assert.deepEqual(changeDisplay(b,final,true).pins,['win5','win10']);
});
