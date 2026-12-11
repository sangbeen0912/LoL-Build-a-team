import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {requireDeletedMatch} from '../src/match-management.js';
const app=fs.readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
const begin=app.indexOf('async function permanentlyDeleteMatch('),end=app.indexOf('\nfunction statisticsPage',begin);
assert.ok(begin>=0&&end>begin);
function context(){
  const calls=[],kept={id:'kept',deleted:false,result:'blue',championPicks:{p:'Ahri'}},removed={id:'removed',deleted:true,result:'red'};
  const env={groupId:null,user:null,isAdmin:()=>true,pendingMatchDeletion:{id:'removed',kind:'permanent',groupId:null,uid:undefined},state:{matches:[kept,removed]},matchEditor:null,requireDeletedMatch,addActivity:text=>calls.push(text),persist:()=>calls.push('persist'),modal:{close:()=>calls.push('close')},render:()=>calls.push('render'),toast:text=>calls.push(text),clearMatchEditor:()=>calls.push('clear'),cloud:{},calls};
  vm.createContext(env);vm.runInContext(app.slice(begin,end),env);return env;
}
test('the local permanent-delete handler removes only its confirmed deleted target',async()=>{
  const env=context(),original=structuredClone(env.state.matches[0]);await env.permanentlyDeleteMatch('removed');
  assert.equal(env.state.matches.length,1);assert.deepEqual(env.state.matches[0],original);assert.equal(env.pendingMatchDeletion,null);
  assert.ok(env.calls.includes('persist'));assert.ok(env.calls.includes('close'));
});
test('permanent confirmation cannot be reused across target, group, account or soft-delete dialogs',async()=>{
  for(const patch of [{id:'other'},{kind:'soft'},{groupId:'other'},{uid:'other'}]){
    const env=context();Object.assign(env.pendingMatchDeletion,patch);await assert.rejects(()=>env.permanentlyDeleteMatch('removed'),/확인창/);assert.equal(env.state.matches.length,2);assert.deepEqual(env.calls,[]);
  }
});
test('permission loss or a restored target blocks permanent deletion before any write',async()=>{
  const noAdmin=context();noAdmin.isAdmin=()=>false;await assert.rejects(()=>noAdmin.permanentlyDeleteMatch('removed'),/운영자/);assert.deepEqual(noAdmin.calls,[]);
  const restored=context();restored.state.matches[1].deleted=false;await assert.rejects(()=>restored.permanentlyDeleteMatch('removed'),/먼저 다시 삭제/);assert.deepEqual(restored.calls,[]);
});
test('a cloud deletion completed after switching groups cannot close the new group dialog',async()=>{
  const env=context();env.groupId='first';env.user={uid:'admin'};env.pendingMatchDeletion={id:'removed',kind:'permanent',groupId:'first',uid:'admin'};
  const otherPending={id:'new',kind:'soft',groupId:'second',uid:'other'};
  env.cloud.permanentlyDeleteMatch=async id=>{assert.equal(id,'removed');env.groupId='second';env.user={uid:'other'};env.pendingMatchDeletion=otherPending;};
  await env.permanentlyDeleteMatch('removed');assert.equal(env.pendingMatchDeletion,otherPending);assert.deepEqual(env.calls,[]);
});
