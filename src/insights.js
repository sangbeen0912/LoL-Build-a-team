import {LANES} from './domain.js';
import {championById} from './champions.js';
import {reportRows,performance,scoreContext} from './analysis.js';
import {matchEntries,isDeletedMatch} from './match-stats.js';
import {dayKey} from './league.js';

export const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const mean=xs=>xs.length?xs.reduce((n,v)=>n+v,0)/xs.length:null;
const round=x=>x==null?'—':String(Math.round(x*10)/10);
const valid=m=>!isDeletedMatch(m)&&['blue','red'].includes(m.result);
const champion=(m,id)=>championById.get(m.championPicks?.[id])?.name;
export function ranked(m,prior=scoreContext(m)){
  const rows=reportRows(m);
  if(rows.length!==10)return [];
  const stats=performance(rows,prior),entries=matchEntries(m);
  const order=stats.map((_,i)=>i).sort((a,b)=>stats[b].raw-stats[a].raw||
    (rows[a].id<rows[b].id?-1:rows[a].id>rows[b].id?1:0));
  return rows.map((r,i)=>{
    const team=entries[i].team,rank=order.indexOf(i)+1;
    const leader=valid(m)&&order.find(j=>entries[j].team===team)===i;
    return {...r,...stats[i],i,team,name:entries[i].player.name,rank,award:leader?(team===m.result?'MVP':'ACE'):''};
  });
}

const dimensions=['전투력','성장력','생존력','시야 장악','팀 기여','안정성'];
function metrics(r){
  const [min,sec]=r.time.split(':').map(Number),duration=min+sec/60;
  const rate=v=>v!=null&&duration>0?v/duration:null;
  return [[(r.k+r.assists)/Math.max(1,r.d),r.excluded.includes('분당 피해량')?null:rate(r.damage)],r.excluded.includes('성장력')?[null,null]:[rate(r.gold),rate(r.cs)],
    [1/(1+r.d),r.excluded.includes('탱킹')?null:rate(r.blocked)],[rate(r.vision),rate(r.wards)],[r.kp,r.excluded.includes('군중 제어')?null:rate(r.cc)]];
}
function style(a,dev){
  if(a.slice(0,5).filter(Number.isFinite).length<4)return '지표 부족';
  if(a.every(v=>v!=null&&v>=48))return '육각형 인재';
  if(dev>=1.5)return '도박형';
  const names=['교전 지향형','하이퍼 캐리형','든든한 국밥형','살림꾼형','이니시에이터형'];
  const metrics=a.slice(0,5);
  return names[metrics.indexOf(Math.max(...metrics.filter(Number.isFinite)))];
}
export function analyze(period,id,lane,profile){
  const sample=[],pool=new Map(),lanes=new Map(),picks=new Map();
  for(const m of period.records||[]){
    if(!valid(m))continue;
    const rows=ranked(m);
    for(const r of rows){
      const role=LANES[r.i%5].id;
      if(!pool.has(role))pool.set(role,[]);
      pool.get(role).push(metrics(r));
    }
    const entries=matchEntries(m),i=entries.findIndex(e=>e.player.id===id);
    if(i<0)continue;
    const role=LANES[i%5],won=entries[i].team===m.result;
    function update(map,key){
      const item=map.get(key)||{name:key,n:0,w:0,scores:[]};
      item.n++;if(won)item.w++;if(rows[i])item.scores.push(rows[i].score);
      map.set(key,item);
    }
    if(profile?.stats?.some(s=>s.lane===role.id&&!s.disabled))update(lanes,role.name);
    if(lane&&lane!==role.id)continue;
    const pick=champion(m,id);
    if(pick)update(picks,pick);
    if(rows[i])sample.push({...rows[i],match:m.id,role,pick,date:dayKey(m.createdAt),won});
  }
  const recent=sample.slice(-10),previous=sample.slice(-20,-10);
  const avg=xs=>xs.length?xs.reduce((n,x)=>n+Math.round(x.score*10),0)/(10*xs.length):null,now=avg(recent),before=avg(previous);
  const dev=recent.length>=5?Math.sqrt(mean(recent.map(r=>(r.score-now)**2))):null;
  const axes=dimensions.slice(0,5).map((_,j)=>mean(recent.map(r=>{
    const base=pool.get(r.role.id);
    return mean(metrics(r)[j].map((v,k)=>{
      if(v==null)return null;
      const ref=mean(base.map(a=>a[j][k]).filter(Number.isFinite));
      return v+ref?100*v/(v+ref):50;
    }).filter(Number.isFinite));
  }).filter(Number.isFinite)));
  axes.push(dev==null?null:Math.max(0,100-40*dev));
  const ordered=[...sample].sort((a,b)=>b.raw-a.raw);
  const quality=s=>(s.w+2)/(s.n+4);
  const main=[...lanes.values()].filter(x=>x.n>=5).sort((a,b)=>quality(b)-quality(a)||b.n-a.n)[0];
  return {main,axes,now,before,dev,recent,previous,style:dev==null?'표본 부족':style(axes,dev),
    peak:ordered[0],low:ordered.at(-1),count:sample.length,picks:[...picks.values()].sort((a,b)=>b.n-a.n)};
}
const styleNotes={
  '도박형':'경기마다 활약도 차이가 큰 편이에요. 고점과 저점 경기를 비교해 보세요.',
  '살림꾼형':'시야 점수와 와드 설치를 종합한 시야 장악이 가장 돋보여요.',
  '든든한 국밥형':'데스와 피해 감소량으로 본 생존력이 강점이에요.',
  '교전 지향형':'KDA와 분당 피해량으로 본 전투력이 가장 돋보여요.',
  '하이퍼 캐리형':'분당 골드와 CS로 본 성장력이 강점이에요.',
  '이니시에이터형':'킬 관여율 등 팀 기여 지표가 강점이에요.',
  '육각형 인재':'여섯 항목이 모두 48점 이상으로 고르게 발달했어요.',
  '표본 부족':'유형 판정에는 상세 분석을 마친 경기 5개가 필요해요.',
  '지표 부족':'기록된 능력치가 부족해 유형을 판단하기 어려워요.'
};
export const styleNote=name=>styleNotes[name]||'';
const axisHelp=['KDA와 분당 챔피언 피해량','분당 골드와 분당 CS','적은 데스와 분당 피해 감소량','분당 시야 점수와 와드 설치 수','킬 관여율과 분당 군중 제어 수치 (제어 제외 챔피언은 킬 관여율만 적용)','100점에서 최근 활약도의 표준편차 0.1당 4점을 빼요. 최저 0점이에요.'];
function radar(axes){
  const point=(i,v)=>[160+v*Math.sin(i*Math.PI/3),137-v*Math.cos(i*Math.PI/3)];
  const ring=a=>a.map((v,i)=>Number.isFinite(v)?point(i,v):null).filter(Boolean).join(' ');
  return `<svg class="skill-chart" viewBox="-14 -8 348 295" role="group" aria-label="개인 능력치">
    ${[25,50,75,100].map(n=>`<polygon points="${ring(axes.map(()=>n))}" stroke="${n===50?'#a8b6cf':'#425069'}" stroke-dasharray="${n===50?'4 4':'none'}" fill="none"/>`).join('')}
    ${axes.filter(Number.isFinite).length>=3?`<polygon points="${ring(axes)}" fill="#529aff44" stroke="#68b4ff" stroke-width="2"/>`:''}
    ${axes.map((v,i)=>{const [x,y]=point(i,126),[cx,cy]=point(i,v);
      const diff=round(Number(round(v))-50);
      const tip=dimensions[i]+' · '+(v==null?'자료 부족':round(v)+'점')+'\n'+axisHelp[i]+(i===5?'':'\n같은 기간 같은 라인 평균 50점'+(v==null?'':' · '+(Number(diff)>0?'+':'')+diff+'점')+'\n누락된 지표는 제외해요.');
      return `${v==null?'':`<circle cx="${cx}" cy="${cy}" r="3" fill="#65dfef"/>`}<g role="button" tabindex="0" data-tip="${esc(tip)}" aria-label="${esc(tip)}" transform="translate(${x} ${y})"><rect x="-50" y="-15" width="100" height="30" rx="6" fill="transparent"/><text y="4" fill="${v==null||i===5?'currentColor':Number(round(v))>=50?'#75dece':'#ffadb7'}" text-anchor="middle" font-size="13">${dimensions[i]} ${round(v)}</text></g>`}).join('')}</svg>`;
}
const record=x=>`${esc(x.name)} · ${x.n}전 ${x.w}승 (${Math.round(100*x.w/x.n)}%)`;
export function insightsView(period,id,lane,profile){
  const a=analyze(period,id,lane,profile);
  const game=r=>`<button class="peak-link" data-action="open-record" data-id="${esc(r.match)}">${r.date} · ${r.role.name} · ${esc(r.pick||'챔피언 미기록')} · ${r.won?'승':'패'} · ${r.score.toFixed(1)}점 · ${r.grade} · ${r.share.toFixed(2)}인분${r.provisional?' (잠정)':''} ›</button>`;
  return `<details open class="skill-box"><summary>개인 실력 분석 · ${a.count}경기 · ${a.style}</summary>
    <p>추천 주라인　${a.main?record(a.main):'표본 부족'} <small>활성 라인 5전 이상 · 승률에 2승 2패를 더해 비교</small></p>
    ${a.count?`<div class="skill-body"><div>${radar(a.axes)}<small>점선 50 · 라인 평균은 안정성 제외<br>챔피언별 제외 지표는 생략해요.<br>항목을 누르면 계산 기준이 보여요.</small></div><div>
    <h3>최근 ${a.recent.length}경기 · ${a.style}</h3><p class="style-note">${styleNote(a.style)}</p>
    <p>평균 활약도 ${round(a.now)} / 10점 · 평균 ${mean(a.recent.map(r=>r.share)).toFixed(2)}인분 · 기복 지수 ${round(a.dev)}</p>
    <p>${a.previous.length===10?`이전 10경기 ${round(a.before)}점 → 최근 10경기 ${round(a.now)}점 (${a.now>a.before?'+':''}${round(a.now-a.before)})`:'10경기씩 비교하려면 분석 기록 '+(20-a.count)+'경기 필요'}</p>
    <p>고점　${game(a.peak)}</p><p>저점　${game(a.low)}</p>

    </div></div>`:'<p>상세 분석된 경기가 없어요.</p>'}
    <details><summary>챔피언별 숙련도 · ${a.picks.length}개</summary>
    ${a.picks.map(x=>`<p>${record(x)} · 평균 활약도 ${round(mean(x.scores))} (${x.scores.length}건) · ${x.n<5?'표본 부족':x.n>=20?'숙련':x.n>=10?'적응':'연습'}</p>`).join('')}</details>
    <small>활약도는 내전 티어에 반영되지 않아요. 5경기 미만은 참고용이에요.</small></details>`;
}
