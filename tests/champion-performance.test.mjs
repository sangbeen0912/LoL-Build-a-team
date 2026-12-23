import test from 'node:test';
import assert from 'node:assert/strict';
import {champions} from '../src/champions.js';
import {profiles} from '../src/data/evaluation-profiles.js';
import {performance} from '../src/performance.js';
import {scoreDetail} from '../src/score-view.js';

const sample={time:'30:00',k:7,d:4,assists:7,damage:24000,taken:22000,
  blocked:15000,cc:22,vision:24,wards:8,clears:3,towers:1,cs:200,gold:13000,heal:5000};
const evaluate=(champ,patch={})=>performance(Array.from({length:10},()=>({...sample,champ,...patch}))).slice(0,5);
const part=(r,label)=>r.parts.find(p=>p.label===label);
test('every roster champion has exactly one kit and valid five-lane scores',()=>{
  assert.deepEqual(profiles.map(p=>p[0]).sort(),champions.map(c=>c.id).sort());
  for(const {id} of champions){
    for(const row of evaluate(id)){
      assert.ok(row.reason&&row.control&&row.healing&&row.role!=='라인 기본',id);
      assert.ok(Number.isFinite(row.raw)&&row.raw>=0&&row.raw<=10,id);
      assert.ok(Math.abs(row.parts.reduce((sum,p)=>sum+p.weight,0)-100)<1e-8,id);
      for(const p of row.parts){
        assert.equal(p.actual.length,p.refs.length,id);
        assert.ok(p.refs.every(n=>Number.isFinite(n)&&n>0),id);
        assert.ok(p.weight>0&&Number.isFinite(p.score)&&!row.excluded.includes(p.label),id);
      }
    }
    for(const r of evaluate(id,{time:'',damage:null,cc:null,taken:null})){
      assert.ok(r.provisional&&Number.isFinite(r.raw),id);
    }
  }
});
test('incidental or absent crowd control never penalizes assassins or appears in weak points',()=>{
  for(const id of ['Naafiri','Katarina','Talon','Zed','MasterYi','Ezreal']){
    const max=evaluate(id,{cc:999});
    for(const cc of [0,null]){
      evaluate(id,{cc}).forEach((row,i)=>{
        assert.equal(row.raw,max[i].raw);
        assert.equal(row.filled,max[i].filled);
        assert.equal(row.confidence,max[i].confidence);
        assert.equal(part(row,'군중 제어'),undefined);
        const html=scoreDetail({...row,champ:id,i,name:'qa',rank:1});
        assert.match(html,/평가 제외[^<]*군중 제어/);
        assert.doesNotMatch(html,/보완할 점[^<]*군중 제어/);
      });
    }
  }
});
test('engage, support, split and marksman kits reward different abilities',()=>{
  for(const id of ['Soraka','Yuumi']){
    const s=evaluate(id)[4];
    assert.equal(part(s,'탱킹'),undefined);
    assert.equal(part(s,'성장력'),undefined);
    assert.equal(s.raw,evaluate(id,{damage:0,cs:999,taken:1})[4].raw);
    assert.ok(part(s,'회복').weight>0);
  }
  for(const id of ['Leona','Nautilus']){
    const s=evaluate(id)[4];
    assert.ok(part(s,'군중 제어').weight>part(s,'분당 피해량').weight);
    assert.ok(part(s,'탱킹').weight>part(s,'분당 피해량').weight);
  }
  assert.ok(evaluate('Ashe',{cc:45})[3].raw>evaluate('Ashe',{cc:0})[3].raw);
  for(const id of ['Fiora','Tryndamere','Yorick']){
    const [top,jungle]=evaluate(id);
    assert.ok(part(top,'포탑 파괴').weight>part(top,'킬 관여율').weight);
    assert.ok(part(jungle,'킬 관여율').weight>part(top,'킬 관여율').weight);
  }
  assert.notEqual(part(evaluate('Ezreal')[3],'분당 피해량').refs[0],
    part(evaluate('Ashe')[3],'분당 피해량').refs[0]);
});
test('unknown legacy champion keeps lane defaults and cannot affect later calls',()=>{
  const before=evaluate(undefined);
  evaluate('Lulu');evaluate('Malphite');
  assert.deepEqual(evaluate('removed-legacy-id'),before);
  assert.ok(before.every(r=>r.role==='라인 기본'&&Number.isFinite(r.raw)));
});
