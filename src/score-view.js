import {LANES} from './domain.js';
import {championById} from './champions.js';

const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const number=v=>v==null?'—':v.toLocaleString('ko-KR',{maximumFractionDigits:2});
export function scoreLabel(r){
  return `${r.award?`<strong>${r.award}</strong> `:''}${r.score.toFixed(1)} <b>${r.grade}</b>`;
}
export function scoreDetail(r){
  const parts=r.parts;
  const strengths=parts.filter(p=>p.score>=6.5).sort((a,b)=>b.score-a.score).slice(0,3);
  const pick=championById.get(r.champ)?.name;
  return `<section class="score-report">
    <header><div><h3>${esc(r.name)} · ${LANES[r.i%5].name}</h3>
      <small>${esc(pick||'챔피언 미기록')} · ${esc(r.role)} · ${esc(r.time||'시간 미기록')}</small></div>
      <div>${scoreLabel(r)}<small>전체 ${r.rank}위 · 10점 만점</small></div></header>
    ${r.lowDamage?'<p class="score-warning">분당 피해량이 낮아요. 캡처의 챔피언 피해량과 일치하는지 확인해주세요. 현재 기록값으로 계산했어요.</p>':''}
    ${strengths.length?`<p class="score-strength">강점　${strengths.map(p=>p.label).join(' · ')}</p>`:''}
    <p class="note">항목을 펼치면 내 기록과 5점 기준값을 비교할 수 있어요.</p>
    ${parts.map(p=>`<details><summary><span>${p.label}</span><progress max="10" value="${p.score}"></progress>
      <b>${p.score.toFixed(1)}</b><small>${p.weight.toFixed(1)}%</small></summary>
      <p>${p.unit}</p><p>내 기록　${p.actual.map(number).join(' · ')}<br>기준값　${p.refs.map(number).join(' · ')}</p>
      </details>`).join('')}
    <p class="note">평가 v${r.version} · 이전 분석 ${r.prior}경기 · 기본 기준 ${100-r.mix*100}% · 내전 기준 ${r.mix*100}%</p>
    <p class="note">항목별 내전 표본이 20명 미만이면 기본 기준을 써요. 누락된 값과 비중이 0인 항목은 제외하고 나머지 비중을 환산해요. ${r.hasTime?'':'경기 시간이 없어 시간당 지표를 제외했어요.'}</p>
    <details><summary>점수 계산과 등급</summary><p>기준값과 같으면 5점이에요. KDA와 포탑은 5 × log₂(1 + 기록 ÷ 기준값), 생존력은 10 − 5 × 데스 빈도 ÷ 기준값, 그 외는 5 × 기록 ÷ 기준값으로 계산해요. 각 값은 0~10점으로 제한하고 같은 항목의 지표는 평균을 내요.</p>
    <p>킬 관여율은 아군 킬 합계로 계산해요. 승패 보너스는 없어요. 항목 점수의 가중 평균으로 순위를 정한 후 소수점 첫째 자리까지 표시해요. 완전히 같으면 고정된 멤버 ID 순으로 결정해요.</p>
    <p>SSS 10 · S+ 9 · S 8 · A 7 · B 6 · C 5 · D 4 · E 3 · F 3 미만</p></details>
  </section>`;
}
