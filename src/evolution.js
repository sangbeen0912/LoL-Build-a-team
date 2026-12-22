import {LANES} from './domain.js';
import {champions,championById} from './champions.js';

export const tracks=new Map(),evolutions=new Map();
function series(id,label,unit,goals,names,extra={}){
  const track={id,label,unit,stages:[],...extra};
  tracks.set(id,track);
  goals.forEach((goal,i)=>{
    const key='evo:'+id+':'+i;
    const item={key,id,goal,name:names[i],rank:extra.hidden?6:extra.branch?i+2:i,
      rule:label+' '+goal+unit+(extra.champ&&i===3?' 또는 4승':'')+(extra.branch?' · 통산 10경기 필요':''),
      joke:id==='deaths',level:i+1};
    track.stages.push(item);evolutions.set(key,item);
  });
}
series('games','참가','경기',[1,5,15,30,60],['신입생','단골손님','고인물','협곡 주민','내전 지박령']);
series('wins','승리','승',[1,3,7,15,30],['승리의 맛','승부사','승리 수집가','백전노장','살아있는 전설']);
series('streak','최장 연승','연승',[2,3,4,5,7],['좋은 출발','상승 기류','거침없는 질주','승리의 행진','무패의 전설'],{max:true});
series('kills','킬','킬',[10,25,50,100,180],['피맛을 본 자','사냥꾼','살육 기계','협곡의 사신','생명의 종결자']);
series('deaths','데스','데스',[10,25,50,100,180],['귀환키 고장','회색 화면 애호가','걸어다니는 300원','협곡의 자선사업가','죽음을 초월한 자']);
series('helps','도움','도움',[15,35,75,140,250],['조력자','명품 조연','숨은 공신','승리의 설계자','모든 승리의 배후']);
series('mvp','MVP','회',[1,2,3,5,8],['오늘의 주인공','해결사','에이스','압도적 존재감','GOAT']);
series('ace','ACE','회',[1,2,3,5,8],['고군분투','끝까지 싸운 자','최후의 보루','불굴의 투지','꺾이지 않는 마음']);
for(const l of LANES)series('lane-'+l.id,l.name,'경기',[1,3,7,15,30],['새내기','단골','전문가','지배자','전설'].map(s=>l.name+' '+s));
for(const c of champions)series('pick-'+c.id,c.name,'경기',[1,2,4,6],[c.name+' 입문자',c.name+' 숙련자',c.name+' 장인',c.title],{champ:c.id});
for(const [id,label,goals,names] of [
  ['kills','전투',[30,60,120],['전장의 선봉','전장의 지배자','전쟁의 신']],
  ['wins','승리',[6,12,24],['승전의 깃발','불패의 장군','승리의 신']],
  ['helps','지원',[45,90,180],['수호대장','팀의 방패','수호의 신']]
])series('path-'+id,label+' 분기',tracks.get(id).unit,goals,names,{branch:id});
for(const [id,name,rule] of [
  ['kills','사망선고','협곡의 사신 보유 · 한 경기 25킬 이상'],
  ['deaths','기적의 경제학자','협곡의 자선사업가 달성 후 15데스 이상 승리'],
  ['helps','완벽한 조연','승리의 설계자 달성 후 0킬 25도움 이상'],
  ['mvp','신계 입성','에이스 달성 후 3연속 MVP'],
  ['games','현실 로그아웃','협곡 주민 달성 후 하루 5경기'],
  ['immortal','불멸자','불사신 달성 후 5경기 연속 0데스'],
  ['ahri','매혹의 지배자','아리 공식 칭호 달성 후 아리로 5연승']
]){
  series('secret-'+id,name,'회',[1],[name],{hidden:true});
  tracks.get('secret-'+id).stages[0].rule=rule;
}

// Called in confirmed match order. Only compact title IDs are persisted.
export function evolve(p,m,period,role,pick,won,row,mvp,ace,order){
  const stats=p.evolution??=new Map();
  const stamp=p.stamps??=new Map();
  const champ=championById.get(pick);
  function add(id,amount=1){
    const t=tracks.get(id);
    const r=stats.get(id)||{value:0,wins:0,seasons:new Map()};
    stats.set(id,r);
    const season=r.seasons.get(period.start)||{value:0,wins:0,run:0};
    r.seasons.set(period.start,season);
    season.run=won?season.run+1:0;
    season.value=t.max?Math.max(season.value,season.run):season.value+amount;
    r.value=t.max?Math.max(r.value,amount):r.value+amount;
    if(won){r.wins++;season.wins++}
    for(const item of t.stages){
      if(p.keys.has(item.key))continue;
      if(t.branch&&stats.get('games').value<10)continue;
      if(r.value<item.goal&&!(t.champ&&item.level===4&&r.wins>=4))continue;
      p.keys.add(item.key);
      stamp.set(item.key,{match:m.id,at:m.createdAt,pick:champ?.name,value:r.value,wins:r.wins,order});
    }
  }
  add('games');add('wins',+won);add('streak',p.streak);add('lane-'+role);
  if(champ)add('pick-'+pick);
  if(row){
    add('kills',row.k);add('helps',row.assists);add('deaths',row.d);add('mvp',+mvp);add('ace',+ace);
  }
  for(const id of ['kills','wins','helps']){
    if(stats.has(id))add('path-'+id,id==='wins'?+won:(row?.[id==='kills'?'k':'assists']||0));
  }
  const unlock=(id,level,ok)=>{
    if(ok&&p.keys.has('evo:'+id+':'+level))add('secret-'+id);
  };
  unlock('games',3,p.daily>=5);
  if(pick==='Ahri'&&p.keys.has('evo:pick-Ahri:3')&&p.champs.get(pick)?.run>=5)add('secret-ahri');
  if(!row)return;
  unlock('kills',3,row.k>=25);unlock('deaths',3,won&&row.d>=15);
  unlock('helps',3,!row.k&&row.assists>=25);unlock('mvp',2,p.mvpRun>=3);
  if(p.immortal>=5)add('secret-immortal');
}
export function standingsFor(books,id,key){
  const value=books.get(id)?.evolution?.get(evolutions.get(key)?.id)?.value||0;
  const mine=books.get(id)?.stamps?.get(key);
  let order=1,count=0,record=0,rank=1;
  for(const book of books.values()){
    const item=book.stamps?.get(key);
    if(item){count++;if(mine&&item.order<mine.order)order++}
    const v=book.evolution?.get(evolutions.get(key)?.id)?.value||0;
    if(v>value)rank++;
    record=Math.max(record,v);
  }
  return {count,order:mine?order:null,rank,top:value>0&&value===record};
}
