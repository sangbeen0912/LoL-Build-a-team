import test from 'node:test';
import assert from 'node:assert/strict';
import {LANES,buildTeams,laneStat,points,swapAssignments,arrangementError,optimizeTeamLanes} from '../src/domain.js';
import {choices,setChoices,protection} from '../src/lane-queue.js';
import {computeLeague,laneEstimates} from '../src/league.js';
import {createPendingMatch,createRematchDraft} from '../src/match-management.js';

const stat=(lane,extra={})=>({lane,tier:'골드',division:2,preferred:false,lp:0,...extra});
const roster=()=>Array.from({length:10},(_,i)=>({id:'p'+i,name:'멤버'+i,stats:[stat(LANES[i%5].id)]}));
const all=r=>[...r.blue,...r.red];
const ranked={mode:'ranked'};

test('기존 선호 순서를 읽고 주·부라인 저장 시 티어와 비활성 상태를 보존',()=>{
  const p={stats:[stat('top'),stat('support',{disabled:true,preferred:true}),stat('mid',{tier:'다이아몬드',preferred:true}),stat('adc',{tier:'마스터',lp:200})]};
  const tiers=()=>Object.fromEntries(p.stats.map(({preferred,...s})=>[s.lane,s]));
  const orig=tiers();
  assert.deepEqual(choices(p).map(s=>s.lane),['mid','top']);
  setChoices(p,'adc','mid');
  assert.deepEqual(choices(JSON.parse(JSON.stringify(p))).map(s=>s.lane),['adc','mid']);
  assert.deepEqual(tiers(),orig);
  assert.equal(laneStat(p,'support',ranked),undefined);
  assert.equal(laneStat(p,'top',ranked).estimated,undefined);
  assert.equal(laneStat(p,'top',{mode:'strict'}),undefined);
});

test('기본 편성은 점수 차이가 커도 가능한 주·부라인 10자리를 유지',()=>{
  const ps=roster();
  ps[0].stats=[stat('mid'),stat('top',{tier:'다이아몬드'})];
  const snapshot=structuredClone(ps);
  for(const mode of [undefined,'main','even','strict']){
    const r=buildTeams(ps,mode?{mode}:{}).results[0];
    assert.equal(r.metrics.fill,0);
    assert.equal(r.metrics.secondary,1);
    assert.equal(all(r).find(e=>e.player.id==='p0').stat.tier,'다이아몬드');
  }
  assert.deepEqual(ps,snapshot);
});

test('최소 자동 배정과 팀·라인 고정, 같은 팀 및 다른 팀 조건을 함께 적용',()=>{
  const ps=roster();
  ps[4].stats=[stat('top')];
  ps[9].stats=[stat('top')];
  const options={...ranked,teamLocks:{p0:'blue'},locks:{p0:'support'},same:[['p0','p1']],different:[['p0','p4']]};
  const r=buildTeams(ps,options).results[0];
  assert.equal(r.metrics.fill,2);
  assert.equal(r.metrics.estimated,2);
  assert.equal(r.blue[4].player.id,'p0');
  assert.equal(arrangementError(r,options),null);
  assert.equal(optimizeTeamLanes(r,options).metrics.fill,2);
  assert.ok(buildTeams(ps,{mode:'strict'}).error);
  ps[0].stats.push(stat('support',{disabled:true}));
  assert.match(buildTeams(ps,options).error,/비활성/);
});

test('이전 자동 배정 보호, 최근 5경기와 삭제·미확정 제외',()=>{
  const ps=roster();
  ps[4].stats=[stat('top')];
  const history=Array.from({length:8},(_,i)=>({createdAt:i,result:i===6?null:'red',deleted:i===7,blue:[{player:ps[4],stat:{assignment:i===4?'primary':'fill'}}],red:[]}));
  const protect=protection(history);
  assert.deepEqual(protect.p4,{previous:true,recent:4});
  const r=buildTeams(ps,{protection:protect}).results[0];
  assert.equal(r.metrics.fill,1);
  assert.equal(all(r).find(e=>e.player.id==='p4').stat.assignment,'primary');
});

test('스왑과 재편성에서 미등록 예상 티어와 개인 라인 전적을 적용하고 원본은 보존',()=>{
  const ps=roster(),r=buildTeams(ps).results[0];
  const [a,b]=r.blue;
  const swapped=swapAssignments(r,a.player.id,b.player.id,ranked);
  assert.equal(swapped.metrics.estimated,2);
  assert.equal(r.metrics.fill,0);
  assert.throws(()=>swapAssignments(r,a.player.id,b.player.id,{mode:'strict'}));
  const m=createPendingMatch(swapped,{id:'m',createdAt:100,mode:'ranked'});
  m.result='blue';
  const before=structuredClone(m);
  const period=computeLeague([m]).periods.at(-1);
  const estimates=laneEstimates(ps,period,100);
  const draft=createRematchDraft(m,ps,'ranked',undefined,estimates);
  assert.equal(draft.blue[0].stat.estimated,true);
  assert.ok(points(draft.blue[0].stat)>points(m.blue[0].stat));
  assert.equal(ps.every(p=>p.stats.length===1),true);
  assert.deepEqual(m,before);
});

test('모두 같은 라인만 선택해도 자동 배정을 균등하게 분산',()=>{
  const ps=roster();
  ps.forEach(p=>p.stats=[stat('mid')]);
  const {metrics}=buildTeams(ps).results[0];
  assert.equal(metrics.blueFill,4);
  assert.equal(metrics.redFill,4);
  assert.equal(metrics.totalGap,0);
});
