import {deepView} from './book-view.js';
import {insightsView} from './insights.js';
import {badge} from './title-view.js';
import {championImage,championById} from './champions.js';
import {LANES,laneName,points,tierLabel,tierKey} from './domain.js';
import {chance,links,pairInfo,trend,confidenceCarry,minChange,maxChange} from './rating-model.js';
import {ratingBand,currentRating,tierName,standings,turns,dayKey} from './league.js';

const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const option=(v,label,current)=>`<option value="${esc(v)}" ${v===current?'selected':''}>${esc(label)}</option>`;
const button=(a,label,id='')=>`<button type="button" class="btn compact ghost" data-action="${a}" data-id="${esc(id)}">${esc(label)}</button>`;
const win=p=>`${p.wins}승 ${p.games-p.wins}패 · ${Math.round(p.wins*100/p.games)}%`;
export function teamTiers(period,playerId,stat){
  const rating=currentRating(period,playerId,stat);
  const registered=tierLabel(stat);
  const internal=period.off?'비시즌':period.adjustments?.has(playerId+'/'+stat.lane)?rating.tier:rating.games?rating.tier:rating.carry?rating.tier+' (이월)':registered+' (초기)';
  return `<span class="team-tiers"><span>등록 <span class="tier ${tierKey(stat.tier)}">${esc(registered)}</span></span><span class="team-internal">내전 ${esc(internal)}</span></span>`;
}
export function plot(r){
  const max=Math.max(100,...[...r.blue,...r.red].map(p=>points(p.stat)));
  const xy=(i,d)=>[160+Math.sin(i*2*Math.PI/5)*d,132-Math.cos(i*2*Math.PI/5)*d];
  const ring=fn=>LANES.map((_,i)=>xy(i,fn(i))).join(' ');
  return `<div class="radar league"><svg viewBox="0 0 320 255" role="img" aria-label="라인별 편성 점수 비교">
    ${[22,44,66,88].map(d=>`<polygon fill="none" stroke="#475160" points="${ring(()=>d)}"/>`).join('')}
    ${['blue','red'].map((k,i)=>`<polygon fill-opacity=".15" stroke-width="2" stroke="${i?'#ff8594':'#62baff'}" fill="${i?'#ff8594':'#62baff'}" points="${ring(j=>88*Math.max(0,points(r[k][j].stat))/max)}"/>`).join('')}
    ${LANES.map((l,i)=>`<text x="${xy(i,112)[0]}" y="${xy(i,112)[1]+4}" text-anchor="middle" fill="#eee" font-size="12">${l.name}</text>`).join('')}</svg>
    <div><b>라인별 전력</b><p><span class="sky">블루</span> / <span class="rose">레드</span></p>${LANES.map((l,i)=>`<p>${l.name}　<span class="sky">${points(r.blue[i].stat)}</span> / <span class="rose">${points(r.red[i].stat)}</span></p>`).join('')}</div></div>`;
}
export function drafting(players,picks){
  if(!picks)return '';
  const n=picks.length;
  const cell=p=>`<div class="pick-cell" data-mini="${esc(p.id)}"><b>${esc(p.name)}</b><small>${p.stats.filter(s=>!s.disabled).map(s=>laneName(s.lane)+' '+esc(tierLabel(s))).join(' · ')}</small></div>`;
  function side(i){
    const ids=picks.filter((_,j)=>j%2===i);
    return `<section class="panel"><h3 class="${i?'rose':'sky'}">${i?'레드팀':'블루팀'}</h3>
    ${Array.from({length:5},(_,j)=>{
      const p=players.find(p=>p.id===ids[j]);
      return `<div class="draft-row">${p?cell(p):`<small>${j+1}번째 지명 대기</small>`}${!j&&p?'<em>팀장</em>':''}</div>`;
    }).join('')}</section>`;
  }
  return `<section id="draft" class="league"><div class="cap panel"><b>지명 현황 · ${n}/10</b><progress max="10" value="${n}"></progress>
  <p>${n===10?'지명이 끝났어요. 팀을 유지하고 라인을 최적화해요.':(turns[n]==='blue'?'블루':'레드')+(n<2?' 팀장을 선택하세요.':' 팀장이 지명할 차례예요.')}</p></div>
  <div class="draft-grid">${side(0)}<section class="panel pool"><h3>남은 멤버 · ${10-n}</h3>
  ${players.filter(p=>!picks.includes(p.id)).map(p=>`<div class="draft-row">${cell(p)}${button('pick-draft','지명',p.id)}</div>`).join('')}</section>${side(1)}</div>
  <div class="league-row">${n?button('undo-draft','한 단계 취소'):''}${button('stop-draft','드래프트 종료')}${n===10?button('finish-draft','지명한 팀으로 편성'):''}</div></section>`;
}
export function dateList(matches,card,closed=new Set(),opened=new Set(),today=dayKey(Date.now()),recap=()=>''){
  const folded=key=>key===today?closed.has(key):!opened.has(key);
  const dates=new Map();
  for(const m of matches){
    const key=dayKey(m.createdAt);
    if(!dates.has(key))dates.set(key,[]);
    dates.get(key).push(m);
  }
  return [...dates].map(([key,ms])=>`<section class="league-day"><button class="btn ghost" aria-expanded="${!folded(key)}" data-action="fold-day" data-id="${key}">${folded(key)?'▸':'▾'}　${key}　·　${ms.length}경기</button>${folded(key)?'':recap(ms)+ms.map(card).join('')}</section>`).join('');
}
function graph(r,period){
  const played=period.records.filter(m=>m.result&&['blue','red'].some(c=>m[c].some((e,i)=>e.player.id===r.id&&LANES[i].id===r.lane)));
  function point(i){
    const j=i-(r.correctionIndex!=null&&i>r.correctionIndex?1:0);
    const m=played[j-1];
    if(i===r.correctionIndex||!m)return (i===r.correctionIndex?'점수 보정':'시작 점수')+' · '+r.series[i]+'점';
    const win=m[m.result].some(e=>e.player.id===r.id);
    return dayKey(m.createdAt)+' · '+(win?'승리':'패배')+' · '+(championById.get(m.championPicks?.[r.id])?.name||'챔피언 미기록')+'\n'+r.series[i]+'점';
  }
  const high=Math.max(...r.series),low=Math.min(...r.series),d=r.score-r.initial;
  const coords=r.series.map((v,i)=>[10+i*300/(r.series.length-1),78-(v-low)*64/Math.max(1,high-low)]);
  return `<div class="trend"><b>${laneName(r.lane)} · ${tierName(r.score)}　${r.score}점</b>
  <p>${win(r)} · 최고 ${high}점${r.correctionIndex?' · 보정 '+r.series[r.correctionIndex]+'점':''}</p>
  <svg viewBox="0 0 320 90" role="group" aria-label="${laneName(r.lane)} 점수 변화 ${r.series.join(', ')}">
  <polyline points="${coords.join(' ')}" fill="none" stroke="#79a6ff" stroke-width="2"/>
  ${coords.map(([x,y],i)=>`<circle tabindex="0" data-tip="${esc(point(i))}" aria-label="${esc(point(i))}" cx="${x}" cy="${y}" r="${i===r.correctionIndex?4:3}" fill="${i===r.correctionIndex?'#ffc365':'#99bbff'}"></circle>`).join('')}</svg>
  시작 ${tierName(r.initial)} ${r.initial} → ${tierName(r.score)} ${r.score} (${d>0?'+':''}${d})</div>`;
}
function pairs(map,label){
  return `<details open><summary>${label} · ${map.size}명</summary>${[...map.values()].sort((a,b)=>b.games-a.games||b.wins-a.wins).map(o=>`<p>${esc(o.name)}　${win(o)}</p>`).join('')}</details>`;
}
function relationshipsPanel(player,lane){
  const groups=player.lanes.flatMap(row=>[...row.duos].map(([role,map])=>{
    const label=lane?laneName(role):laneName(row.lane)+' → '+laneName(role);
    return pairs(map,'듀오 · '+label);
  }));
  return `<div class="relationship-panel">${pairs(player.foes,'라이벌 · 맞라인')}<div>${groups.join('')}</div></div>`;
}
function championRows(period,p,lane){
  const list=new Map();
  for(const m of period.records){
    const c=championById.get(m.championPicks?.[p.id]);
    if(!c||!['blue','red'].includes(m.result))continue;
    const team=['blue','red'].find(side=>m[side].some((e,i)=>e.player.id===p.id&&(!lane||LANES[i].id===lane)));
    if(!team)continue;
    const r=list.get(c)||{games:0,wins:0};r.games++;r.wins+=Number(team===m.result);list.set(c,r);
  }
  if(!list.size)return '';
  return `<table class="sheet"><thead><tr><th>챔피언</th><th>경기 수</th><th>승</th><th>패</th><th>승률</th></tr></thead>
  <tbody>${[...list].sort((a,b)=>b[1].games-a[1].games).map(([c,r])=>`<tr><td><img width="22" alt="" src="${championImage(c.id)}"> ${esc(c.name)}</td><td>${r.games}</td><td>${r.wins}</td><td>${r.games-r.wins}</td><td>${Math.round(1000*r.wins/r.games)/10}% <progress value="${r.wins}" max="${r.games}"></progress></td></tr>`).join('')}</tbody></table>`;
}
function seasonPicks(p){
  const picks=[...p.picks].sort((a,b)=>b[1]-a[1]).slice(0,3);
  return picks.length?picks.map(([id,n])=>esc(championById.get(id)?.name||id)+' '+n+'전').join(' · '):'기록 없음';
}

const signed=n=>n>0?'+'+n:String(n||0);
export function forecast(result,period,enabled=true){
  const m=result.metrics,blue=Math.round(1000*chance(m.blueTotal-m.redTotal))/10;
  const red=Math.round((100-blue)*10)/10;
  return `<section class="odds" aria-label="예상 승률">
    <div><strong class="sky">블루 ${blue}%</strong><span>예상 승률</span><strong class="rose">레드 ${red}%</strong></div>
    <svg viewBox="0 0 100 1" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="1" fill="#e77687"/><rect width="${blue}" height="1" fill="#639dff"/></svg>
    ${!enabled||period.off?'<small>등록 티어만 사용 중 · 듀오 보정 꺼짐</small>':`<details><summary>듀오 보정　블루 ${signed(m.blueBonus)}점 · 레드 ${signed(m.redBonus)}점</summary>
    <p>이번 시즌 같은 라인 조합으로 5경기 이상 함께한 듀오의 예상 대비 승패를 팀 총점에 반영해요. 듀오당 최대 ±60점이에요. 예상 승률은 보정된 총점 차이로 추정한 참고값이에요.</p>
    <div class="duo-grid">${['blue','red'].map(side=>`<div>${links.map(([a,b])=>{
      const team=result[side],pair=pairInfo(period.synergy,team,a,b);
      return `<div><span>${esc(team[a].player.name)} + ${esc(team[b].player.name)}</span><small>${pair?.games||0}전 · ${signed(pair?.bonus)}점</small></div>`;
    }).join('')}</div>`).join('')}</div></details>`}</section>`;
}

export function scoreDetails(match,league){
  const items=league.details.get(match.id);
  if(!items)return '';
  return `<details class="point-log"><summary>점수 변동 상세 내역</summary>
    <p>이월 경기 수를 포함한 라인별 전적으로 기본 점수를 정해요. 가속은 경기 전 예상 대비 승패에 따른 추가 보정이에요. 최종 증감 폭이 ${minChange}~${maxChange}점이 되도록 조정해요. 개인 활약도는 반영하지 않아요.</p>
    <div><table><thead><tr><th>멤버</th><th>기본</th><th>팀 전력</th><th>맞라인</th><th>가속</th><th>상하한 조정</th><th>증감</th><th>내전 점수</th></tr></thead>
    <tbody>${['blue','red'].flatMap(side=>match[side].map(({player},i)=>{
      const x=items.get(player.id);if(!x)return '';
      return `<tr><th class="${side==='blue'?'sky':'rose'}">${esc(player.name)} <small>${LANES[i].name}</small></th>
        <td title="신뢰도 ${x.ordinal}전 기준">${signed(x.base)}</td><td>${signed(x.teamDelta)}</td>
        <td title="맞상대 ${x.opponent}점">${signed(x.lane)}</td><td>${signed(x.form)}</td><td>${signed(x.limit)}</td>
        <td class="${x.after>x.before?'sky':'rose'}">${signed(x.after-x.before)}</td><td>${x.before} → ${x.after}</td></tr>`;
    })).join('')}</tbody></table></div></details>`;
}
function formChart(recent){
  let net=0;
  const last=recent.slice(-10),wins=last.filter(Boolean).length;
  const line=last.map((won,i)=>{
    net+=won?1:-1;
    return {x:15+(i+1)*290/last.length,y:50-net*4,won};
  });
  return `<section class="form-chart">
    <div>최근 ${last.length}경기 폼 <b>${wins}승 ${last.length-wins}패 · ${Math.round(100*wins/last.length)}%</b></div>
    <svg role="img" aria-label="과거부터 최근까지 누적 승패 차이 ${last.map(v=>v?'승':'패').join(' ')}" viewBox="0 0 320 100">
      <path d="M15 50H305" stroke="#515765" stroke-dasharray="3 3"/>
      <polyline points="15,50 ${line.map(p=>p.x+','+p.y).join(' ')}" stroke="#a4b5d0" fill="none" stroke-width="2"/>
      ${line.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="4" fill="${p.won?'#6caaff':'#fb879d'}"><title>${p.won?'승리':'패배'}</title></circle>`).join('')}
    </svg>
    <small>왼쪽부터 승리 +1 · 패배 −1　/　오른쪽이 최신 경기</small>
  </section>`;
}
function trustText(row){
  const bias=trend(row.samples),count=row.games+row.inherited;
  const label=row.samples.length<5?'승패 추세 분석 중':bias>0?'과소평가 추정 · 승리 시 추가 +'+bias+'점':bias<0?'과대평가 추정 · 패배 시 추가 '+bias+'점':'예상 범위';
  return `<p class="trust-note">신뢰도 ${count}전 기준 (이월 ${row.inherited}전) · 자동 반영 ${ratingBand(count).weight}% · ${label}</p>`;
}

function recentForm(period,p,lane){
  const recent=[];
  for(const m of period.records){
    if(!['blue','red'].includes(m.result))continue;
    const side=['blue','red'].find(c=>m[c].some((entry,i)=>entry.player.id===p.id&&(!lane||LANES[i].id===lane)));
    if(side)recent.push(m.result===side);
  }
  return formChart(recent)+'최근 경기 (최신순)　'+recent.slice(-10).reverse().map(w=>`<span class="${w?'sky':'rose'}">${w?'승':'패'}</span>`).join(' ');
}
export function seasonControls(league,admin,open=false){
  const current=league.periods.at(-1);
  const running=league.periods.length%2===0;
  return `${admin?`<details ${open?'open':''}><summary>시즌 관리 · 현재 ${esc(current.name)}</summary>${league.periods.length===1?'<p>다음 시즌 시작과 동시에 시즌 1이 종료돼요.</p>':''}<p class="note">시즌 전적은 새로 시작하며 라인별 신뢰도 경기 수의 ${confidenceCarry}%를 이월해요. 점수 100% 유지 시 수동 보정까지 포함한 최종 내전 점수로 시작해요.</p><div class="league-row">${running?button('season-end','현재 시즌 종료'):`<input id="season-name" maxlength="24" placeholder="새 시즌 이름" aria-label="새 시즌 이름"><select id="carry" aria-label="이전 시즌 보정분"><option value="0">보정 초기화</option><option value="50">보정 50% 유지</option><option value="100">보정 100% 유지</option></select>`+button('season-start','시즌 시작')}</div></details>`:''}`;
}
function laneSummary(period,id,profile){
  return `<table class="sheet lane-summary"><thead><tr><th>라인</th><th>등록 티어</th><th>내전 티어</th><th>전적</th><th>승률</th></tr></thead>
  <tbody>${LANES.map(l=>{
    const row=period.rows.get(id+'/'+l.id);
    const stat=profile?.stats?.find(s=>s.lane===l.id);
    const registered=stat?tierLabel(stat):'—';
    const key=id+'/'+l.id;
    const correction=period.adjustments?.get(key)??(stat&&period.seeds?.has(key)?currentRating(period,id,stat).score:undefined);
    return `<tr><td><button data-action="card-lane" data-value="${l.id}">${l.name}</button></td>
      <td>${esc(registered)}</td>${row||correction?`<td class="sky">${period.off?'비시즌':tierName(row?.score??correction)}</td>${row?`
      <td>${row.wins}승 ${row.games-row.wins}패</td><td>${Math.round(1000*row.wins/row.games)/10}%</td>`:'<td colspan="2">기록 없음</td>'}`:'<td class="muted" colspan="3">기록 없음</td>'}</tr>`;
  }).join('')}</tbody></table>`;
}

export function playerCard(period,person,lane,profile,relationships,tab="overview",self=false){
  const p=standings(period,lane).find(item=>item.id===person.id);
  const tabs=[{id:'',name:'전체'},...LANES].map(l=>`<button data-action="card-lane" data-value="${l.id}" aria-pressed="${lane===l.id}">${l.name}</button>`).join('');
  const header=`${self?'':`<h2>${esc(person.name)} · 전적 카드 ${badge(period.badges?.get(person.id))}</h2>
    ${period.showcase?.(person.id)||''}`}<div class="card-lanes" role="group" aria-label="개인 전적 라인">${tabs}</div>`;
  if(!p)return `${header}<p class="empty-mini">${lane?laneName(lane)+' · ':''}기록 없음</p>`;
  const stat=profile?.stats?.find(s=>s.lane===lane);
  const r=p.lanes[0];
  return `${header}
    <p>${p.games}전 ${win(p)}</p>
    <div class="recent-form">${recentForm(period,p,lane)}</div>
    <p>모스트 3　${seasonPicks(p)}</p>
    ${relationships||self?'':`<div class="segments card-pages">${[['overview','종합'],['skill','실력 분석'],['champ','챔피언']].map(([k,v])=>`<button data-action="card-tab" data-value="${k}" aria-pressed="${tab===k}">${v}</button>`).join('')}</div>`}
    <div ${!relationships&&tab==='skill'?'':'hidden'}>${!relationships&&tab==='skill'?insightsView(period,p.id,lane,profile)+deepView(period,p.id,lane):''}</div>
    <div ${!relationships&&tab==='champ'?'':'hidden'}>${championRows(period,p,lane)||'<p>기록된 챔피언이 없어요.</p>'}</div>
    <div ${!relationships&&tab==='overview'?'':'hidden'}>

    ${!lane?laneSummary(period,p.id,profile):`<p>현재 등록 티어　${stat?esc(tierLabel(stat)):'미등록'}${period.off?'':'　내전 티어　'+tierName(r.score)}</p>
      ${period.off?'':trustText(r)+graph(r,period)}`}</div>
    ${relationships||lane&&tab==='overview'?relationshipsPanel(p,lane):''}`;
}
export function leaguePage(league,view,admin,relationships=false,roster=[]){
  const current=league.periods.at(-1),period=league.periods[view.season]||current;
  const rows=standings(period,view.lane);
  // A direct link from a profile must not fall back to someone else's card.
  if(!view.lane&&view.person&&!rows.some(row=>row.id===view.person)){
    const profile=roster.find(item=>item.id===view.person);
    if(profile)rows.unshift({id:profile.id,name:profile.name,games:0,wins:0});
  }
  const selected=rows.find(r=>r.id===view.person);
  const p=selected||rows[0];
  const lane=view.cardLane??view.lane??'';

  return `<section class="league panel panel-pad">
    <h2>${esc(period.name)} · ${period.records.filter(m=>['blue','red'].includes(m.result)).length}경기 · ${rows.length}명</h2>
    <button class="help-dot" data-tip="경기 확정 시각 기준 · 승패가 입력된 경기만 집계해요. 비시즌에는 전적만 쌓여요.">집계 기준 ⓘ</button>
    ${seasonControls(league,admin)}
    <div class="league-row"><select id="league-period" aria-label="시즌 선택">${league.periods.map((s,i)=>option(i,s.name+(s===current?' · 현재':' · '+dayKey(s.end)+' 종료'),league.periods.indexOf(period))).reverse().join('')}</select>
    <select id="league-lane" aria-label="시즌 전적 라인">${option('','전체 라인',view.lane)}${LANES.map(l=>option(l.id,l.name,view.lane)).join('')}</select></div>

    ${p?`<div class="ladder ${view.personal?'personal-mode':''}"><div><h3 class="cap">멤버별 성적</h3><input id="season-search" type="search" aria-label="시즌 멤버 검색" placeholder="멤버 검색">${rows.map(r=>`<button type="button" aria-pressed="${r===p}" data-id="${esc(r.id)}" data-action="show-record"><b>${esc(r.name)}</b><span>${r.games?r.games+'전　'+Math.round(r.wins*1000/r.games)/10+'%':'기록 없음'}</span></button>`).join('')}</div>
    <article>${playerCard(period,p,lane,roster.find(r=>r.id===p.id),relationships,view.cardTab)}</article></div>`:'<p>선택한 시즌과 라인에 승패가 기록된 경기가 없어요.</p>'}
  </section>`;
}
