import test from 'node:test';
import assert from 'node:assert/strict';
import {playerSaveError} from '../src/auth.js';
import {CloudStore} from '../src/cloud.js';
import {playerCases} from './player-rules.mjs';

test('저장 거절 안내는 권한 부족으로 단정하지 않고 계정별 확인 방법을 표시',()=>{
  const error={code:'permission-denied'};
  assert.match(playerSaveError(error,true),/저장 규칙/);
  assert.match(playerSaveError(error,false),/연결된 프로필/);
  assert.match(playerSaveError({code:'unauthenticated'},false),/다시 로그인/);
  assert.equal(playerSaveError({code:'unavailable'},true),null);
});

test('최대 입력 프로필의 저장은 멤버 한 명과 활동 기록만 변경',async()=>{
  const data=playerCases().find(x=>x.name==='admin max update').t.request.resource.data;
  const player={id:'test',...data},copy=structuredClone(player);
  const writes=[];
  const store=new CloudStore();
  store.groupId='g';
  store.user={uid:'a'};
  store.ref=(...path)=>path.join('/');
  store.f={writeBatch:()=>({set:(path,value)=>writes.push({path,value}),commit:async()=>{}})};
  await store.savePlayer(player);
  assert.deepEqual(player,copy);
  assert.equal(writes.length,2);
  assert.equal(writes[0].path,'groups/g/players/test');
  assert.match(writes[1].path,/^groups\/g\/activity\//);
  const saved=writes[0].value;
  assert.deepEqual(saved,{...data,updatedAt:saved.updatedAt});
  assert.deepEqual([saved.stats.length,saved.aliases.length,saved.signature.length],[5,5,3]);
});
