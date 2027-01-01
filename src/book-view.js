import {championById} from './champions.js';
import {esc} from './insights.js';
import {dayKey,tierName} from './league.js';
import {gamesFor,recordBook,comparison,categories} from './record-book.js';
import {deepStats,dnaNames,tierFit} from './deep-stats.js';

const fmt=(v,d=2)=>v==null?'—':v.toFixed(d);
const pct=(v,n=1)=>n&&v!=null?Math.round(100*v/n)+'%':'—';
const champion=id=>esc(championById.get(id)?.name||'');
const tag='<small class="rb-tag">추정</small>';
const signed=v=>(v>0?'+':'')+v;
const line=(label,value)=>`<div class="rb-line"><span>${label}</span><b>${value}</b></div>`;
function link(h){
  const p=h.player;
  const who=p?esc(p.name)+(p.champ?' · '+champion(p.champ):''):esc(h.summary||'경기 결과');
  return `<button class="rb-match" data-action="open-record" data-id="${esc(h.match)}">
    <span>${who}</span><small>${dayKey(h.date)} ${new Date(h.date+32400000).toISOString().slice(11,16)} ›</small></button>`;
}
export function bookView(games){
  const {boards}=recordBook(games);
  return `<section class="panel rb"><h2>내전 기네스북 · <small>${games.length}경기</small></h2>
    <p>이름이나 날짜를 누르면 달성 경기를 볼 수 있어요. 승패가 확정된 경기 중 항목별로 계산 가능한 경기만 집계해요. 팀 점수와 킬 수는 블루, 레드 순서예요.</p>
    <div class="rb-grid">${Object.entries(categories).map(([key,[name,unit]])=>{
      const {value,count,holders}=boards[key];
      const first=holders[0];
      return `<article><header>${name} ${['share','close','mvp'].includes(key)?tag:''}</header>
        <strong>${value==null?'—':key==='share'?fmt(value):value.toLocaleString('ko-KR')} <small>${unit}</small></strong>
        <small>집계 ${count}경기${(key==='share'||key==='mvp')&&first?.player?.r?.provisional?' · 잠정':''}</small>
        ${first?link(first):'<p>아직 달성 기록이 없어요.</p>'}
        ${holders.length>1?`<details><summary>동률 기록 ${holders.length-1}건 더 보기</summary>${holders.slice(1).map(link).join('')}</details>`:''}</article>`;
    }).join('')}</div>
    <details><summary>기록 집계 기준</summary><p>최소 킬 격차는 두 팀 최종 킬 차이로 본 접전의 추정치예요. 전력 차이는 경기 당시 팀 총점으로 계산해요. 분당 피해량은 시간과 챔피언 피해량이 있고 합계 불일치 표시가 없는 경기만 반올림해 비교해요.</p>
    <p>연속 기록은 본인이 참가한 경기 기준이에요. 다른 챔피언으로 뛴 경기는 챔피언 연승에 영향을 주지 않아요. 챔피언 미기록은 챔피언 연승, 상세 기록 누락은 MVP 연속 기록을 끊어요. 인분과 MVP는 활약도 평가에 따른 추정치예요.</p></details></section>`;
}
export function duelView(games,ids){
  const names=new Map();
  for(const g of games)for(const p of g.members)names.set(p.id,p.name);
  const list=[...names].sort((a,b)=>a[1].localeCompare(b[1],'ko'));
  if(list.length<2)return '<p class="empty-mini">승패가 기록된 경기가 필요해요.</p>';
  const a=names.has(ids[0])?ids[0]:list[0][0];
  const b=ids[1]!==a&&names.has(ids[1])?ids[1]:list.find(([id])=>id!==a)[0];
  const data=comparison(games,a,b);
  const menu=(id,i)=>`<select data-duel="${i}" aria-label="비교 멤버 ${i+1}">${list.map(([key,name])=>`<option value="${esc(key)}" ${key===id?'selected':''} ${i===1&&key===a?'disabled':''}>${esc(name)}</option>`).join('')}</select>`;
  const metric=(label,get)=>`<div class="rb-vs"><b>${get(data.a)}</b><span>${label}</span><b>${get(data.b)}</b></div>`;
  const pair=(label,[w,l])=>line(label,w+l?`${w}승 ${l}패`:'기록 없음');
  return `<section class="panel rb rb-duel"><h2>멤버 비교</h2>
    <div class="rb-vs">${menu(a,0)}<strong>VS</strong>${menu(b,1)}</div>
    ${metric('승률',r=>pct(r.wins,r.games))}${metric('참가 경기',r=>r.games)}
    ${metric('상세 기록',r=>r.analyzed)}${metric('종합 KDA',r=>fmt(r.kda))}
    ${metric('평균 인분 '+tag,r=>fmt(r.share))}${metric('MVP / ACE '+tag,r=>r.analyzed?r.mvp+' / '+r.ace:'—')}
    <h3>${esc(names.get(a))} 기준 동반 전적</h3>
    ${pair('같은 팀',data.pairs.same)}${pair('상대 팀',data.pairs.opposite)}${pair('그중 맞라인',data.pairs.lane)}
    <p>위 지표는 각자의 전체 참가 경기 기준이에요. KDA와 개인 평가는 상세 기록이 있는 경기만 포함해요.</p></section>`;
}

export function deepView(period,id,lane){
  const d=deepStats(gamesFor(period.records),id,lane);
  const fit=tierFit(period,id,lane);
  const group=(title,x)=>line(title+' · '+x.n+'전',pct(x.w,x.n)+' / '+(x.analyzed?fmt(x.share)+'인분 ('+x.analyzed+'전)':'—'));
  const mark=(title,x)=>line(title+' · '+x.n+'전',fmt(x.share)+'인분');
  return `<section class="rb rb-deep">
    <h3>플레이어 DNA ${tag}</h3>
    ${d.axes?`<p><b>${d.type}</b> · 상세 기록 ${d.sample.length}전 · 잠정 평가 ${d.provisional}전</p>
      <div class="rb-dna">${dnaNames.map((label,i)=>`<div><span>${label}</span><meter min="0" max="100" value="${d.axes[i]??0}"></meter><b>${fmt(d.axes[i],0)}</b></div>`).join('')}</div>
      <p>${d.similar?`가장 비슷한 멤버 <b>${esc(d.similar.name)}</b> · 유사도 ${d.similar.similarity}%`:'비교할 멤버의 표본이 부족해요.'}</p>`:
      `<p>분석 가능한 경기 ${d.sample.length} / 5전 · 5전부터 유형과 유사도를 표시해요.</p>`}
    <details><summary>DNA 계산 기준</summary>
      <p>선택 기간의 같은 라인 평균을 기준으로 비교해요. 공격성은 킬 비중·분당 피해량·데스 성향, 성장 집중도는 골드 점유율과 성장 점수, 교전 관여도는 킬 관여율·도움 비중을 사용해요. 실제 한타 참여 여부는 알 수 없어요.</p>
      <p>자원 효율은 골드 대비 피해 점유율, 팀 지원은 시야·군중 제어·도움 비중을 사용해요. 챔피언별 제외 항목과 누락된 수치는 생략해요. 안정성은 생존 점수와 인분 기복을 함께 봐요.</p>
      <p>캐리력은 1.2인분 이상 비율 65%와 MVP·ACE 비율 35%, 저점 방어력은 하위 20% 평균 인분 × 50이에요. 가장 높은 항목으로 유형을 정하고 공통 5개 이상 항목의 평균 점수 차이를 100에서 빼 유사도를 계산해요.</p>
    </details>
    <h3>경기 지표 <small>기록에서 계산</small></h3>
    ${line('평균 킬 관여율',fmt(d.kp,1)+(d.kp==null?'':'%'))}
    ${line('평균 데스',fmt(d.deaths,1))}
    ${line('분당 받은 피해 / 피해 감소',fmt(d.taken,0)+' / '+fmt(d.blocked,0))}
    ${line('분당 CS / 골드',fmt(d.cs,1)+' / '+fmt(d.gpm,0))}
    ${line('분당 시야 점수',fmt(d.vision,2))}
    ${line('평균 골드 / 피해 점유율',pct(d.gold)+' / '+pct(d.damage))}
    ${line('평균 자원 효율 · '+d.valid+'전',fmt(d.efficiency))}
    <p>팀원 5명의 골드와 피해량이 모두 있는 경기에서 피해 점유율을 골드 점유율로 나눈 뒤 평균을 내요. 1이면 두 비중이 같아요.</p>
    <h3>승패별 활약과 고저점 ${tag}</h3>
    ${mark('승리',{...d.win,n:d.win.analyzed})}${mark('패배',{...d.loss,n:d.loss.analyzed})}
    ${line('패배 시 ACE 비율',pct(d.loss.awards,d.loss.analyzed))}
    ${line('1.2인분 이상 비율',pct(d.high,d.sample.length))}
    ${d.sample.length>=5?mark('상위 20%',d.top)+mark('전체 평균',d.overall)+mark('하위 20%',d.bottom):'<p>고저점 비교는 상세 기록 5전부터 가능해요.</p>'}
    <h3>챔피언 의존도</h3>
    <p>${d.most.map(champion).join(' · ')||'챔피언 기록 없음'} · 실제 선택 횟수 기준</p>
    ${group('모스트 3',d.main)}${group('그 외',d.other)}
    <p>승률은 기록값, 인분은 상세 경기 기반 추정치예요. 동률이면 먼저 플레이한 챔피언을 우선해요. 5전 미만은 참고용이에요.</p>
    <h3>내전 티어 적합도 ${tag}</h3>
    ${fit.map(x=>`<article><b>${x.lane} · ${tierName(x.score)} → ${x.estimate==null?'표본 부족':tierName(x.estimate)}</b>
      <p>최근 ${x.n}전 ${signed(x.trend)}점 · 신뢰도 ${x.trust<6?'낮음':x.trust<=20?'보통':'높음'} (${x.trust}전)
      · ${x.estimate==null?'판단 보류':x.trend>=100?'과소평가 가능성':x.trend<=-100?'과대평가 가능성':'적정 범위'}</p></article>`).join('')||'<p>해당 기간의 티어 기록이 없어요.</p>'}
    <p>화살표 뒤는 최근 최대 10경기 순증감의 절반이 이어진다고 가정한 예상치예요(최대 ±100점). 최근 순증감이 +100점 이상이면 과소평가, −100점 이하면 과대평가 가능성으로 표시해요. 시즌 시작 또는 수동 보정 후 5전부터 표시하고 신뢰도에는 이월 경기 수를 포함해요. 개인 활약도와 추정치는 실제 내전 티어에 반영하지 않아요.</p>
  </section>`;
}
