import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTeams,demoState,swapAssignments,arrangementError,optimizeTeamLanes} from '../src/domain.js';
import {computeLeague,draftOptions} from '../src/league.js';
import {prepareReport} from '../src/analysis.js';
import {champions} from '../src/champions.js';
import {createRematchDraft} from '../src/match-management.js';
import {collectTitles,catalog,describe,customKey} from '../src/titles.js';
import {collection} from '../src/title-view.js';
import {CloudStore} from '../src/cloud.js';

const roster=demoState().players.slice(0,10);
const draft=buildTeams(roster).results[0],blue=draft.blue[0].player,red=draft.red[0].player;
const match=(time,result='blue')=>({...structuredClone(draft),createdAt:time,id:String(time),result,championPicks:{[blue.id]:'Ahri'}});
const run=Array.from({length:20},(_,i)=>match(i+1));
const keys=(games,player=blue,events=[])=>collectTitles(computeLeague(games,events)).get(player.id)?.keys||new Set();

test('retroactive awards survive performance decline and never change confirmed snapshots',()=>{
  const before=structuredClone(run);
  const earned=keys(run);
  for(const key of ['ruler','win5','win10','lane0','main','human:Ahri','ban','soul','pair','counter','nemesis','bully','enemy','home'])assert.ok(earned.has(key),key);
  assert.equal(describe('human:Ahri',[]).name,'인간 아리');
  assert.ok(!earned.has('attendance'));
  assert.ok(!earned.has('vision'));
  const decline=keys([...run,...run.map((_,i)=>match(i+30,'red'))]);
  for(const key of earned)assert.ok(decline.has(key));
  assert.deepEqual(before,run);
  const losses=keys(run,red);
  for(const key of ['loss5','loss10','discord','divorce'])assert.ok(losses.has(key));
  assert.ok(keys([...run.slice(0,5),...run.slice(5,10).map(m=>({...m,result:'red'}))],red).has('comeback'));
});
test('deleted, cancelled and off-season matches do not create new awards',()=>{
  assert.equal(keys([{...match(1),deleted:true},match(2,null),...run.slice(2,6)]).has('win5'),false);
  const events=[{at:2,name:'둘',carry:100},{at:4,name:'',carry:0}];
  assert.equal(keys(run,blue,events).has('main'),false);
  assert.equal(keys(run.slice(0,5)).has('win5'),true);
});
test('season trophies are awarded to tied winners only at the closing boundary',()=>{
  const events=[{at:24,name:'시즌 2',carry:100}];
  const league=computeLeague(run,events),books=collectTitles(league);
  for(const {player} of draft.blue){
    const owned=books.get(player.id).keys;
    for(const i of [0,1,8,10])assert.ok(owned.has('season:0:'+i));
    assert.ok(owned.has('attendance'));
    assert.ok(!owned.has('season:0:2'));
  }
  assert.ok(!books.get(red.id).keys.has('season:0:0'));
  assert.equal(describe('season:0:0',league.periods).name,'시즌 1 최다승');
});
test('MVP, ACE, hidden and comedy awards require actual analysis data',()=>{
  const games=run.slice(0,10).map(m=>{
    const rows=[...m.blue,...m.red].map(({player},i)=>({id:player.id,champ:champions[i].id,k:i===0?23:i===6?15:0,d:i===0?0:i===5?15:3,assists:1,cs:100,gold:i===0?21000:10000,vision:5}));
    return {...m,...prepareReport(m,rows,'blue','25:00')};
  });
  const main=keys(games);
  assert.ok(main.has('secret1'));assert.ok(main.has('disaster'));assert.ok(main.has('vision'));
  assert.ok(keys(games,red).has('donate'));
  assert.ok(keys(games,draft.red[1].player).has('tears'));
  assert.ok(keys(games,draft.red[1].player).has('unlucky'));
  assert.ok(!keys(run).has('secret1'));
});
test('collection hides secret conditions and renders only current profile inventory',()=>{
  const visible=collection({person:blue,books:[{id:blue.id,keys:['loss5']},{id:red.id,keys:[customKey('다른 계정',1)]}],earned:new Map(),periods:[],equipped:new Map(),filter:'all'});
  assert.match(visible,/장착/);assert.match(visible,/\?\?\?/);
  assert.doesNotMatch(visible,/무결점|다른 계정/);
  assert.equal(new Set(catalog.map(c=>c.key)).size,catalog.length);
  assert.throws(()=>customKey('   ',1));
  assert.throws(()=>customKey('이름',5));
  assert.equal(describe(customKey('내전왕',2),[]).name,'내전왕');
});
test('disabled lanes cannot be assigned by generator, lock, swaps, optimization or rematch',()=>{
  const players=structuredClone(roster);
  const p=players.find(p=>p.id===blue.id),stat=p.stats.find(s=>s.lane==='top');
  stat.disabled=true;
  for(const option of buildTeams(players).results)assert.ok(![...option.blue,...option.red].some(e=>e.player.id===p.id&&e.lane==='top'));
  assert.match(buildTeams(players,{locks:{[p.id]:'top'}}).error,/비활성/);
  assert.throws(()=>draftOptions(players,{locks:{[p.id]:'top'}},[p.id]),/비활성/);
  assert.throws(()=>createRematchDraft(match(1),players),/비활성/);
  const broken=structuredClone(draft);
  broken.blue[0].player=p;
  assert.match(arrangementError(broken),/비활성/);
  assert.throws(()=>optimizeTeamLanes(broken),/비활성/);
  const swap=structuredClone(draft);
  swap.blue[0].player.stats.push({lane:'mid',tier:'골드',division:3,disabled:true});
  swap.blue[2].player.stats.push({lane:'top',tier:'골드',division:3});
  assert.throws(()=>swapAssignments(swap,p.id,swap.blue[2].player.id),/비활성/);
  stat.disabled=false;
  assert.equal(createRematchDraft(match(1),players).blue[0].stat.tier,stat.tier);
  p.stats.forEach(s=>s.disabled=true);
  assert.match(buildTeams(players).error,/활성 라인/);
});
test('private subscriptions stop when the account changes or title scope changes',()=>{
  const callbacks=[],emits=[],store=new CloudStore(null,(...d)=>emits.push(d),assert.fail);
  store.user={uid:'owner'};store.groupId='one';
  store.f={doc:(_, ...p)=>p.join('/'),collection:(_, ...p)=>p.join('/'),onSnapshot:(path,opts,cb)=>{callbacks.push({path,cb});return ()=>{}}};
  store.watchHonors(true,'p');store.watchHonors(false,'p');
  const snapshot={metadata:{fromCache:false},docs:[]};
  callbacks[1].cb(snapshot);assert.equal(emits.length,0);
  assert.equal(callbacks[3].path,'groups/one/titleBooks/p');
  callbacks[2].cb(snapshot);assert.equal(emits.length,1);
  store.stop();callbacks[2].cb(snapshot);assert.equal(emits.length,1);
});
