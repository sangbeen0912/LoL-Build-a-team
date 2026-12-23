import test from 'node:test';
import assert from 'node:assert/strict';
import {ScanSession,stats,damageWarnings} from '../src/scan-session.js';
import {locate} from '../src/capture-scan.js';
import {patterns} from '../src/data/result-patterns.js';

const line=n=>Array(10).fill(n);
test('full labels separate champion damage, all targets, damage taken and gold spent',()=>{
  for(const [key,[x,,rows]] of Object.entries(patterns.labels)){
    const a=new Uint8Array(1280*40);
    rows.forEach((row,i)=>a.set([...row].map(Number),1280*(10+i)+x));
    const ignored=['enemy','spent','takenPhysical','takenMagic','takenTrue'].includes(key);
    assert.deepEqual(Object.keys(locate(a,1280,40)),ignored?[]:[key],key);
  }
});
test('two consecutive readings lock each stat independently and fill holes including zero',()=>{
  for(const k of stats){
    const s=new ScanSession(),a={[k]:[0,null,...Array(8).fill(1)]};
    s.add(a,true);s.add({},true);s.add(a,true);
    assert.equal(s.data[k],undefined);
    s.add(a,true);
    assert.deepEqual(s.data[k],a[k]);
    s.add({[k]:line(42)},true);s.add({[k]:line(42)},true);
    assert.deepEqual(s.data[k],[0,42,...Array(8).fill(1)]);
    s.add({[k]:line(88)});
    assert.equal(s.data[k][0],0);
  }
});
test('scoreboard ignores changing crops but rejects changing numbers and locks after confirmation',()=>{
  const s=new ScanSession();
  for(const k of [1,2])s.add({board:{rows:[{k,crop:{}}]}},true);
  assert.equal(s.data.board,undefined);
  s.add({board:{rows:[{k:2,crop:{id:3}}]}},true);
  s.add({board:{rows:[]}});
  assert.equal(s.data.board.rows[0].k,2);
});
test('damage check tolerates rounding and never substitutes a subtype',()=>{
  const s=new ScanSession();
  s.add({damage:[27684,100,10],physical:[1209,0,0],magic:[21733,55,null],trueDamage:[4741,0,1]});
  assert.deepEqual(damageWarnings(s.data),[2]);
  assert.equal(s.data.damage[0],27684);
});
test('retry is scoped, cancellable, and preserves unconfirmed cells',()=>{
  const s=new ScanSession();
  s.add({vision:line(10),damage:line(20),gold:line(30)});
  s.retry('vision');
  s.add({vision:line(22)});
  s.retry('');
  assert.equal(s.data.vision[0],10);
  s.retry('vision');
  const frame={vision:[0,null,...Array(8).fill(45)],damage:line(999),gold:line(555)};
  s.add(frame,true);
  assert.equal(s.finish(),false);
  s.add(frame,true);
  assert.equal(s.finish(),true);
  assert.deepEqual(s.data.vision,[0,10,...Array(8).fill(45)]);
  assert.deepEqual(s.data.damage,line(20));
  assert.deepEqual(s.data.gold,line(30));
});
test('retry can wait for the player alignment image without replacing saved values',()=>{
  const s=new ScanSession();
  s.add({damage:line(100)});
  s.retry('damage');
  s.add({damage:line(200)});
  assert.equal(s.finish(),false);
  assert.equal(s.data.damage[0],100);
  assert.equal(s.add({gold:line(300)}),true);
  assert.equal(s.finish(),true);
  assert.equal(s.data.damage[0],200);
});
