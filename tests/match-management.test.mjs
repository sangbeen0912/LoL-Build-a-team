import test from 'node:test';
import assert from 'node:assert/strict';
import {createRematchDraft,createPendingMatch,requireDeletedMatch} from '../src/match-management.js';
import {demoState,buildTeams,summarize} from '../src/domain.js';
import {buildMatchStats} from '../src/match-stats.js';
import {CloudStore} from '../src/cloud.js';
const roster=demoState().players.slice(0,10);
const result=buildTeams(roster).results[0];
const source=()=>structuredClone({...result,id:'original',createdAt:100,result:'blue',mode:'balance',championPicks:{[result.blue[0].player.id]:'Ahri'}});

test('rematch uses the same people and lanes with current names and tiers and clears all played data',()=>{
  const match=source(),before=structuredClone(match),current=structuredClone(roster),id=match.blue[0].player.id;
  const p=current.find(p=>p.id===id);p.name='새 이름';p.stats.find(s=>s.lane==='top').tier='아이언';
  const draft=createRematchDraft(match,current);
  for(const color of ['blue','red'])assert.deepEqual(draft[color].map(e=>[e.player.id,e.lane]),match[color].map(e=>[e.player.id,e.lane]));
  assert.equal(draft.blue[0].player.name,'새 이름');assert.equal(draft.blue[0].stat.tier,'아이언');
  assert.equal(draft.result,null);assert.deepEqual(draft.championPicks,{});assert.equal(draft.id,undefined);
  assert.deepEqual(draft.metrics,summarize(draft.blue,draft.red));assert.deepEqual(match,before);
  draft.blue[0].player.name='초안 변경';draft.blue[0].stat.tier='브론즈';assert.equal(p.name,'새 이름');assert.equal(p.stats.find(s=>s.lane==='top').tier,'아이언');
});
test('new confirmation whitelists snapshots and never inherits old IDs, winners, deletion or champion picks',()=>{
  const match=source(),before=structuredClone(match),draft=createRematchDraft(match,roster);
  Object.assign(draft,{id:'bad-id',result:'red',deleted:true,championPicks:{[result.blue[0].player.id]:'Lux'},updatedBy:'old-user'});
  const next=createPendingMatch(draft,{id:'new-match',createdAt:200,mode:'preference'});
  assert.deepEqual(Object.keys(next).sort(),['id','blue','red','metrics','createdAt','result','championPicks','mode'].sort());
  assert.equal(next.id,'new-match');assert.equal(next.createdAt,200);assert.equal(next.result,null);assert.deepEqual(next.championPicks,{});assert.equal(next.deleted,undefined);
  assert.deepEqual(buildMatchStats([match,next]),buildMatchStats([match]));assert.deepEqual(match,before);
  draft.blue[0].player.name='late draft edit';assert.notEqual(next.blue[0].player.name,'late draft edit');
});
test('missing or archived people and removed lanes stop reusing a match without reviving old data',()=>{
  const match=source(),before=structuredClone(match),id=match.blue[0].player.id;
  assert.throws(()=>createRematchDraft(match,roster.filter(p=>p.id!==id)),/복원/);
  assert.throws(()=>createRematchDraft(match,roster.map(p=>p.id===id?{...p,archived:true}:p)),/보관/);
  assert.throws(()=>createRematchDraft(match,roster.map(p=>p.id===id?{...p,stats:p.stats.filter(s=>s.lane!=='top')}:p)),/탑 라인·티어/);
  assert.throws(()=>createRematchDraft({...match,deleted:true},roster),/복원/);
  const bad=structuredClone(match);bad.red[0]=bad.blue[0];assert.throws(()=>createRematchDraft(bad,roster),/참가자/);
  assert.deepEqual(match,before);
});
test('pending and legacy matches can be reused without invented actual champions',()=>{
  const match=source();match.result=null;delete match.championPicks;match.blue[0].player.most3=['Ahri'];
  const draft=createRematchDraft(match,roster);assert.equal(draft.result,null);assert.deepEqual(draft.championPicks,{});
});

function fake(initial){
  const store=new CloudStore();store.db={};store.groupId='first-group';store.user={uid:'admin'};store.ref=(...p)=>p.join('/');
  let data=initial?structuredClone(initial):null;const deleted=[],activities=[],updates=[];
  store.f={runTransaction:async(_,fn)=>{
    const mutations=[];await fn({get:async()=>({exists:()=>!!data,data:()=>structuredClone(data)}),delete:path=>mutations.push(()=>{deleted.push(path);data=null;}),set:(path,value)=>mutations.push(()=>activities.push({path,value})),update:(...args)=>updates.push(args)});
    mutations.forEach(fn=>fn());
  }};
  return {store,deleted,activities,updates,get data(){return data;},set data(next){data=next;}};
}
test('permanent removal deletes only an already-deleted match and logs no snapshots',async()=>{
  const match={...source(),deleted:true},env=fake(match);await env.store.permanentlyDeleteMatch('original');
  assert.equal(env.data,null);assert.deepEqual(env.deleted,['groups/first-group/matches/original']);assert.equal(env.updates.length,0);
  assert.equal(env.activities.length,1);assert.deepEqual(Object.keys(env.activities[0].value).sort(),['actorUid','createdAt','text']);
  assert.equal(env.activities[0].value.actorUid,'admin');assert.equal(env.activities[0].value.text,'삭제한 경기 기록 영구 삭제');
  assert.deepEqual(buildMatchStats([source(),match]),buildMatchStats([source()]));
});
test('active, restored, legacy, invalid and missing records cannot be permanently removed',async()=>{
  for(const match of [source(),{...source(),deleted:false},{...source(),deleted:'true'},null]){
    const env=fake(match);await assert.rejects(()=>env.store.permanentlyDeleteMatch('original'),/삭제한 기록만|찾지 못/);assert.equal(env.deleted.length,0);assert.equal(env.activities.length,0);
  }
  assert.throws(()=>requireDeletedMatch(source()),/먼저 다시 삭제/);
});
test('permanent removal retains its original group and actor across an asynchronous account change',async()=>{
  const env=fake({...source(),deleted:true});let seen;
  env.store.f.runTransaction=async(_,fn)=>fn({get:async()=>{env.store.groupId='second-group';env.store.user={uid:'other'};return {exists:()=>true,data:()=>({...source(),deleted:true})};},delete:path=>seen=path,set:(path,value)=>env.activities.push({path,value})});
  await env.store.permanentlyDeleteMatch('original');assert.equal(seen,'groups/first-group/matches/original');assert.ok(env.activities[0].path.startsWith('groups/first-group/activity/'));assert.equal(env.activities[0].value.actorUid,'admin');
});
test('a transaction retry after concurrent restore refuses permanent removal',async()=>{
  const env=fake({...source(),deleted:true});let attempts=0,deleted=false;
  env.store.f.runTransaction=async(_,fn)=>{
    for(const isRetry of [false,true]){attempts++;await fn({get:async()=>({exists:()=>true,data:()=>({...source(),deleted:!isRetry})}),delete:()=>{if(isRetry)deleted=true;},set:()=>{}});}
  };
  await assert.rejects(()=>env.store.permanentlyDeleteMatch('original'),/먼저 다시 삭제/);assert.equal(attempts,2);assert.equal(deleted,false);
});
