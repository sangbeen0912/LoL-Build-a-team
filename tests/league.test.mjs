import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,points,buildTeams,LANES} from '../src/domain.js';
import {ratingBand,appliedWeight,currentRating,computeLeague,dayKey,draftOptions,standings,rated,earnedTitles,tierName} from '../src/league.js';
import {teamTiers,leaguePage,plot,dateList} from '../src/league-view.js';

const players=demoState().players.slice(0,10);
const order=[0,5,1,6,2,7,3,8,4,9].map(i=>players[i].id);
const game=(at,result='blue')=>({id:String(at),createdAt:at,result,...buildTeams(players).results[0]});
const first=game(1),top=first.blue[0],key=top.player.id+'/top';
const events=[{at:2,name:'A',carry:100},{at:4,name:'',carry:0},{at:6,name:'B',carry:50}];
const replay=Array.from({length:22},(_,i)=>({...first,id:String(i+1),createdAt:i+1}));
test('automatic weights use completed lane games and changes use the game ordinal',()=>{
  for(const [games,weight,base] of [[0,0,60],[1,40,60],[5,40,60],[6,60,50],[10,60,50],[11,80,40],[20,80,40],[21,90,35],[22,90,35]]){
    assert.deepEqual(ratingBand(games),{weight,base});
    const data=computeLeague(replay.slice(0,games).reverse()),period=data.periods[0];
    assert.equal(appliedWeight(period,top.player.id,'top'),weight);
    const [p]=rated([top.player],period);
    for(const s of p.stats){
      const raw=points(top.player.stats.find(v=>v.lane===s.lane));
      const offset=period.rows.get(p.id+'/'+s.lane)?.offset||0;
      assert.equal(points(s),raw+Math.round(offset*weight/50)/2);
      if(s.lane!=='top')assert.equal(appliedWeight(period,p.id,s.lane),0);
    }
    if(!games)continue;
    const total=side=>first[side].reduce((sum,e)=>sum+period.rows.get(e.player.id+'/'+e.lane).series.at(-2),0);
    const difficulty=Math.round(10*Math.tanh((total('red')-total('blue'))/1000));
    const changes=data.changes.get(String(games));
    for(const [entry,sign] of [[top,1],[first.red[0],-1]]){
      const x=data.details.get(String(games)).get(entry.player.id);
      assert.equal(x.base,sign*base);
      assert.equal(x.teamDelta,sign*difficulty);
      assert.equal(changes.get(entry.player.id),sign*Math.min(75,Math.max(20,base+difficulty+sign*(x.lane+x.form))));
    }
  }
});
test('a new teammate has a different base change in the same match',()=>{
  const last=structuredClone(replay[20]);
  last.blue[1].player.id='new';
  const data=computeLeague([...replay.slice(0,20),last]);
  const details=data.details.get(last.id);
  assert.equal(details.get('new').base,60);
  assert.equal(details.get(top.player.id).base,35);
  assert.equal(appliedWeight(data.periods[0],'new','jungle'),40);
});
test('deleting, cancelling and restoring a result moves later matches between bands',()=>{
  const games=structuredClone(replay.slice(0,6));
  const full=computeLeague(games);
  for(const change of [{deleted:true},{result:null}]){
    const reduced=computeLeague([{...games[0],...change},...games.slice(1)]);
    assert.deepEqual(reduced.changes,computeLeague(games.slice(1)).changes);
    assert.equal(appliedWeight(reduced.periods[0],top.player.id,'top'),40);
  }
  assert.equal(appliedWeight(full.periods[0],top.player.id,'top'),60);
  assert.deepEqual(computeLeague([{...games[0],deleted:false},...games.slice(1)]).changes,full.changes);
});
test('season reset uses registered tier until first result and manual settings stay available',()=>{
  const {periods}=computeLeague([first],events);
  assert.equal(appliedWeight(periods[1],top.player.id,'top'),0);
  assert.equal(appliedWeight(periods[1],top.player.id,'top',80),80);
  assert.equal(appliedWeight(periods[2],top.player.id,'top',100),0);
  assert.equal(points(rated([top.player],periods[1])[0].stats.find(s=>s.lane==='top')),points(top.stat));
});
test('season one replays all completed matches once without overwriting registered tiers',()=>{
  const games=[game(4),game(3,null),{...game(2),deleted:true},first];
  const before=structuredClone(games);
  const {periods,changes}=computeLeague(games);
  assert.equal(periods[0].name,'시즌 1');
  const rating=currentRating(periods[0],top.player.id,top.stat);
  assert.equal(rating.games,2);
  assert.equal(rating.score,points(top.stat)+changes.get('1').get(top.player.id)+changes.get('4').get(top.player.id));
  assert.equal(rating.score,points(rated([top.player],periods[0],100)[0].stats.find(s=>s.lane==='top')));
  assert.deepEqual(games,before);
});
test('season view shows selected member form and actual champion picks in name order',()=>{
  const m=game(4,'red');
  m.championPicks={[top.player.id]:'Ahri'};
  const league=computeLeague([m,first]);
  const html=leaguePage(league,{person:top.player.id},true);
  assert.match(html,/시즌 1 · 2경기 · 10명/);
  assert.match(html,/아리 1전/);
  assert.match(html,/rose">패<.*sky">승</);
  assert.doesNotMatch(html,/랭킹|순위|프리시즌/);
  const names=standings(league.periods[0]).map(p=>p.name);
  assert.deepEqual(names,[...names].sort((a,b)=>a.localeCompare(b,'ko')));
});
test('prior named seasons keep boundaries and are distinguishable from initial season',()=>{
  const {periods}=computeLeague([first,game(2)],[{at:2,name:'시즌 1',carry:0}]);
  assert.notEqual(periods[0].name,periods[1].name);
  assert.deepEqual(periods.map(p=>p.records.length),[1,1]);
});
test('team tiers show the assigned lane separately from the blended score',()=>{
  const period=computeLeague([first]).periods[0];
  const stat={...top.stat,adjusted:100};
  const html=teamTiers(period,top.player.id,stat);
  assert.match(html,/등록/);
  assert.ok(html.includes('내전 '+tierName(period.rows.get(key).score)));
  assert.doesNotMatch(html,/초기/);
  const other=top.player.stats.find(s=>s.lane!==stat.lane);
  assert.match(teamTiers(period,top.player.id,other),/초기/);
  const next=computeLeague([first],events).periods;
  assert.match(teamTiers(next[1],top.player.id,stat),/이월/);
  assert.match(teamTiers(next[2],top.player.id,stat),/비시즌/);
});
test('only the KST current date opens by default, and older dates toggle independently',()=>{
  const midnight=Date.UTC(2026,11,17,15);
  const list=[game(midnight),game(midnight-1),game(midnight-86400001)];
  const card=m=>'<article>'+m.id+'</article>';
  const output=(closed,opened,today='2026-12-18')=>dateList(list,card,closed,opened,today);
  assert.ok(output().includes(card(list[0])));
  assert.ok(!output().includes(card(list[1])));
  const toggled=output(new Set(['2026-12-18']),new Set(['2026-12-17']));
  assert.ok(!toggled.includes(card(list[0])));
  assert.ok(toggled.includes(card(list[1])));
  assert.ok(!toggled.includes(card(list[2])));
  assert.doesNotMatch(output(undefined,undefined,'2026-12-19'),/article/);
});
test('player card isolates lane graphs, champions and pair records from the list filter',()=>{
  const a=game(1),b=structuredClone(a),id=a.blue[0].player.id;
  a.championPicks={[id]:'Ahri'};
  b.id='2';b.createdAt=2;b.result='red';b.championPicks={[id]:'Garen'};
  [b.blue[0],b.blue[1]]=[b.blue[1],b.blue[0]];
  [b.blue[3],b.red[3]]=[b.red[3],b.blue[3]];
  const data=computeLeague([b,a]);
  const card=cardLane=>leaguePage(data,{person:id,lane:'top',cardLane},false,false,players).split('<article>')[1];
  assert.match(card(''),/lane-summary/);
  assert.match(card(''),/2전 1승 1패/);
  assert.doesNotMatch(card(''),/class="trend"/);
  assert.equal(card('jungle').match(/class="trend"/g).length,1);
  assert.match(card('jungle'),/가렌 1전/);
  assert.doesNotMatch(card('jungle'),/아리/);
  assert.match(card('top'),/아리 1전/);
  assert.ok(card('top').split('듀오 · 정글')[1].includes(a.blue[1].player.name));
  assert.ok(!card('top').includes(a.blue[3].player.name));
  assert.match(card('jungle'),/듀오 · 탑/);
  assert.match(card('jungle'),/듀오 · 미드/);
  assert.ok(!card('jungle').includes(b.blue[3].player.name));
  assert.match(card('mid'),/미드 · 기록 없음/);
  assert.doesNotMatch(card('mid'),/class="trend"|가렌|아리/);
});
test('a profile without completed matches opens its own empty card',()=>{
  const person={id:'unused',name:'신규 멤버',stats:[]};
  const html=leaguePage(computeLeague([first]),{person:person.id},false,false,[person]);
  assert.match(html,/신규 멤버 · 전적 카드/);
  assert.match(html,/empty-mini">기록 없음/);
});
test('each side counts just the opposing lane and its designated duo roles',()=>{
  const period=computeLeague([first]).periods[0];
  const partners=[[1],[0,2],[1],[4],[3]];
  for(const [side,enemy] of [['blue','red'],['red','blue']]){
    first[side].forEach((entry,i)=>{
      const id=entry.player.id;
      const row=period.rows.get(id+'/'+LANES[i].id);
      const opponent=first[enemy][i].player;
      assert.deepEqual([...row.foes.keys()],[opponent.id]);
      assert.equal(row.foes.get(opponent.id).wins,Number(side==='blue'));
      assert.deepEqual([...row.duos.keys()],partners[i].map(n=>LANES[n].id));
      for(const n of partners[i]){
        const pairs=row.duos.get(LANES[n].id);
        assert.deepEqual([...pairs.keys()],[first[side][n].player.id]);
        assert.equal([...pairs.values()][0].wins,Number(side==='blue'));
      }
    });
  }
});
test('jungle separates the same partner by role across swaps and replays only active results',()=>{
  const next=structuredClone(first);
  next.id='next';next.createdAt=2;next.result='red';
  [next.blue[0],next.blue[2]]=[next.blue[2],next.blue[0]];
  [next.red[1],next.red[4]]=[next.red[4],next.red[1]];
  const games=[first,next,{...next,id:'pending',result:null},{...first,id:'hidden',deleted:true}];
  const before=structuredClone(games);
  const data=computeLeague(games);
  const id=first.blue[1].player.id,partner=first.blue[0].player.id;
  const row=data.periods[0].rows.get(id+'/jungle');
  assert.deepEqual([...row.foes.keys()],[first.red[1].player.id,first.red[4].player.id]);
  assert.equal(row.duos.get('top').get(partner).games,1);
  assert.equal(row.duos.get('top').get(partner).wins,1);
  assert.equal(row.duos.get('mid').get(partner).games,1);
  assert.equal(row.duos.get('mid').get(partner).wins,0);
  const html=leaguePage(data,{person:id,cardLane:'jungle'},false,true);
  assert.match(html,/라이벌 · 맞라인 · 2명/);
  assert.match(html,/듀오 · 탑 · 2명/);
  assert.match(html,/듀오 · 미드 · 2명/);
  assert.deepEqual(games,before);
  assert.equal(computeLeague([first,{...next,deleted:true}]).periods[0].rows.get(id+'/jungle').duos.get('mid').has(partner),false);
});
test('KST dates and tier boundaries',()=>{
  assert.equal(dayKey(Date.UTC(2026,10,30,15)),'2026-12-01');
  assert.equal(tierName(2499),'에메랄드 1');
  assert.equal(tierName(2500),'다이아몬드 4');
});
test('result replay preserves snapshots and ignores pending games',()=>{
  const games=[game(3,null),first],before=structuredClone(games);
  const {changes,periods}=computeLeague(games);
  assert.deepEqual(games,before);
  assert.equal(changes.size,1);
  assert.equal(periods[0].rows.size,10);
  const delta=[...changes.get('1').values()];
  assert.equal(delta.reduce((s,n)=>s+n,0),0);
  assert.ok(delta.every(n=>Math.abs(n)>=43&&Math.abs(n)<=75));
  assert.ok(periods[0].rows.get(key).offset>0);
  assert.ok(computeLeague([game(1,'red')]).periods[0].rows.get(key).offset<0);
});
test('deleted results disappear and restore without double counting',()=>{
  const m=game(3);
  assert.deepEqual(computeLeague([{...first,deleted:true},m]),computeLeague([m]));
  assert.deepEqual(computeLeague([{...first,deleted:false},m]).changes,computeLeague([m,first]).changes);
});
test('rankings count allies, opponents and played lanes only',()=>{
  const period=computeLeague([first]).periods[0],rows=standings(period,'top');
  assert.equal(rows.length,2);
  assert.equal(rows[0].mates.size,1);
  assert.equal(rows[0].foes.size,1);
  assert.deepEqual(rows[0].titles,[]);
  assert.deepEqual(earnedTitles(rows[0],[{name:'test',unlocked:()=>true}]),['test']);
});
test('adjustment blends only the played lane',()=>{
  const period=computeLeague([first]).periods[0];
  for(const n of [0,60,100]){
    const [p]=rated([top.player],period,n);
    for(const s of p.stats){
      const raw=points(top.player.stats.find(v=>v.lane===s.lane));
      assert.equal(points(s),raw+(s.lane==='top'?Math.round(period.rows.get(key).offset*n/50)/2:0));
    }
  }
});
test('season boundaries, off-season and first-game carry',()=>{
  const {periods,changes}=computeLeague([first,game(2),game(5)],events);
  assert.deepEqual(periods.map(s=>s.records.length),[1,1,1,0]);
  assert.equal(periods[1].rows.get(key).initial,periods[0].rows.get(key).score);
  assert.equal(changes.has('5'),false);
  const s=rated([top.player],periods[3],100)[0].stats.find(s=>s.lane==='top');
  assert.equal(points(s),points(top.stat)+Math.round(periods[1].rows.get(key).offset/2));
});
test('draft respects locks, forbidden pairs and all ten turns',()=>{
  assert.throws(()=>draftOptions(players,{teamLocks:{[order[0]]:'red'}},order.slice(0,1)));
  assert.throws(()=>draftOptions(players,{same:[[order[0],order[1]]]},order.slice(0,2)));
  assert.throws(()=>draftOptions(players,{},[order[0],order[0]]));
  const r=buildTeams(players,draftOptions(players,{},order)).results[0];
  assert.deepEqual(new Set(r.blue.map(e=>e.player.id)),new Set(order.filter((_,i)=>i%2===0)));
  assert.deepEqual(r.red.map(e=>e.lane),LANES.map(l=>l.id));
});
test('views render graph, date groups and admin-only controls',()=>{
  const data=computeLeague([first]);
  assert.match(plot(first),/polygon/);
  assert.match(leaguePage(data,{},true),/시즌 시작/);
  assert.doesNotMatch(leaguePage(data,{},false),/시즌 시작/);
  assert.match(leaguePage(data,{},false),/전적 카드/);
  assert.doesNotMatch(dateList([first],()=>'<article>',new Set([dayKey(1)])),/article/);
});
