import test from 'node:test';
import assert from 'node:assert/strict';
import {buildMatchStats,mostPlayedChampions,isDeletedMatch,requireActiveMatch} from '../src/match-stats.js';
import {demoState,buildTeams} from '../src/domain.js';
import {signatureChampions} from '../src/champions.js';
import {CloudStore} from '../src/cloud.js';
const roster=demoState().players,result=buildTeams(roster.slice(0,10)).results[0],blue=result.blue[0].player.id,red=result.red[0].player.id;
const fixture=(changes={})=>structuredClone({id:'m',blue:result.blue,red:result.red,metrics:result.metrics,mode:'balance',createdAt:1,result:'blue',championPicks:{[blue]:'Ahri',[red]:'Garen'},...changes});

test('legacy records without deleted and explicit false records remain active',()=>{
 const legacy=fixture(),before=structuredClone(legacy);assert.equal(isDeletedMatch(legacy),false);assert.equal(requireActiveMatch(legacy),legacy);assert.deepEqual(buildMatchStats([legacy]),buildMatchStats([{...legacy,deleted:false}]));assert.deepEqual(legacy,before);
});
test('deleted records are excluded from all three win-rate views and most3',()=>{
 const kept=fixture({id:'kept',championPicks:{[blue]:'Lux'}}),removed=fixture({id:'removed',deleted:true}),before=structuredClone(removed),stats=buildMatchStats([kept,removed]);
 assert.equal(stats.completedMatches,1);assert.equal(stats.participantGames,10);assert.equal(stats.championGames,1);assert.equal(stats.players.find(p=>p.playerId===blue).games,1);assert.deepEqual(stats.champions.map(c=>c.championId),['Lux']);assert.equal(stats.playerChampions.length,1);assert.deepEqual(mostPlayedChampions(stats,blue).map(c=>c.championId),['Lux']);assert.deepEqual(removed,before);
});
test('restoring a match restores the same statistics and champion frequency order without changing signatures',()=>{
 const matches=[fixture({id:'one'}),fixture({id:'two',createdAt:2}),fixture({id:'three',createdAt:3,championPicks:{[blue]:'Lux'}})],profile={...roster.find(p=>p.id===blue),signature:['Garen']},original=structuredClone(matches),initial=buildMatchStats(matches,[profile]);
 matches[0].deleted=true;matches[1].deleted=true;assert.deepEqual(mostPlayedChampions(buildMatchStats(matches),blue).map(c=>c.championId),['Lux']);assert.deepEqual(signatureChampions(profile),['Garen']);
 matches[0].deleted=false;matches[1].deleted=false;assert.deepEqual(buildMatchStats(matches,[profile]),initial);assert.deepEqual(matches.map(({deleted,...m})=>m),original);assert.deepEqual(signatureChampions(profile),['Garen']);
});
test('a deleted newer snapshot cannot change fallback names used by surviving statistics',()=>{
 const kept=fixture(),removed=fixture({id:'newer',createdAt:2,deleted:true});removed.blue[0].player.name='삭제된 경기의 다른 이름';assert.equal(buildMatchStats([kept,removed]).players.find(p=>p.playerId===blue).name,kept.blue[0].player.name);
});
test('deleting a pending match keeps it out of statistics and restoration does not invent a result',()=>{
 const m=fixture({result:null,deleted:true});assert.equal(buildMatchStats([m]).completedMatches,0);m.deleted=false;assert.equal(buildMatchStats([m]).completedMatches,0);assert.equal(m.result,null);
});
function fakeStore(match=fixture()) {
 const store=new CloudStore();store.db={};store.groupId='group';store.user={uid:'admin'};store.ref=(...p)=>p.join('/');let data=match?structuredClone(match):null;const writes=[],activities=[];
 store.f={runTransaction:async(_,fn)=>{const updates=[],sets=[];await fn({get:async()=>({exists:()=>!!data,data:()=>structuredClone(data)}),update:(path,patch)=>updates.push({path,patch}),set:(path,value)=>sets.push({path,value})});for(const change of updates){data={...data,...change.patch};writes.push(change);}activities.push(...sets);}};
 return {store,writes,activities,get data(){return data;}};
}
test('cloud deletion and restoration patch only the flag and actor, preserving the full confirmed snapshot',async()=>{
 const initial=fixture(),env=fakeStore(initial);await env.store.setMatchDeleted('m',true);assert.equal(env.data.deleted,true);assert.deepEqual(env.writes[0],{path:'groups/group/matches/m',patch:{deleted:true,updatedBy:'admin'}});await env.store.setMatchDeleted('m',false);assert.equal(env.data.deleted,false);assert.deepEqual(env.data,{...initial,deleted:false,updatedBy:'admin'});assert.equal(env.activities.length,2);assert.equal(env.activities[0].value.text,'경기 기록 삭제');assert.equal(env.activities[1].value.text,'경기 기록 복원');
});
test('repeat deletion is idempotent and cannot create a missing match',async()=>{
 const env=fakeStore(fixture({deleted:true}));await env.store.setMatchDeleted('m',true);assert.equal(env.writes.length,0);assert.equal(env.activities.length,0);const missing=fakeStore(null);await assert.rejects(()=>missing.store.setMatchDeleted('missing',true),/찾지 못/);assert.equal(missing.writes.length,0);
});
test('invalid deletion values are rejected before writing',async()=>{
 const env=fakeStore();for(const value of ['true',1,null,undefined])await assert.rejects(()=>env.store.setMatchDeleted('m',value),/삭제 상태/);assert.equal(env.writes.length,0);
});
test('deleted match results and champion picks cannot be edited until restored',async()=>{
 const env=fakeStore(fixture({deleted:true}));assert.throws(()=>requireActiveMatch(env.data),/복원/);await assert.rejects(()=>env.store.setMatchResult('m','red'),/복원/);await assert.rejects(()=>env.store.saveMatchChampions('m',{[blue]:'Lux'},env.data.championPicks),/복원/);assert.equal(env.writes.length,0);assert.equal(env.activities.length,0);await env.store.setMatchDeleted('m',false);await env.store.setMatchResult('m','red');await env.store.saveMatchChampions('m',{[blue]:'Lux',[red]:'Garen'},env.data.championPicks);assert.equal(env.data.result,'red');assert.equal(env.data.championPicks[blue],'Lux');
});
test('visibility transactions retain their original group and actor across asynchronous account changes',async()=>{
 const store=new CloudStore();store.db={};store.groupId='original';store.user={uid:'first'};store.ref=(...p)=>p.join('/');const writes=[];store.f={runTransaction:async(_,fn)=>fn({get:async()=>{store.groupId='other';store.user={uid:'second'};return {exists:()=>true,data:()=>fixture()};},update:(path,data)=>writes.push({path,data}),set:(path,data)=>writes.push({path,data})})};await store.setMatchDeleted('m',true);assert.equal(writes[0].path,'groups/original/matches/m');assert.deepEqual(writes[0].data,{deleted:true,updatedBy:'first'});assert.ok(writes[1].path.startsWith('groups/original/activity/'));assert.equal(writes[1].data.actorUid,'first');
});
