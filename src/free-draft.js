import {LANES,laneStats,points,placementOptionsError,buildTeams} from './domain.js';
import {chance} from './rating-model.js';

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function blankDraft(){return {sides:{},lanes:{},captains:{}}}
export function freeOptions(base,plan){
  return {...base,teamLocks:{...base.teamLocks,...plan.sides},locks:{...base.locks,...plan.lanes}};
}
export function assign(players,base,plan,id,action,value){
  const p=players.find(x=>x.id===id);
  if(!p)throw Error('참가자를 다시 확인해주세요.');
  const next=structuredClone(plan);
  if(action==='side'){
    if(!['blue','red',''].includes(value)||base.teamLocks?.[id])throw Error('기존 팀 고정을 먼저 풀어주세요.');
    for(const c of ['blue','red'])if(next.captains[c]===id)delete next.captains[c];
    if(value===plan.sides[id])return plan;
    if(value)next.sides[id]=value;
    else delete next.sides[id];
  }else if(action==='lane'){
    if(base.locks?.[id])throw Error('기존 라인 고정을 먼저 풀어주세요.');
    if(value)next.lanes[id]=value;
    else delete next.lanes[id];
  }else if(action==='captain'){
    const side=base.teamLocks?.[id]||next.sides[id];
    if(!side)throw Error('팀을 먼저 선택해주세요.');
    if(next.captains[side]===id)delete next.captains[side];
    else next.captains[side]=id;
  }else throw Error('배정 방식을 확인해주세요.');
  const options=freeOptions(base,next),error=placementOptionsError(players,options);
  if(error)throw Error(error);
  if(value&&action!=='captain'&&!buildTeams(players,{...options,firstOnly:true}).results.length)
    throw Error('이 배정으로는 모든 라인과 팀 조건을 맞출 수 없어요. 다른 배정을 선택해주세요.');
  return next;
}
export function draftView(players,base,plan,undo,busy,result){
  const {locks,teamLocks}=freeOptions(base,plan);
  const members=c=>players.filter(p=>teamLocks[p.id]===c);
  const strength=p=>{
    const available=laneStats(p,base).filter(s=>locks[p.id]?s.lane===locks[p.id]:s.assignment!=='fill');
    return available.length?Math.round(available.reduce((a,s)=>a+points(s),0)/available.length):0;
  };
  const blue=members('blue'),red=members('red'),remaining=10-blue.length-red.length;
  const sum=ps=>ps.reduce((n,p)=>n+strength(p),0);
  const total=[sum(blue),sum(red)];
  const pct=Math.round(100*chance(total[0]-total[1]));
  const block=(side,list,score)=>`<div class="${side}"><b>${side==='blue'?'블루':'레드'}　${list.length}/5</b>
    <strong>${score.toLocaleString()}점</strong>
    <small>${list.map(p=>(plan.captains[side]===p.id?'★ ':'')+esc(p.name)).join(' · ')||'배정 대기'}</small></div>`;
  return `<section id="draft" class="free-draft panel panel-pad">
    <div class="cap"><h2>자유 배정</h2><span>미배정 ${remaining}명</span></div>
    <div class="draft-power">${block('blue',blue,total[0])}${block('red',red,total[1])}</div>
    <p class="note">라인 미고정 시 주·부라인 평균 점수로 추정해요. ${!remaining?'예상 승률　블루 '+pct+'% · 레드 '+(100-pct)+'% · ':''}최종 전력은 편성 결과에서 확인하세요.</p>
    <fieldset ${busy?'disabled':''}><div class="free-roster">${players.map(p=>{
      const id=p.id,side=teamLocks[id],captain=!!side&&plan.captains[side]===id;
      const opt=(c,label)=>`<button data-action="free-side" data-id="${esc(id)}" data-value="${c}" class="${c}" aria-pressed="${side===c}" ${base.teamLocks[id]?'disabled':''}>${label}</button>`;
      return `<div class="free-row"><b tabindex="0" data-mini="${esc(id)}">${esc(p.name)}</b><small>${strength(p).toLocaleString()}</small>
        <select data-free-lane="${esc(id)}" aria-label="${esc(p.name)} 라인" ${base.locks[id]?'disabled':''}><option value="">자동</option>
          ${laneStats(p,base).map(s=>`<option value="${esc(s.lane)}" ${locks[id]===s.lane?'selected':''}>${LANES.find(l=>l.id===s.lane)?.name||'미등록'}${s.estimated?' · 예상':s.assignment==='primary'?' · 주':s.assignment==='secondary'?' · 부':s.assignment==='fill'?' · 자동':''}</option>`).join('')}</select>
        <div>${opt('blue','블루')}${opt('red','레드')}${opt('','취소')}</div>
        <button aria-label="${esc(p.name)} 팀장" title="팀장 지정 또는 해제" data-action="free-captain" data-id="${esc(id)}" aria-pressed="${captain}" ${!side?'disabled':''}>${captain?'★':'☆'}</button></div>`;
    }).join('')}</div>
    <div class="free-actions"><button class="btn ghost compact" data-action="free-reset">초기화</button>
    <button class="btn ghost compact" data-action="free-undo" ${undo?'':'disabled'}>되돌리기</button>
    <button class="btn primary compact" data-action="free-finish">${busy?'계산 중…':remaining?'남은 인원 자동 편성':'라인 자동 최적화'}</button></div></fieldset>
    <small>★ 팀장 · 같은 팀 / 다른 팀과 기존 고정은 유지돼요. 기존 고정은 자동 편성 탭에서 해제하세요.</small>
    ${result?`<div class="formation">${result}</div>`:''}</section>`;
}
