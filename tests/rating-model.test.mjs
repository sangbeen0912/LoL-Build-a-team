import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,buildTeams,points,summarize,swapTeamColors} from '../src/domain.js';
import {createPendingMatch} from '../src/match-management.js';
import {computeLeague,currentRating,appliedWeight} from '../src/league.js';
import {trend,chance,laneAdjustment,teamBonus} from '../src/rating-model.js';
import {forecast,playerCard,scoreDetails} from '../src/league-view.js';

const players=demoState().players.slice(0,10);
const team=buildTeams(players).results[0];
const top=team.blue[0],id=top.player.id,key=id+'/top';
const game=(n,result='blue')=>({...createPendingMatch(team,{createdAt:n,id:String(n)}),result});
const games=Array.from({length:14},(_,i)=>game(i+1));

test('old and new matches replay the same formula and rating breakdown adds up for every player',()=>{
  const old=games.map(m=>({...m,metrics:team.metrics}));
  const snapshots=structuredClone(old);
  const league=computeLeague([...old,game(15)]);
  assert.deepEqual(old,snapshots);
  const modern=computeLeague([...games,game(15)]);
  assert.deepEqual(league.changes,modern.changes);
  assert.deepEqual(league.details,modern.details);
  assert.ok(league.details.get('6').get(id).form>0);
  for(const [mid,details] of league.details)for(const [p,x] of details){
    const d=league.changes.get(mid).get(p);
    assert.equal(d,x.base+x.teamDelta+x.lane+x.form+x.limit);
    assert.equal(d,x.after-x.before);
    assert.equal(Math.sign(x.base),Math.sign(d));
  }
  assert.match(scoreDetails(old[0],league),/상하한 조정/);
  assert.match(scoreDetails(game(15),league),/맞라인/);
  assert.deepEqual(computeLeague(games).changes,computeLeague(games.map(m=>({...m,analysis:'ignored'}))).changes);
});

test('lane and form bonuses use pregame differences and only accelerate matching outcomes',()=>{
  assert.equal(laneAdjustment(0),0);
  assert.equal(laneAdjustment(5000),7);
  assert.equal(laneAdjustment(-5000),-7);
  assert.equal(trend([1,1,1,1]),0);
  assert.equal(trend([.1,.1,.1,.1,.1]),0);
  const league=computeLeague(games);
  const blue=league.details.get('6').get(id),red=league.details.get('6').get(team.red[0].player.id);
  assert.equal(blue.lane,-red.lane);
  assert.equal(blue.before,red.opponent);
  assert.ok(blue.form>0&&red.form<0);
  const reverse=computeLeague([...games.slice(0,5),game(6,'red')]);
  assert.equal(reverse.details.get('6').get(id).form,0);
  assert.equal(league.periods[0].rows.get(key).samples.length,10);
  const removed=computeLeague([{...game(1),deleted:true},game(2,null),...games.slice(2,6)]);
  assert.equal(removed.details.get('6').get(id).form,0);
  assert.equal(removed.periods[0].synergy[0].get(id).get(team.blue[1].player.id).games,4);
});

test('confidence carries by one quarter through offseason independently of tier carry',()=>{
  for(const carry of [0,50,100]){
    const events=[{at:15,name:'A',carry:100},{at:16,name:'',carry:0},{at:18,name:'B',carry}];
    const league=computeLeague([...games,game(15),game(17)],events);
    const [first,a,off,b]=league.periods;
    assert.equal(a.trust.get(key),3);
    assert.equal(a.rows.get(key).initial,first.rows.get(key).score);
    assert.equal(league.details.get('15').get(id).base,60);
    assert.equal(off.trust.size,0);
    assert.equal(b.rows.size,0);
    assert.equal(b.trust.get(key),1);
    assert.equal(appliedWeight(b,id,'top'),40);
    assert.equal(appliedWeight(b,id,'top',0),0);
    const stat={lane:'top',tier:'실버',division:1};
    assert.equal(currentRating(b,id,stat).score,points(stat)+Math.round((a.rows.get(key).score-points(stat))*carry/100));
    assert.equal(league.changes.has('17'),false);
  }
});

test('100% carry includes corrections on unplayed lanes, even after profile edits',()=>{
  for(const prior of [[],[game(1)]]){
    const events=[{at:3,name:'A',carry:100}],patch=[{id,lane:'top',score:2800,at:2}];
    const p=computeLeague(prior,events,patch).periods[1];
    assert.equal(currentRating(p,id,{lane:'top',tier:'골드',division:2}).score,2800);
    assert.equal(appliedWeight(p,id,'top'),40);
    assert.equal(computeLeague([...prior,game(4)],events,patch).periods[1].rows.get(key).initial,2800);
  }
});

test('synergy respects lane pairs, team locks and adjusted score priority',()=>{
  const early=computeLeague(games.slice(0,4)).periods[0];
  assert.equal(teamBonus(early.synergy,team.blue),0);
  const period=computeLeague(games.slice(0,6)).periods[0],synergy=structuredClone(period.synergy);
  assert.ok(teamBonus(synergy,team.blue)>0);
  assert.ok(teamBonus(synergy,team.red)<0);
  const metrics=summarize(team.blue,team.red,'balance',synergy);
  const flipped=swapTeamColors(team,{synergy});
  assert.equal(metrics.blueTotal,flipped.metrics.redTotal);
  assert.equal(metrics.redBonus,flipped.metrics.blueBonus);
  const opts={synergy,teamLocks:{[id]:'blue'},locks:{[id]:'top'}};
  const built=buildTeams(players,opts).results;
  assert.ok(built.length);
  for(const [i,r] of built.entries()){
    assert.equal(r.blue[0].player.id,id);
    assert.deepEqual(r.metrics,summarize(r.blue,r.red,'balance',synergy));
    if(i)assert.ok(r.metrics.totalGap>=built[i-1].metrics.totalGap);
  }
  assert.match(forecast(built[0],period),/예상 승률/);
  assert.equal(chance(0),.5);
  assert.ok(Math.abs(chance(450)+chance(-450)-1)<1e-9);
  const html=playerCard(computeLeague(games).periods[0],top.player,'top',top.player);
  assert.match(html,/최근 10경기 폼/);
  assert.match(html,/신뢰도 14전/);
});

test('20 and 75 point limits apply symmetrically with transparent totals',()=>{
  function mismatch(n,result){
    const m=game(n,result);
    for(const e of m.blue)e.stat={...e.stat,tier:'챌린저',lp:2000};
    for(const e of m.red)e.stat={...e.stat,tier:'아이언',division:4};
    return m;
  }
  const history=Array.from({length:21},(_,i)=>mismatch(i+1,'blue'));
  const league=computeLeague(history);
  const checks=[[league.details.get('21'),20,2],[computeLeague([mismatch(1,'red')]).details.get('1'),-75,2]];
  for(const [details,d,cap] of checks){
    for(const [side,sign] of [['blue',1],['red',-1]]){
      for(const e of team[side]){
        const row=details.get(e.player.id);
        assert.equal(row.after-row.before,sign*d);
        assert.equal(row.limit,sign*cap);
        assert.equal(row.base+row.teamDelta+row.lane+row.form+row.limit,sign*d);
      }
    }
  }
});

test('form scales from 4 to 10 and resets when a manual rating is applied',()=>{
  for(const [diff,extra] of [[.19,0],[.2,4],[.3,6],[.5,10],[.8,10]]){
    assert.equal(trend(Array(5).fill(diff)),extra);
    assert.equal(trend(Array(10).fill(-diff)),extra===0?0:-extra);
  }
  const patch=[{id,lane:'top',score:2500,at:6}];
  const before=structuredClone(games);
  const result=computeLeague(games,[],patch);
  const row=result.details.get('6').get(id);
  assert.equal(row.before,2500);
  assert.equal(row.form,0);
  assert.deepEqual(before,games);
  const changed=games.map(m=>({...m,championPicks:{[id]:'Ahri'},analysis:'unrelated',memo:'MVP'}));
  assert.deepEqual(result.details,computeLeague(changed,[],patch).details);
});
