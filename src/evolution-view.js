import {orderTitles,flags,controls,meter,stageRecent} from './title-order.js';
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
  const next=t.stages[last?.level||0];
  let ratio=next?value/next.goal:1;
  if(t.champ&&next?.level===4)ratio=Math.max(ratio,wins/4);
  if(t.branch&&next)ratio=Math.min(ratio,(book?.evolution?.get('games')?.value||0)/10);
  const text=`${value}${next?' / '+next.goal:''}${t.unit}${t.champ?' · '+wins+'승'+(next?.level===4?' / 4승':''):''}`;
  return {t,value,wins,last,next,ratio,text};
}
function tile(x,id){
  const {t,last,next,ratio,text}=x;
  if(x.secret)return '<div class="evo-tile locked" data-owned="0" data-secret="1">??? · 획득 시 공개</div>';
  const icon=t.champ?`<img loading="lazy" alt="" width="42" height="42" referrerpolicy="no-referrer" src="${championImage(t.champ)}">`:'';
  return `<button data-owned="${last?1:0}" data-secret="${t.hidden?1:0}" class="evo-tile rank-${last?.rank??0} ${last?'earned':'locked'} ${next?'':'complete'}" data-action="title-track" data-id="${esc(id)}" data-value="${t.id}">
    ${x.owned!=null?`<span class="award-tags">${flags(x)}${t.hidden?'<em class="award-tag">히든</em>':''}${t.branch?'<em class="award-tag">분기</em>':''}</span>`:''}
    <span>${icon}<span><small>${esc(t.label)} · ${last?ranks[last.rank]:'미획득'}</small><strong>${esc(last?.name||next.name)}</strong></span></span>
    <progress max="1" value="${ratio}"></progress><small>${text}</small>
    <small>${next?'다음 · '+esc(next.name):'✦ 최종 진화'}</small></button>`;
}
export function growth(filter,book,keys,id,{sort='earned',recent=new Map(),selected}={}){
  const list=[...tracks.values()].filter(t=>!t.hidden).map(t=>progress(t,book,keys));
  if(filter==='owned'){
    const earned=[...tracks.values()].filter(t=>t.stages.some(c=>keys.has(c.key)));
    return earned.length?`<details><summary>보유한 진화 칭호 · ${[...keys].filter(k=>k.startsWith('evo:')).length}개</summary>
      <div class="evo-grid">${earned.map(t=>tile(progress(t,book,keys),id)).join('')}</div></details>`:'';
  }
  if(filter==='growth'||filter==='atlas'){
    const atlas=filter==='atlas';
    const rows=[...tracks.values()].filter(t=>!!t.champ===atlas).map(t=>{
      const item=progress(t,book,keys);
      const held=t.stages.filter(c=>keys.has(c.key));
      const secret=t.hidden&&!item.last;
      return {...item,owned:!!item.last,current:held.some(c=>c.key===selected),secret,
        fresh:Math.max(0,...held.map(c=>stageRecent(c.key,book,recent))),complete:!item.next,
        level:item.last?.level||0,ratio:secret?0:Math.min(1,item.ratio)};
    });
    if(atlas)rows.sort((a,b)=>b.value-a.value||b.wins-a.wins);
    const ordered=orderTitles(rows,sort);
    if(!atlas){
      const stages=rows.flatMap(x=>x.t.stages);
      return `${meter('진화 단계 수집률',stages.filter(c=>keys.has(c.key)).length,stages.length)}
        <p class="note">시리즈별 최고 보유 단계를 표시해요. 분기 진화는 통산 10경기부터 열려요. 달성률순은 다음 단계가 가까운 순서예요.</p>
        ${controls(sort,'<input type="search" id="growth-query" aria-label="진화 칭호 검색" placeholder="시리즈 또는 칭호 검색"><select id="growth-kind" aria-label="진화 종류"><option value="">전체 종류</option><option value="regular">일반</option><option value="branch">분기</option><option value="secret">히든</option></select>')}
        <div class="evo-grid growth-list award-results">${ordered.map(x=>tile(x,id)).join('')}</div>`;
    }
    const extra=`<input type="search" id="atlas-search" aria-label="챔피언 검색" placeholder="챔피언 또는 공식 칭호">
      <select id="atlas-stage" aria-label="획득 단계"><option value="">전체 단계</option><option value="0">미획득</option><option value="1">입문자</option><option value="2">숙련자</option><option value="3">장인</option><option value="4">최종 진화</option></select>`;
    return `${meter('챔피언 수집률',rows.filter(x=>x.owned).length,rows.length)}
      <p class="note">공식 칭호 ${rows.filter(x=>!x.next).length} / ${rows.length}개 · 입문자 1경기 → 숙련자 2경기 → 장인 4경기 → 공식 칭호 6경기 또는 4승</p>
      ${controls(sort,extra)}
      <div class="evo-grid atlas award-results">${ordered.map(x=>{
        const {t,last,next,text,level}=x;
        return `<button data-owned="${last?1:0}" class="evo-tile rank-${last?.rank??0} ${last?'earned':'locked'} ${next?'':'complete'}" data-stage="${level}" data-tip="${esc(last?.name||t.label+' 미획득')} · ${text}${next?' → '+esc(next.name):''}" data-action="title-track" data-id="${esc(id)}" data-value="${t.id}">
        <span class="atlas-art"><img loading="lazy" alt="" src="${championImage(t.champ)}">${x.current||x.fresh||!x.owned&&x.ratio>=.8?flags(x):''}</span>
        <strong>${esc(t.label)}</strong><small>${['미획득','입문자','숙련자','장인','최종 진화'][level]}</small>
        <progress aria-label="다음 단계 달성률" value="${x.ratio}" max="1"></progress></button>`;
      }).join('')}</div>`;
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
