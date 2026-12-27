import {choices,labels,modes,roleFor} from './lane-queue.js';
import {laneName,laneStats,tierLabel} from './domain.js';

export function laneMarker(player,stat){
  const type=roleFor(player,stat.lane);
  return type==='fill'?'':`<sup class="lane-kind ${type}" title="${labels[type]}">${type==='primary'?'주':'부'}</sup>`;
}
export function queueControls(mode){
  return `<div class="section-label">편성 방식</div>
    ${Object.entries(modes).map(([key,[name,rule]])=>`<label class="choice-card"><input type="radio" name="balance-mode" value="${key}" ${mode===key?'checked':''}>
      <span><strong>${name} ${key==='ranked'?'<span class="recommend-tag">기본</span>':''}</strong><p>${rule}</p></span></label>`).join('')}
    <details class="rating-guide"><summary>자동 배정과 보호 기준</summary>
      <p>고정 조건과 배정 금지를 지키면서 주·부라인으로 가능한 조합을 먼저 찾아요. 부족한 자리에는 등록한 다른 라인이나 미등록 라인도 배정할 수 있어요.</p>
      <p>기본 모드는 연속 자동 배정을 먼저 줄여요. 보호 이력은 도입 이후 승패가 기록된 경기부터 쌓여요. 총점 차이가 같은 50점 구간이면 양 팀의 자동 배정 수를 맞추고 최근 5경기 자동 배정이 적었던 사람부터 배정해요. 직전에 자동 배정된 사람에게 주라인을 우선해요.</p>
      <p>미등록 라인은 주·부라인 점수에서 라인별로 200~450점을 뺀 뒤 주라인 65%, 부라인 35%로 계산해요. 주라인만 있으면 그 점수에서 차감해요. 이후에는 해당 라인의 내전 보정도 반영해요. 실제 등록 티어는 유지돼요.</p>
    </details>`;
}
export function preferenceEditor(player){
  const order=choices(player);
  const active=player.stats.filter(s=>!s.disabled);
  const menu=(i,label)=>`<label>${label}<select id="lane-choice-${i}" data-choice="${i}" ${active.length<2?'disabled':''}>
    ${order[i]?active.map(s=>`<option value="${s.lane}" ${order[i].lane===s.lane?'selected':''}>${laneName(s.lane)} · ${tierLabel(s)}</option>`).join(''):'<option>미지정</option>'}
    </select></label>`;
  const fallback=laneStats(player,{mode:'ranked'}).filter(s=>s.assignment==='fill');
  return `<div class="lane-choices">${menu(0,'주라인') }${menu(1,'부라인')}</div>
    <p class="note">${active.length<2?'활성 라인을 두 개 이상 등록하면 부라인을 정할 수 있어요.':'서로의 라인을 선택하면 주·부라인이 바뀌어요.'}</p>
    ${fallback.length?`<details class="fill-preview"><summary>자동 배정 후보 · ${fallback.map(s=>laneName(s.lane)).join(' · ')}</summary>
      <p>${fallback.map(s=>`${laneName(s.lane)} · ${s.estimated?'보정 전 예상':'등록'} ${tierLabel(s)}`).join('<br>')}</p>
      <p>배정을 막으려면 해당 라인의 편성 허용을 꺼주세요. 미등록 라인은 먼저 라인과 티어를 등록해주세요.</p></details>`:''}`;
}
export function assignmentSummary(metrics,mode){
  const {primary,secondary,fill,blueFill,redFill,estimated}=metrics;
  if(primary==null)return '';
  return `<div class="assignment-summary">
    <b>${modes[mode][0]}</b><span class="primary">주라인 ${primary}명</span><span class="secondary">부라인 ${secondary}명</span>
    <span class="fill">자동 배정 ${fill}명</span><span>주·부 만족률 ${(primary+secondary)*10}%</span>
    ${fill?`<small>자동 배정 · 블루 ${blueFill}명 / 레드 ${redFill}명 · 예상 티어 ${estimated}명</small>`:''}
  </div>`;
}
