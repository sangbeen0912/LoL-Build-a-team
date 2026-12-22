import {championImage} from './champions.js';
import {dayKey} from './league.js';
import {describe,ranks} from './titles.js';
import {tracks,standingsFor} from './evolution.js';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function button(action,label,id,key,extra=''){
  return `<button class="btn compact ghost" data-action="${action}" data-id="${esc(id)}" data-value="${esc(key)}" ${extra}>${esc(label)}</button>`;
}
export function showcase(pins=[],periods,id,own=false){
  if(!own&&!pins.length)return '';
  return `<div class="showcase"><b>대표 업적</b>${pins.map(k=>{
    const c=describe(k,periods);if(!c)return '';
    return `<span class="rank-${c.rank}">✦ ${esc(c.name)}${own?button('title-pin','내리기',id,k):''}</span>`;
  }).join('')}${own&&!pins.length?'<small>칭호에서 전시를 누르면 모임에 최대 3개까지 공개돼요.</small>':''}</div>`;
}
function progress(t,book,keys){
  const r=book?.evolution?.get(t.id),value=r?.value||0,wins=r?.wins||0;
  const last=t.stages.filter(c=>keys.has(c.key)).at(-1);
  const next=t.stages.find(c=>!keys.has(c.key));
  let ratio=next?value/next.goal:1;
  if(t.champ&&next?.level===4)ratio=Math.max(ratio,wins/4);
  if(t.branch&&next)ratio=Math.min(ratio,(book?.evolution?.get('games')?.value||0)/10);
  const text=`${value}${next?' / '+next.goal:''}${t.unit}${t.champ?' · '+wins+'승'+(next?.level===4?' / 4승':''):''}`;
  return {t,value,wins,last,next,ratio,text};
}
function tile({t,last,next,ratio,text},id){
  const icon=t.champ?`<img loading="lazy" alt="" width="42" height="42" referrerpolicy="no-referrer" src="${championImage(t.champ)}">`:'';
  return `<button class="evo-tile rank-${last?.rank??0} ${last?'earned':'locked'} ${next?'':'complete'}" data-action="title-track" data-id="${esc(id)}" data-value="${t.id}">
    <span>${icon}<span><small>${esc(t.label)} · ${last?ranks[last.rank]:'미획득'}</small><strong>${esc(last?.name||next.name)}</strong></span></span>
    <progress max="1" value="${ratio}"></progress><small>${text}</small>
    <small>${next?'다음 · '+esc(next.name):'✦ 최종 진화'}</small></button>`;
}
export function growth(filter,book,keys,id){
  const list=[...tracks.values()].filter(t=>!t.hidden).map(t=>progress(t,book,keys));
  if(filter==='owned'){
    const earned=[...tracks.values()].filter(t=>t.stages.some(c=>keys.has(c.key)));
    return earned.length?`<details><summary>보유한 진화 칭호 · ${[...keys].filter(k=>k.startsWith('evo:')).length}개</summary>
      <div class="evo-grid">${earned.map(t=>tile(progress(t,book,keys),id)).join('')}</div></details>`:'';
  }
  if(filter==='growth'){
    const series=list.filter(x=>!x.t.champ);
    const secrets=[...tracks.values()].filter(t=>t.hidden);
    return `<p class="note">정규 시즌 통산 · 단계별로 눌러서 달성 경기와 시즌 기록을 확인하세요. 킬·데스·도움·MVP·ACE는 분석된 경기만 집계해요.</p>
      <div class="evo-grid">${series.filter(x=>!x.t.branch).map(x=>tile(x,id)).join('')}</div>
      <h3>통산 10경기부터 · 분기 진화</h3><p class="note">전투·승리·지원 세 갈래를 모두 수집할 수 있어요. 첫 경기부터 누적돼요.</p>
      <div class="evo-grid">${series.filter(x=>x.t.branch).map(x=>tile(x,id)).join('')}</div>
      <h3>히든 진화</h3><div class="evo-grid">${secrets.map(t=>keys.has(t.stages[0].key)?tile(progress(t,book,keys),id):'<div class="evo-tile locked">??? · 획득 시 공개</div>').join('')}</div>`;
  }
  if(filter==='atlas'){
    const champs=list.filter(x=>x.t.champ).sort((a,b)=>b.value-a.value||b.wins-a.wins);
    return `<p>공식 칭호 ${champs.filter(x=>!x.next).length} / ${champs.length}개 · 플레이 ${champs.filter(x=>x.value).length}종</p>
      <p class="note">입문자 1경기 → 숙련자 2경기 → 장인 4경기 → 공식 칭호 6경기 또는 4승</p>
      <div class="ui-filters"><label>챔피언 검색 <input type="search" id="atlas-search" placeholder="이름 또는 공식 칭호"></label><select id="atlas-stage" aria-label="획득 단계"><option value="">전체 단계</option><option value="0">미획득</option><option value="1">입문자</option><option value="2">숙련자</option><option value="3">장인</option><option value="4">최종 진화</option></select></div>
      <div class="evo-grid atlas">${champs.map(({t,last,next,text})=>`<button class="evo-tile rank-${last?.rank??0} ${last?'earned':'locked'} ${next?'':'complete'}" data-stage="${last?.level||0}" data-tip="${esc(last?.name||t.label+' 미획득')} · ${text}${next?' → '+esc(next.name):''}" data-action="title-track" data-id="${esc(id)}" data-value="${t.id}">
      <img loading="lazy" alt="" src="${championImage(t.champ)}"><strong>${esc(t.label)}</strong><small>${['미획득','입문자','숙련자','장인','전설'][last?.level||0]}</small></button>`).join('')}</div>`;
  }
  const close=list.filter(x=>x.next&&x.ratio>0).sort((a,b)=>b.ratio-a.ratio).slice(0,3);
  return close.length?`<h3>다음 진화까지</h3><div class="evo-grid">${close.map(x=>tile(x,id)).join('')}</div>`:'';
}
export function trackDetail(track,id,books,earned,periods,pins,selected){
  const t=tracks.get(track),live=earned.get(id);
  const held=new Set(books.find(x=>x.id===id)?.keys||[]);
  const keys=new Set([...held,...(live?.keys||[])]);
  if(!t||t.hidden&&!keys.has(t.stages[0].key))throw Error('아직 공개되지 않은 칭호예요.');
  const {value,wins}=progress(t,live,keys),r=live?.evolution?.get(track);
  const overall=standingsFor(earned,id,t.stages[0].key);
  return `<section class="evo-info"><h3>${esc(t.label)} · ${value}${t.unit} ${t.champ?' · '+wins+'승 '+(value-wins)+'패':''}
      ${value?' · '+overall.rank+'위':''}${overall.top?' 👑 최고 기록':''}</h3>
    <p class="note">동일 경기에서 달성하면 공동 순위예요. 보유 칭호는 유지되고 기록 순위는 현재 유효한 경기 기준이에요.</p>
    ${t.stages.map(c=>{
      const stamp=live?.stamps?.get(c.key),owned=keys.has(c.key);
      const {order,count}=standingsFor(earned,id,c.key);
      const mark=order===1?'🥇 최초 달성':order===2?'🥈 두 번째':order===3?'🥉 세 번째':order+'번째';
      return `<article class="rank-${c.rank}"><strong>${ranks[c.rank]} · ${esc(c.name)}</strong>
      <p>${esc(c.rule)}</p>
      ${stamp?`<p>${dayKey(stamp.at)} · ${esc(stamp.pick||'챔피언 미기록')} · 당시 ${stamp.value}${t.unit}${t.champ?' · '+stamp.wins+'승':''}</p>
      <p>${mark} · ${count===1?'유일 달성':count+'명 달성'}</p>${button('open-record','달성 경기 보기',stamp.match,'')}`:owned?'보관 중':'미획득'}
      ${held.has(c.key)?(selected===c.key?'대표 장착 중':button('title-equip','대표로 장착',id,c.key))+button('title-pin',pins.includes(c.key)?'내리기':'전시',id,c.key):owned?'운영자 동기화 대기':''}</article>`;
    }).join('')}
    <h3>시즌별 기록</h3>${periods.filter(p=>r?.seasons.has(p.start)).map(p=>{
      const v=r.seasons.get(p.start);return `<p>${esc(p.name)} · ${v.value}${t.unit}${t.champ?' · '+v.wins+'승':''}</p>`;
    }).join('')||'기록 없음'}</section>`;
}
