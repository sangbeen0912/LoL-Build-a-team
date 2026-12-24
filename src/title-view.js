import {orderTitles,flags,controls,meter} from './title-order.js';
import {growth,showcase} from './evolution-view.js';
import {catalog,describe,ranks,trophies} from './titles.js';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function badge(item){
  return item?`<span class="honor rank-${item.rank}" title="${esc(item.name)} · ${ranks[item.rank]}">✦ ${esc(item.name)}</span>`:'';
}
export function collection({person,books,earned,periods,equipped,filter,online,pins=[],sort='earned',recent=new Map()}){
  const id=person?.id;
  const held=new Set(books.find(b=>b.id===id)?.keys||[]);
  const live=earned.get(id);
  const all=new Set([...held,...(live?.keys||[])]);
  const selected=equipped.get(id);
  const variants=[...all].filter(k=>!k.startsWith("evo:")&&!catalog.some(c=>c.key===k)).map(k=>describe(k,periods)).filter(Boolean);
  const entries=[...catalog.filter(c=>c.key!=='human'||!variants.some(v=>v.key.startsWith('human:'))),...variants];
  if(filter==='season'){
    for(const period of periods.filter(p=>!p.off&&p.end&&p.records?.some(m=>m.result))){
      trophies.forEach((_,i)=>{
        const key='season:'+period.start+':'+i;
        if(!all.has(key))entries.push(describe(key,periods));
      });
    }
  }
  const card=x=>{
    const {c,owned,current,secret:hidden,progress}=x;
    return `<article data-owned="${owned?1:0}" data-rank="${c.rank}" data-custom="${c.key.startsWith('custom:')?1:0}" class="honor-card rank-${c.rank} ${owned?'unlocked':''}">
      <div><span>${ranks[c.rank]}</span><span class="award-tags">${flags(x)}</span>${!hidden&&c.joke?'<span>선택 공개</span>':''}</div>
      <strong>${hidden?'???':esc(c.name)}</strong>
      <p>${hidden?'획득하면 조건이 공개돼요.':esc(c.rule)}</p>
      ${owned?current?'':online&&!held.has(c.key)?'<small>운영자 동기화 대기</small>':`<button class="btn compact ghost" data-action="title-equip" data-id="${esc(id)}" data-value="${esc(c.key)}">대표로 장착</button>`:
      hidden||!person||!c.goal?'<small>미획득</small>':`<div class="title-progress"><progress max="${c.goal}" value="${progress}"></progress><small>${progress} / ${c.goal}</small></div>`}
    ${held.has(c.key)?`<button class="btn compact ghost" data-action="title-pin" data-id="${esc(id)}" data-value="${esc(c.key)}">${pins.includes(c.key)?'내리기':'전시'}</button>`:''}</article>`;
  };
  const tabs=[['all','일반 도감'],['growth','진화형 칭호'],['atlas','챔피언 도감'],['hidden','히든'],['season','시즌']];
  const filtered=entries.filter(c=>filter==='all'||(filter==='owned'&&all.has(c.key))||(filter==='todo'&&!all.has(c.key))||(filter==='season'&&c.rank===5)||(filter==='hidden'&&c.rank===6)||(filter==='custom'&&c.key.startsWith('custom:')));
  const list=orderTitles(filtered.map(c=>{
    const owned=all.has(c.key),secret=!owned&&c.rank===6;
    const progress=secret?0:live?.progress.get(c.key)||0;
    return {c,owned,current:owned&&selected?.key===c.key,secret,progress,level:0,complete:owned,
      fresh:owned?recent.get(c.key)||0:0,ratio:owned?1:Math.min(1,progress/(c.goal||1))};
  }),sort);
  const series=['growth','atlas'].includes(filter);
  const heading=tabs.find(([k])=>k===filter)?.[1]||'칭호';
  return `<section class="panel panel-pad honors">
    <div class="honor-head"><div><h2>${person?esc(person.name)+' · ':''}칭호 도감</h2>
    ${person?'':'<a href="#my">내 프로필을 연결해 획득한 칭호를 확인하세요.</a>'}</div>
    <div>${selected?badge(selected)+`<button class="btn compact ghost" data-action="title-equip" data-id="${esc(id)}" data-value="">장착 해제</button>`:'대표 칭호 미장착'}</div></div>
    <p class="note">대표 칭호와 직접 전시한 업적만 모임에 보여요.</p>
    ${person?showcase(pins,periods,id,true):''}
    <details><summary>도감 안내 · 시즌 한정 보상 · ${trophies.length}종</summary><p>${trophies.join(' · ')}</p>
    <p>시즌 종료 후 공동 1위를 모두 선정해요. 승률왕과 최고의 듀오는 5전 이상 기준이에요. 라인별 최다승, 누적 MVP, 시즌 최고 상승폭, 최다 참가, 예능 기록(15데스·0킬 승리·시야 부족)을 비교해요.</p>
    <p class="note">시즌·하루 조건 외에는 정규 시즌 누적으로 계산해요. 분석 기록이 필요한 조건은 수치가 있는 경기만 사용해요. 획득한 칭호는 보관돼요.</p><p>진행도는 조건에 가장 가까웠던 기록이에요. 별도 승률 조건이 있다면 함께 충족해야 해요.</p></details>
    <div class="segments">${tabs.map(([key,name])=>`<button data-action="title-filter" data-value="${key}" aria-pressed="${filter===key}">${name}</button>`).join('')}</div>
    ${series&&!person?'<p class="note">프로필 연결 후 도감을 확인할 수 있어요.</p>':series?growth(filter,live,all,id,{sort,recent,selected:selected?.key}):`
      ${person&&list.length?meter(heading+' 수집률',list.filter(x=>x.owned).length,list.length):''}
      ${controls(sort,`<input type="search" id="award-query" aria-label="칭호 검색" placeholder="칭호 검색">
        <select id="award-grade" aria-label="등급"><option value="">전체 등급</option>${ranks.map((r,i)=>`<option value="${i}">${r}</option>`).join('')}</select>`,true)}
      <div class="honor-list award-results">${list.map(card).join('')||'<p class="note">해당 칭호가 아직 없어요.</p>'}</div>
      ${person&&filter==='all'?`<div class="award-next">${growth('all',live,all,id)}</div>`:''}`}
    <p class="note">획득 임박은 진행도 80% 이상이에요. NEW는 달성일로부터 7일간 표시돼요. 날짜가 없는 칭호는 이 기기의 첫 동기화 이후 새로 확인한 날을 기준으로 해요.</p>
    </section>`;
}

export function titleAdmin(players,books,periods){
  const custom=[...new Set(books.flatMap(b=>b.keys||[]))].filter(k=>k.startsWith('custom:')).map(k=>describe(k,periods)).filter(Boolean);
  return `<section class="panel panel-pad honors"><h2>운영자 칭호 지급</h2>
    <p class="note">지급한 칭호는 영구 보관돼요. 장착과 공개는 프로필 주인이 결정해요.</p>
    <label class="field">받을 멤버<select id="award-person">${players.map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>
    <label class="field">칭호 이름<input id="award-name" maxlength="24" placeholder="예시 · 우리 모임의 해결사"></label>
    <label class="field">희귀도<select id="award-rank">${ranks.slice(0,5).map((name,i)=>`<option value="${i}">${name}</option>`).join('')}</select></label>
    <button class="btn primary" data-action="title-grant">칭호 제작 및 지급</button>
    ${custom.length?`<h3>다시 지급할 칭호 선택</h3>${custom.map(c=>`<button class="btn ghost compact" data-action="title-copy" data-value="${esc(c.key)}">${badge(c)}</button>`).join('')}`:''}</section>`;
}
