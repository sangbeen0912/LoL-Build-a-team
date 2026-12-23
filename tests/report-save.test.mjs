import test from 'node:test';
import assert from 'node:assert/strict';
import {CloudStore} from '../src/cloud.js';

const slots=Array.from({length:10},(_,i)=>({player:{id:'p'+i}}));
const base={blue:slots.slice(0,5),red:slots.slice(5),result:'blue',analysis:'old',championPicks:{p0:'Ashe',p1:'Garen'}};
const patch={result:'blue',analysis:'corrected',championPicks:base.championPicks};
function fixture(){
  const store=new CloudStore();
  store.user={uid:'admin'};store.groupId='group';store.ref=(...p)=>p.join('/');
  const env={store,writes:0,doc:{...base,championPicks:{p1:'Garen',p0:'Ashe'}}};
  store.f={
    runTransaction:async(_,fn)=>fn({
      get:async()=>({data:()=>env.doc}),
      update:(ref,body)=>{env.doc={...env.doc,...body};env.writes++},
      set:()=>{}
    }),
    getDocFromServer:async()=>({data:()=>env.doc})
  };
  return env;
}
test('editing damage accepts reordered champion maps and verifies the committed report',async()=>{
  const env=fixture();
  await env.store.saveAnalysis('m',base,patch);
  assert.equal(env.doc.analysis,'corrected');
  assert.equal(env.doc.blue,base.blue);
  assert.equal(env.writes,1);
});
test('competing changes and deleted matches remain protected',async()=>{
  for(const change of [{championPicks:{p0:'Lux',p1:'Garen'}},{result:'red'},{analysis:'different'},{deleted:true}]){
    const env=fixture();
    Object.assign(env.doc,change);
    await assert.rejects(env.store.saveAnalysis('m',base,patch));
    assert.equal(env.writes,0);
  }
});
test('lost readback can be retried without duplicating updates or reporting false success',async()=>{
  const env=fixture(),read=env.store.f.getDocFromServer;
  env.store.f.getDocFromServer=async()=>{throw Error('offline')};
  await assert.rejects(env.store.saveAnalysis('m',base,patch),/확인하지 못했어요/);
  env.store.f.getDocFromServer=async()=>({data:()=>base});
  await assert.rejects(env.store.saveAnalysis('m',base,patch),/달라졌어요/);
  env.store.f.getDocFromServer=read;
  await env.store.saveAnalysis('m',base,patch);
  assert.equal(env.writes,1);
});
