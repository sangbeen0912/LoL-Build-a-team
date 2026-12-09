import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSignup,authError,resetConfirmation} from '../src/auth.js';
import {CloudStore} from '../src/cloud.js';
const valid={displayName:'협곡친구',email:'friend@example.com',password:'test-only-password',confirmation:'test-only-password'};
test('signup rejects a mismatched confirmation before creating an account',()=>{
  assert.match(validateSignup({...valid,confirmation:'different'}),/서로 달라/);
  assert.equal(validateSignup(valid),null);
});
test('signup bounds nickname and password and checks an email address',()=>{
  for(const change of [{displayName:' '},{displayName:'가'.repeat(21)},{email:'not-an-email'},{password:'short'},{password:'a'.repeat(129)}])assert.ok(validateSignup({...valid,...change}));
});
test('sign-in errors never reveal whether an email is registered',()=>{
  assert.equal(authError({code:'auth/user-not-found'}),authError({code:'auth/wrong-password'}));
  assert.equal(authError({code:'auth/invalid-credential'}),authError({code:'auth/wrong-password'}));
  assert.match(resetConfirmation,/가입된 이메일이라면/);
});
test('popup and connectivity failures have actionable Korean messages',()=>{
  assert.match(authError({code:'auth/popup-blocked'}),/팝업/);
  assert.match(authError({code:'auth/network-request-failed'}),/네트워크/);
  assert.equal(authError({code:'unknown'}),null);
});
test('signup finishes setting the nickname before handing the account to the app',async()=>{
  const events=[],user={uid:'test-only'},store=new CloudStore();store.auth={};
  store.a={createUserWithEmailAndPassword:async(_,email)=>{assert.equal(email,'friend@example.com');events.push('created');return {user};},updateProfile:async(u,data)=>{assert.equal(u,user);assert.equal(data.displayName,'협곡친구');events.push('profile');},sendEmailVerification:async()=>events.push('verification')};
  const result=await store.emailLogin(' friend@example.com ','unused-test-password',true,' 협곡친구 ');
  assert.deepEqual(events,['created','profile','verification']);assert.equal(result.verificationSent,true);
});
test('a verification mail failure does not turn an already created account into a failed signup',async()=>{
  const store=new CloudStore();store.auth={};store.a={createUserWithEmailAndPassword:async()=>({user:{uid:'test-only'}}),updateProfile:async()=>{},sendEmailVerification:async()=>{throw new Error('network');}};
  const result=await store.emailLogin('friend@example.com','unused-test-password',true,'협곡친구');assert.equal(result.verificationSent,false);assert.equal(result.user.uid,'test-only');
});
test('password reset keeps the response identical for unregistered addresses',async()=>{
  const store=new CloudStore();store.auth={};store.a={sendPasswordResetEmail:async()=>{throw Object.assign(new Error(),{code:'auth/user-not-found'});}};
  await assert.doesNotReject(store.resetPassword('test-only@example.invalid'));
  store.a.sendPasswordResetEmail=async()=>{throw Object.assign(new Error(),{code:'auth/network-request-failed'});};
  await assert.rejects(store.resetPassword('test-only@example.invalid'),{code:'auth/network-request-failed'});
});
function watcherFixture(){
  const emissions=[],callbacks=[],pending=[],store=new CloudStore(()=>{},(...data)=>emissions.push(data),()=>{});
  store.user={uid:'user-a'};store.db={};
  store.f={doc:(_, ...parts)=>parts.join('/'),collection:(_, ...parts)=>parts.join('/'),query:x=>x,orderBy:()=>{},limit:()=>{},
    getDoc:()=>new Promise(resolve=>pending.push(resolve)),onSnapshot:(_,callback)=>{callbacks.push(callback);return ()=>{};}};
  return {store,emissions,callbacks,pending};
}
test('a slower previous group cannot replace a newly opened group',async()=>{
  const {store,callbacks,pending}=watcherFixture(),member={exists:()=>true,data:()=>({role:'member'})};
  const first=store.watchGroup('old-group'),second=store.watchGroup('new-group');
  pending[1](member);assert.equal(await second,true);assert.equal(callbacks.length,6);
  pending[0](member);assert.equal(await first,false);assert.equal(callbacks.length,6);assert.equal(store.groupId,'new-group');
});
test('queued snapshots cannot expose a previous account or signed-out group',async()=>{
  const {store,emissions,callbacks,pending}=watcherFixture();const opening=store.watchGroup('private-group');
  pending[0]({exists:()=>true,data:()=>({role:'member'})});await opening;
  const groupSnapshot={data:()=>({name:'private name'})};callbacks[0](groupSnapshot);assert.equal(emissions.length,1);
  store.user={uid:'user-b'};callbacks[0](groupSnapshot);assert.equal(emissions.length,1);
  store.stop();store.user=null;callbacks[0](groupSnapshot);assert.equal(emissions.length,1);
});
