import {evolve,evolutions} from './evolution.js';
import {LANES,TIERS} from './domain.js';
import {championById,signatureChampions} from './champions.js';
import {dayKey,tierName} from './league.js';
import {reportRows,performance} from './analysis.js';
import {chance,links} from './rating-model.js';

export const ranks=['일반','희귀','영웅','전설','신화','시즌 한정','히든'];
const definitions=[
 ['ruler','협곡의 지배자',3,'시즌 15전 이상 · 승률 70% 이상',15],
 ['win5','승리의 공식',1,'5연승',5],
 ['win10','무패신화',4,'10연승',10],
 ['giant','자이언트 킬러',2,'내전 티어 두 단계 이상 높은 맞라인 상대에게 5승',5],
 ['proof','증명 완료',2,'등록 티어보다 한 단계 이상 높은 내전 티어 달성',1],
 ['disaster','인간 재앙',4,'한 시즌 MVP 10회',10],
 ['comeback','불굴의 의지',3,'5연패 이상 직후 5연승',5],
 ['peak','고점 갱신',3,'한 라인에서 시즌 시작 대비 500점 상승',500],
 ...LANES.map((l,i)=>['lane'+i,['고독한 황제','협곡의 설계자','황제의 귀환','인간 넥서스','보이지 않는 손'][i],2,l.name+' 15전 이상 · 승률 65% 이상',15]),
 ['all','올라운더',2,'5개 라인에서 각각 3승',5],
 ['pentagon','오각형 인간',4,'전 라인 각각 5전 이상 · 승률 50% 이상',5],
 ['main','원챔 장인',1,'같은 챔피언 20전',20],
 ['human','인간 ○○',3,'같은 챔피언 10전 이상 · 승률 80% 이상',10],
 ['wide','챔피언 폭격기',2,'서로 다른 챔피언 30개 플레이',30],
 ['fake','숙련도 사기꾼',1,'경기 당시 시그니처 한 챔피언 10전 이상 · 승률 30% 이하',10,true],
 ['ban','필밴 대상',3,'같은 챔피언으로 7연승',7],
 ['artisan','장인의 품격',3,'같은 챔피언 30승',30],
 ['variety','이것도 할 줄 알아',1,'서로 다른 챔피언 10개로 승리',10],
 ['soul','영혼의 듀오',3,'같은 듀오와 10전 이상 · 승률 80% 이상',10],
 ['pair','환상의 짝꿍',2,'같은 듀오와 5연승',5],
 ['discord','불협화음',1,'같은 듀오와 10전 이상 · 승률 20% 이하',10,true],
 ['counter','인간 상성',2,'같은 맞라인 상대에게 5연승',5],
 ['nemesis','천적',3,'같은 맞라인 상대에게 10승 이상 · 승률 75% 이상',10],
 ['bully','담당 일진',3,'같은 맞라인 상대에게 7연승',7,true],
 ['enemy','서로가 원수',1,'같은 상대와 맞라인 20전',20],
 ['divorce','이혼 위기',1,'같은 듀오와 5연패',5,true],
 ['loss5','우리 팀만 아니면 돼',0,'5연패',5,true],
 ['loss10','재앙의 시작',3,'10연패',10,true],
 ['bus','버스 탑승객',1,'활약도 하위 3명에 들고 5승',5,true],
 ['driver','면허 없는 기사',2,'경기 MVP로 5패',5,true],
 ['unlucky','억울한 사람',2,'패배팀 ACE 10회',10,true],
 ['tears','눈물의 에이스',2,'3경기 연속 패배팀 ACE',3,true],
 ['donate','협곡의 기부천사',0,'한 경기 15데스 이상',15,true],
 ['gray','회색 화면 전문가',1,'분석 10전 이상 · 평균 데스 10 이상',10,true],
 ['vision','와드가 뭐죠?',0,'25분 이상 경기에서 시야 점수 10 미만',1,true],
 ['peace','평화주의자',1,'0킬로 5승',5,true],
 ['lucky','팀운의 신',2,'예상 승률 40% 이하에서 5승',5,true],
 ['fraud','티어 사기꾼',1,'등록 티어보다 두 단계 이상 낮은 내전 티어',2,true],
 ['drop','강등 방어 실패',1,'하루 점수 순손실 150점',150,true],
 ['home','집에 가고 싶다',0,'하루 7경기 참가',7,true],
 ['attendance','개근상',2,'종료 시즌 전체 경기 중 90% 이상 참가',90],
 ['secret1','무결점',6,'데스 없이 킬과 어시스트 합계 20 이상',1],
 ['secret2','다섯 빛깔 승리',6,'하루 동안 다섯 라인에서 모두 승리',5],
 ['secret3','역전의 주인공',6,'예상 승률 25% 이하에서 MVP로 승리',1],
 ['immortal','불사신',6,'3경기 연속 0데스',3],
 ['tank25','살인전차',6,'한 경기 25킬 이상',25],
 ['passenger','의문의 승객',6,'0킬 10데스 이상으로 승리',1,true],
 ['buddha','협곡의 부처',6,'0킬 0데스 20어시스트 이상',1],
 ['alternating','운명의 장난',6,'승패를 번갈아 10경기 기록',10],
 ['recovery','인간승리',6,'10연패 이상 직후 5연승',5],
 ['carry3','내가 캐리할게',6,'3경기 연속 MVP',3],
 ['traitor','배신자',6,'직전 참가 경기 팀원 4명을 상대로 승리',1,true],
 ['diverse10','챔피언의 신',6,'서로 다른 챔피언으로 10연승',10],
 ['miracle','기적의 사나이',6,'예상 승률 20% 이하에서 3승',3]
];
export const catalog=definitions.map(([key,name,rank,rule,goal,joke=false])=>({key,name,rank,rule,goal,joke}));
export const trophies=['최다승','승률왕','MVP',...LANES.map(l=>'최고의 '+l.name),'최고의 듀오','성장왕','철인','최고의 예능인'];
const byKey=new Map(catalog.map(d=>[d.key,d]));
export function describe(key,periods){
  if(typeof key!=='string')return;
  if(evolutions.has(key))return evolutions.get(key);
  if(byKey.has(key)&&key!=='human')return byKey.get(key);
  const [type,num,tail]=key.split(':');
  if(type==='human'&&championById.has(num))return {...byKey.get(type),key,name:'인간 '+championById.get(num).name};
  if(type==='season'&&Number.isInteger(+tail)&&trophies[+tail]){
    const season=periods.find(p=>p.start===+num);
    if(season)return {key,name:season.name+' '+trophies[+tail],rank:5,joke:+tail===11,rule:'시즌 종료 보상'};
  }
  if(type==='custom'&&/^[0-4]$/.test(num)&&tail)return {key,name:key.slice(9),rank:+num,rule:'운영자 지급'};
}
export function customKey(name,rank){
  const text=name.trim();
  if(!text||text.length>24||!Number.isInteger(rank)||rank<0||rank>4||text.includes(':'))throw Error('칭호는 콜론 없이 1~24자로 입력해주세요.');
  return 'custom:'+rank+':'+text;
}
const stats=()=>({n:0,w:0,run:0,loss:0});
function update(map,id,won){
  const r=map.get(id)||stats();
  r.n++;r.w+=+won;r.run=won?r.run+1:0;r.loss=won?0:r.loss+1;map.set(id,r);return r;
}
function member(){
  return {keys:new Set(),progress:new Map(),lanes:new Map(),foes:new Map(),duos:new Map(),champs:new Map(),sigs:new Map(),
    wonChamps:new Set(),streak:0,loss:0,rebound:false,counts:{},ace:0,day:'',daily:0,net:0,roles:new Set(),deaths:0,analyzed:0};
}
function mark(p,key,value,variant=key){
  const goal=byKey.get(key).goal;
  if(value>=goal)p.keys.add(variant);
  p.progress.set(key,Math.min(goal,Math.max(p.progress.get(key)||0,Math.floor(value))));
}
function count(p,key){p.counts[key]=(p.counts[key]||0)+1;mark(p,key,p.counts[key])}
function ratio(p,key,r,percent,low=false,variant=key,wins=false){
  const ok=low?r.w*100<=r.n*percent:r.w*100>=r.n*percent;
  const goal=byKey.get(key).goal;
  mark(p,key,Math.min(wins?r.w:r.n,ok?goal:goal-1),variant);
}
const tierIndex=score=>TIERS.indexOf(tierName(score).split(' ')[0]);
function leaders(people,score,give){
  let best=0,winners=[];
  for(const p of people){
    const value=score(p);
    if(value>best){best=value;winners=[]}
    if(value===best&&value>0)winners.push(p);
  }
  for(const p of winners)give(p);
}

// Prefix checks preserve achievements even when a streak ends or win rate falls.
export function collectTitles(league){
  const books=new Map();let order=0;
  for(const period of league.periods){
    if(period.off)continue;
    const season=new Map(),pairs=new Map();
    let total=0;
    for(const m of period.records){
      if(m.result!=='blue'&&m.result!=='red')continue;
      total++;order++;
      const entries=[...m.blue,...m.red],report=reportRows(m);
      const scores=report.length?performance(report).map(v=>v.score):[];
      const best=Math.max(...scores),ranked=[...scores].sort((a,b)=>a-b);
      const day=dayKey(m.createdAt);
      const blueChance=chance(m.metrics.blueTotal-m.metrics.redTotal);
      for(const [i,{player,stat}] of entries.entries()){
        const id=player.id,side=i<5?0:5,lane=i%5,role=LANES[lane].id;
        const won=m.result===(side?'red':'blue');
        if(!books.has(id))books.set(id,member());
        const p=books.get(id);
        if(!season.has(id))season.set(id,{id,n:0,w:0,lanes:new Map(),mvp:0,peak:0,fun:0});
        const s=season.get(id);
        s.n++;s.w+=+won;
        ratio(p,'ruler',s,70);
        update(s.lanes,lane,won);
        if(p.day!==day){p.day=day;p.daily=0;p.net=0;p.roles.clear()}
        mark(p,'home',++p.daily);
        p.alternating=p.lastWin===won?1:(p.alternating||0)+1;p.lastWin=won;
        mark(p,'alternating',p.alternating);
        const opponents=entries.slice(5-side,10-side).map(e=>e.player.id);
        if(won&&p.former?.length===4&&p.former.every(x=>opponents.includes(x)))count(p,'traitor');
        p.former=entries.slice(side,side+5).map(e=>e.player.id).filter(x=>x!==id);
        if(won){
          if(p.loss>=10)p.recovery=true;
          if(p.recovery)mark(p,'recovery',p.streak+1);
          if(p.loss>=5)p.rebound=true;
          p.loss=0;p.streak++;p.roles.add(lane);
          mark(p,'secret2',p.roles.size);
          if(p.rebound)mark(p,'comeback',p.streak);
        }else{p.recovery=false;p.rebound=false;p.loss++;p.streak=0}
        for(const k of ['win5','win10'])mark(p,k,p.streak);
        for(const k of ['loss5','loss10'])mark(p,k,p.loss);
        const r=update(p.lanes,lane,won);
        ratio(p,'lane'+lane,r,65);
        mark(p,'all',[...p.lanes.values()].filter(v=>v.w>=3).length);
        mark(p,'pentagon',[...p.lanes.values()].filter(v=>v.n>=5&&v.w*2>=v.n).length);
        const line=league.details.get(m.id)?.get(id);
        if(line){
          const start=period.rows.get(id+'/'+role).initial;
          const gain=line.after-start;
          s.peak=Math.max(s.peak,gain);
          mark(p,'peak',gain);
          const gap=tierIndex(line.after)-TIERS.indexOf(stat.tier);
          mark(p,'proof',gap);mark(p,'fraud',-gap);
          p.net+=line.after-line.before;mark(p,'drop',-p.net);
          if(won&&tierIndex(line.opponent)-tierIndex(line.before)>=2)count(p,'giant');
        }
        const pick=m.championPicks?.[id];
        p.chain=won&&championById.has(pick)?[...(p.chain||[]),pick].slice(-10):[];
        mark(p,'diverse10',new Set(p.chain).size);
        if(championById.has(pick)){
          const c=update(p.champs,pick,won);
          if(won)p.wonChamps.add(pick);
          mark(p,'wide',p.champs.size);mark(p,'main',c.n);mark(p,'artisan',c.w);
          mark(p,'ban',c.run);mark(p,'variety',p.wonChamps.size);
          ratio(p,'human',c,80,false,'human:'+pick);
          if(signatureChampions(player).includes(pick))ratio(p,'fake',update(p.sigs,pick,won),30,true);
        }
        const rival=update(p.foes,entries[(i+5)%10].player.id,won);
        mark(p,'counter',rival.run);mark(p,'bully',rival.run);mark(p,'enemy',rival.n);
        ratio(p,'nemesis',rival,75,false,'nemesis',true);
        for(const [a,b] of links){
          if(lane!==a&&lane!==b)continue;
          const mate=entries[side+(lane===a?b:a)].player.id;
          const duo=update(p.duos,mate,won);
          ratio(p,'soul',duo,80);ratio(p,'discord',duo,20,true);
          mark(p,'pair',duo.run);mark(p,'divorce',duo.loss);
          if(lane===a)update(pairs,JSON.stringify([id,mate].sort()),won);
        }
        const estimate=side?1-blueChance:blueChance;
        if(won&&estimate<=.4)count(p,'lucky');
        if(won&&estimate<=.2)count(p,'miracle');
        if(!report.length){p.immortal=0;p.mvpRun=0;p.ace=0;evolve(p,m,period,role,pick,won,null,false,false,order);continue}
        const row=report[i],mvp=scores[i]===best&&best>50;
        const ace=!won&&scores[i]===Math.max(...scores.slice(side,side+5))&&scores[i]>Math.min(...scores.slice(side,side+5));
        p.mvpRun=mvp?(p.mvpRun||0)+1:0;
        p.immortal=row.d===0?(p.immortal||0)+1:0;
        evolve(p,m,period,role,pick,won,row,mvp,ace,order);
        mark(p,'carry3',p.mvpRun);mark(p,'immortal',p.immortal);mark(p,'tank25',row.k);
        if(won&&!row.k&&row.d>=10)count(p,'passenger');
        if(!row.k&&!row.d&&row.assists>=20)count(p,'buddha');
        if(mvp){mark(p,'disaster',++s.mvp);if(!won)count(p,'driver');if(won&&estimate<=.25)count(p,'secret3')}
        if(ace)count(p,'unlucky');
        p.ace=ace?p.ace+1:0;mark(p,'tears',p.ace);
        if(won&&scores[i]<=ranked[2]&&scores[i]<ranked[3])count(p,'bus');
        if(won&&!row.k)count(p,'peace');
        if(!row.d&&row.k+row.assists>=20)count(p,'secret1');
        mark(p,'donate',row.d);
        p.analyzed++;p.deaths+=row.d;
        mark(p,'gray',p.deaths>=p.analyzed*10?p.analyzed:Math.min(9,p.analyzed));
        const lowVision=Number(row.time.split(':')[0])>=25&&row.vision!=null&&row.vision<10;
        if(lowVision)count(p,'vision');
        s.fun+=Number(row.d>=15)+Number(won&&!row.k)+Number(lowVision);
      }
    }
    if(!period.end||!total)continue;
    const give=(id,i)=>books.get(id).keys.add('season:'+period.start+':'+i);
    const people=[...season.values()];
    for(const s of people)mark(books.get(s.id),'attendance',100*s.n/total);
    const awards=[s=>s.w,s=>s.n>=5?s.w/s.n:0,s=>s.mvp,
      ...LANES.map((_,i)=>s=>s.lanes.get(i)?.w||0),()=>0,s=>s.peak,s=>s.n,s=>s.fun];
    awards.forEach((score,i)=>leaders(people,score,s=>give(s.id,i)));
    leaders(pairs,([,v])=>v.n>=5?v.w/v.n:0,([ids])=>JSON.parse(ids).forEach(id=>give(id,8)));
  }
  return books;
}
