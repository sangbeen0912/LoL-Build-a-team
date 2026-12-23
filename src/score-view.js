import {LANES} from './domain.js';
import {championById} from './champions.js';

const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const number=v=>v==null?'—':v.toLocaleString('ko-KR',{maximumFractionDigits:2});
export function scoreLabel(r){
  return `${r.award?`<strong>${r.award} </strong>`:''}${r.score.toFixed(1)} <b>${r.grade}</b><span class="score-share">${r.share.toFixed(2)}인분${r.provisional?' · 잠정':''}</span>`;
}
export function scoreDetail(r){
  const parts=r.parts;
  const highlights=(list,label,style)=>list.length?`<p class="${style}">${label}　${list.map(p=>p.label).join(' · ')}</p>`:'';
  const strengths=parts.filter(p=>p.score>=6.5).sort((a,b)=>b.score-a.score).slice(0,3);
  const weak=parts.filter(p=>p.score<4.5).sort((a,b)=>a.score-b.score).slice(0,2);
  const focus=[...parts].sort((a,b)=>b.weight-a.weight).slice(0,3);
  const pick=championById.get(r.champ)?.name;
  const lane=LANES[r.i%5].name;
  return `<section class="score-report">
    <header><div><h3>${esc(r.name)} · ${lane}</h3>
      <small>${esc(pick||'챔피언 미기록')} · ${esc(r.role)} · ${esc(r.time||'시간 미기록')}</small></div>
      <div>${scoreLabel(r)}<small>전체 ${r.rank}위 · 10점 만점</small></div></header>
    <div class="score-facts">
      <div>기여도<b>${r.contribution}</b></div>
      <div>${lane} 추정<b>상위 ${r.top}%</b></div>
      <div>신뢰도<b>${r.confidence}</b></div>
    </div>
    ${r.warning?`<p class="score-warning">${r.warning} · 입력된 수치로 계산했어요. 경기 기록 수정에서 원본과 대조해주세요.</p>`:''}
    ${r.reason?`<div class="score-kit">
      <b>${esc(pick)} · ${esc(r.role)}</b>
      <p>${esc(r.reason)}</p>
      <div>${focus.map(p=>`<span>${p.label} ${p.weight.toFixed(1)}%</span>`).join('')}</div>
      ${r.excluded.length?`<p class="kit-excluded">평가 제외　${r.excluded.join(' · ')}</p>`:''}
      <details><summary>챔피언 평가 기준</summary>
        <p>군중 제어　${esc(r.control)}<br>회복　${esc(r.healing)}</p>
        <p>스킬 구성과 ${lane} 역할에 맞춰 항목별 비중과 기준값을 정했어요. 제외 항목은 점수와 보완점에 쓰지 않아요. 실제 스킬 적중 횟수, 아이템 빌드, 변신 형태는 판정하지 않아요.</p>
      </details></div>`:'<p class="note">챔피언 정보가 없어 라인 기본 기준을 적용했어요.</p>'}
    ${highlights(strengths,'강점','score-strength')}
    ${highlights(weak,'보완할 점','score-warning')}
    <p class="note">기본 점수 ${r.base.toFixed(2)}점 · 항목을 누르면 내 기록과 기준값을 볼 수 있어요.</p>
    ${parts.map(p=>`<details><summary><span>${p.label}</span><progress max="10" value="${p.score}"></progress>
      <b>${p.score.toFixed(1)}</b><small>${p.weight.toFixed(1)}%</small></summary>
      <p>${p.unit}</p><p>내 기록　${p.actual.map(number).join(' · ')}<br>기준값　${p.refs.map(number).join(' · ')}</p>
      </details>`).join('')}
    <p class="note">평가 v${r.version} · 이전 분석 ${r.prior}경기 · 기본 기준 ${100-r.mix*100}% · 내전 기준 ${r.mix*100}%</p>
    <p class="note">${lane} 표본 ${r.laneSamples}회 · 같은 챔피언 ${r.champSamples}회 · 평가용 상세 통계 ${r.filled}/${r.possible}개</p>
    <details><summary>백분위와 신뢰도</summary>
    <p>기본 점수의 예상 분포에 이 경기 이전 같은 라인의 기록을 최대 240개까지 섞어요. 유효 표본 20개 이상일 때 이전 분석 30·60·100경기부터 내전 비중은 20·40·60%예요. 같은 챔피언을 5회 이상 플레이한 기록이 있으면 내전 비중 중 최대 65%까지 반영해요. 이 경기의 상대와 승패는 점수에 쓰지 않아요.</p>
    <p>상위 비율은 추정치예요. ${r.champMix?`이번 내전 기준 중 같은 챔피언 비중은 ${Math.round(r.champMix*100)}%예요.`:'이번에는 챔피언별 백분위 보정을 생략했어요.'}</p>
    <p>시간이나 상세 통계가 없거나 수치가 의심되면 점수와 MVP·ACE는 잠정이에요. 평가에 쓰는 상세 항목이 모두 있고 딜량까지 대조했으면 매우 높음이에요. 시야와 딜량(평가 대상인 경우)을 포함해 3분의 2 이상이면 높음이에요. 나머지는 보통이에요.</p></details>
    <details><summary>점수와 인분 계산</summary>
    <p>기준값은 5.5점이에요. 전투·탱킹·포탑·회복은 기록이 높아질수록 추가 점수가 줄어요. 생존력은 데스 빈도가 낮을수록 높아져요. 킬 관여율은 아군 킬 합계로 계산해요. 누락 항목은 제외하고 역할별 가중치 합을 100%로 맞춰요. 시간 미기록 시 전투 성과는 KDA로 대체해요.</p>
    <p>항목별 가중 평균을 추정 백분위로 보정해요. 상위 1%부터 9.5 SSS, 5% 9 S+, 10% 8.5 S, 20% 7.5 A, 35% 6.5 B, 50% 5.5 C, 70% 4.5 D, 90% 3 E, 그 아래는 F예요. 등급은 표시 점수로 정해요.</p>
    <p>인분은 활약도를 역할 수행 기준으로 환산한 값이에요. 4.5점은 0.8, 5.5점은 1, 6.5점은 1.2, 7.5점은 1.5, 9.5점은 2인분이에요. 팀 합계를 5로 고정하지 않아요. 내전 티어에는 반영되지 않아요.</p></details>
  </section>`;
}
