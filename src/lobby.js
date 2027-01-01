import {LANES,laneName} from './domain.js';
import {choices} from './lane-queue.js';
import {icon} from './icons.js';

const initials='ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const normalize=value=>value.toLowerCase().replace(/\s+/g,'');
const initial=value=>value.replace(/[가-힣]/g,c=>initials[Math.floor((c.charCodeAt(0)-44032)/588)]);
export function matchesQuery(player,query){
  const key=normalize(query);
  if(!key)return true;
  if(choices(player).some(s=>[laneName(s.lane),s.lane,s.lane==='support'?'서폿':''].includes(key)))return true;
  return [player.name,...(player.aliases||[])].some(name=>{
    const text=normalize(name);
    return text.includes(key)||initial(text).includes(key);
  });
}
export function recentRoster(players,matches){
  const active=new Set(players.map(p=>p.id)),recent=new Map();
  let last=null;
  for(const m of matches.filter(m=>!m.deleted).sort((a,b)=>b.createdAt-a.createdAt)){
    const ids=[...new Set([...m.blue,...m.red].map(e=>e.player.id).filter(id=>active.has(id)))];
    last??=ids;
    for(const id of ids)if(!recent.has(id))recent.set(id,m.createdAt);
  }
  return {last:last||[],recent};
}
export function waitingList({players,selected,filter,favorites,recent}){
  const {query,lane,order}=filter;
  return players.filter(p=>!selected.has(p.id)&&matchesQuery(p,query)&&
    (!lane||choices(p).some(s=>s.lane===lane)))
    .sort((a,b)=>Number(favorites.has(b.id))-Number(favorites.has(a.id))||
      (order==='recent'&&(recent.get(b.id)||0)-(recent.get(a.id)||0))||
      a.name.localeCompare(b.name,'ko'));
}
export function pick(selected,id,out){
  if(selected.has(id))throw Error('이미 참가 중이에요.');
  if(out&&selected.has(out))return [...selected].map(x=>x===out?id:x);
  if(selected.size>=10)throw Error('참가자 중 교체할 사람을 먼저 선택해주세요.');
  return [...selected,id];
}

function card(p,ctx,seat){
  const {escape:esc,favorites,filter,showTier,selected}=ctx;
  const name=esc(p.name),id=esc(p.id),star=favorites.has(p.id),target=filter.out===p.id;
  const lines=choices(p).map((s,i)=>`<span title="${i?'부':'주'}라인">${laneName(s.lane)} ${showTier(p,s)}</span>`).join('');
  const full=!seat&&selected.size===10&&!filter.out;
  return `<article class="lp-card ${seat?'lp-active':''} ${target?'lp-target':''}">
    <button class="lp-body" title="${name} · ${seat?'교체 선택':'참가'}" data-action="lobby-${seat?'swap':'add'}" data-id="${id}"
      aria-label="${name} ${seat?'교체 선택':'참가'}" ${seat?`aria-pressed="${target}"`:''} ${full?'aria-disabled="true"':''}>
      <b>${name}</b><span class="lp-lines">${lines||'활성 라인 없음'}</span>
      ${seat?'':`<span class="lp-add">${icon('plus','small')}</span>`}
    </button>
    <div class="lp-tools">
      ${seat?`<button data-action="lobby-remove" data-id="${id}" aria-label="${name} 제외" title="참가 제외">×</button>`:
        `<button class="lp-star" data-action="lobby-star" data-id="${id}" aria-pressed="${star}" aria-label="${name} 즐겨찾기" title="이 기기에 즐겨찾기">${star?'★':'☆'}</button>`}
      <button data-action="edit-player" data-id="${id}" aria-label="${name} 상세 정보" title="멤버 상세 정보">···</button>
    </div></article>`;
}
export function waitingView(ctx){
  const list=waitingList(ctx);
  return `<div class="lp-count" role="status">대기 멤버 <b>${list.length}명</b>${ctx.selected.size===10&&!ctx.filter.out?' · 참가자를 누르면 교체할 수 있어요.':''}</div>
    <div class="lp-wait">${list.map(p=>card(p,ctx,false)).join('')}</div>
    ${list.length?'':`<div class="empty-mini">조건에 맞는 대기 멤버가 없어요. <button class="text-btn" data-action="lobby-reset">필터 초기화</button></div>`}`;
}
export function lobbyView(ctx){
  const {players,selected,filter,escape:esc,start,modeName,collapsed,undo,last,registered}=ctx;
  const byId=new Map(players.map(p=>[p.id,p]));
  const seats=[...selected].map(id=>byId.get(id)).filter(Boolean);
  const out=byId.get(filter.out);
  const laneButton=l=>{
    const n=seats.filter(p=>choices(p).some(s=>s.lane===l.id)).length;
    return `<button class="${n<2?'lp-short':''}" data-action="lobby-lane" aria-label="${l.name} 주·부라인 ${n}명, 대기 멤버 필터" data-id="${l.id}" aria-pressed="${filter.lane===l.id}">
      ${icon(l.id,'small')}${l.id==='support'?'서폿':l.name} <b>${n}</b></button>`;
  };
  return `<section class="panel lp-panel">
    <header class="lp-head"><h2>참가 멤버 <em>${seats.length} / 10</em></h2>
      ${collapsed?'':'<small class="lp-legend">주라인 → 부라인</small>'}
      <button class="text-btn" data-action="lobby-fold" aria-expanded="${!collapsed}">${collapsed?'명단 펼치기':'명단 접기'} ${icon('down','small')}</button>
      ${collapsed?start:''}</header>
    ${collapsed?'':`<div class="lp-actions">
      <button data-action="lobby-last" ${last.length?'':'disabled'}>직전 경기 불러오기</button>
      <button data-action="lobby-undo" ${undo?'':'disabled'}>실행 취소</button>
      <button data-action="lobby-all">${seats.length?'전체 해제':'10명 선택'}</button>
      <button data-action="toggle-tier">${registered?'등록':'내전'} 티어 ⇄</button>
    </div>
    <div class="lp-seats">${Array.from({length:10},(_,i)=>seats[i]?card(seats[i],ctx,true):
      `<button class="lp-empty" data-action="lobby-focus" aria-label="빈자리 채우기, 대기 멤버 검색">${icon('plus','small')} 빈자리</button>`).join('')}</div>
    <div class="lp-filter">
      ${out?`<div class="lp-change"><strong>${esc(out.name)} 교체</strong> 대기 멤버를 선택하세요. <button class="text-btn" data-action="lobby-cancel">취소</button></div>`:''}
      <div class="lp-search"><label class="search-box">${icon('search')}<input type="search" id="team-search" value="${esc(filter.query)}" placeholder="이름, 초성, 닉네임, 라인 검색" aria-label="대기 멤버 검색" autocomplete="off"></label>
        <select id="lobby-sort" aria-label="대기 멤버 정렬"><option value="name">가나다순</option><option value="recent" ${filter.order==='recent'?'selected':''}>최근 참가순</option></select></div>
      <div class="lp-lanes"><span>참가자 주·부라인</span><button data-action="lobby-lane" aria-pressed="${!filter.lane}">전체</button>${LANES.map(laneButton).join('')}</div>
    </div>
    <div id="lobby-waiting">${waitingView(ctx)}</div>
    <footer class="lp-foot"><button class="text-btn" data-action="lobby-top">참가 ${seats.length}/10 ↑</button><button class="text-btn" data-action="lobby-focus">대기 검색</button><span>${modeName}</span>${start}</footer>`}
  </section>`;
}
