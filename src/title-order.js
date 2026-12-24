const week=7*24*60*60*1000;

// Older title books have IDs only. First observation is a baseline, not a grant date.
export function recentTitles(storage,scope,fresh=[],baseline=false,now=Date.now()){
  const key='title-recent:'+scope;
  try{
    const entries=JSON.parse(storage.getItem(key)||'[]');
    const recent=new Map(entries.filter(([k,at])=>typeof k==='string'&&at<=now&&at>now-week));
    if(!baseline)for(const k of fresh)recent.set(k,now);
    if(fresh.length||recent.size!==entries.length)storage.setItem(key,JSON.stringify([...recent]));
    return recent;
  }catch{return new Map()}
}

export function stageRecent(key,book,recent,now=Date.now()){
  const at=book?.stamps?.get(key)?.at??recent.get(key);
  return at<=now&&at>now-week?at:0;
}

export function orderTitles(items,mode='earned'){
  if(mode==='default')return items;
  const group=x=>x.current?0:x.fresh?1:x.owned?2:x.secret?5:x.ratio>=.8?3:4;
  return [...items].sort((a,b)=>{
    if(mode==='progress'){
      const priority=x=>x.secret?2:x.complete?1:0;
      return priority(a)-priority(b)||b.ratio-a.ratio||b.level-a.level;
    }
    return group(a)-group(b)||b.fresh-a.fresh||b.level-a.level||b.ratio-a.ratio;
  });
}
export function flags(x){
  const state=x.current?'장착 중':x.owned?'획득':x.ratio>=.8&&!x.secret?'획득 임박':'';
  return `${state?`<em class="award-tag ${x.current?'wearing':x.owned?'held':'close'}">${state}</em>`:''}${x.fresh?'<em class="award-tag fresh">NEW</em>':''}`;
}
export function controls(sort='earned',extra='',custom=false){
  return `<div class="ui-filters award-tools">
    ${extra}
    <select id="award-state" aria-label="칭호 획득 여부"><option value="">전체 상태</option><option value="1">획득</option><option value="0">미획득</option>${custom?'<option value="custom">운영자 지급</option>':''}</select>
    <select id="award-sort" aria-label="칭호 정렬">${[['earned','획득 우선'],['progress','달성률순'],['default','기본순']].map(([key,name])=>`<option value="${key}"${sort===key?' selected':''}>${name}</option>`).join('')}</select>
  </div>`;
}
export function meter(label,count,total){
  const percent=total?Number((100*count/total).toFixed(1)):0;
  return `<div class="award-meter"><p>${label} <b>${count} / ${total}</b> · ${percent}%</p><progress aria-label="${label}" value="${count}" max="${total||1}"></progress></div>`;
}
