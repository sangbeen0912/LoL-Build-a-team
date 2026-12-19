import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,buildTeams} from '../src/domain.js';
import {computeLeague,currentRating,rated} from '../src/league.js';

const players=demoState().players.slice(0,10);
const game={...buildTeams(players).results[0],id:'old',createdAt:1,result:'blue'};
const mid=game.blue[2],adc=game.red[3];
const patch=[{id:mid.player.id,lane:'mid',at:2,score:2500},{id:adc.player.id,lane:'adc',at:2,score:2800}];

test('lane corrections preserve snapshots, original deltas and unrelated lanes',()=>{
  const prior=structuredClone(game);
  const swap=structuredClone(game);
  swap.id='swap';
  swap.blue.reverse();
  [swap.blue[0],swap.blue[2]]=[swap.blue[2],swap.blue[0]];
  const old=computeLeague([game,swap]);
  const result=computeLeague([game,swap],[],patch);
  assert.deepEqual(result.changes,old.changes);
  assert.deepEqual(game,prior);
  for(const [key,row] of old.periods[0].rows){
    const updated=result.periods[0].rows.get(key);
    const c=patch.find(p=>p.id+'/'+p.lane===key);
    if(!c)assert.deepEqual(updated,row);
    else{
      assert.equal(updated.score,c.score);
      assert.deepEqual(updated.series,[...row.series,c.score]);
      assert.equal(updated.games,row.games);
      assert.equal(updated.wins,row.wins);
    }
  }
});

test('new matches move both adjusted ratings once and deletion restores them',()=>{
  const next={...game,id:'new',createdAt:3};
  const result=computeLeague([next,game],[],patch);
  const deleted=computeLeague([game,{...next,deleted:true}],[],patch);
  for(const c of patch){
    const key=c.id+'/'+c.lane;
    assert.equal(result.periods[0].rows.get(key).score,c.score+result.changes.get('new').get(c.id));
    assert.equal(deleted.periods[0].rows.get(key).score,c.score);
  }
});

test('corrections without prior games count for balancing without creating a match',()=>{
  const [period]=computeLeague([],[],patch).periods;
  assert.equal(period.rows.size,0);
  for(const entry of [mid,adc]){
    const c=patch.find(p=>p.id===entry.player.id);
    assert.equal(currentRating(period,c.id,entry.stat).score,c.score);
    assert.equal(rated(players,period,100).find(p=>p.id===c.id).stats.find(s=>s.lane===c.lane).adjusted,c.score);
  }
  const reset=computeLeague([game],[{at:3,name:'new season',carry:0}],patch).periods[1];
  assert.equal(reset.adjustments.size,0);
});

test('season 1 adjustment uses a fixed roster snapshot and permits later promotion',()=>{
  const stat={lane:'mid',tier:'마스터',lp:0};
  const id=mid.player.id;
  const corrections=[{id,lane:'mid',at:2,score:2800}];
  const matches=Array.from({length:8},(_,i)=>({...game,id:String(i),createdAt:i+3}));
  const [season]=computeLeague(matches,[],corrections).periods;
  assert.equal(season.rows.get(id+'/mid').initial,2800);
  assert.ok(currentRating(season,id,stat).score>=3000);
  assert.equal(currentRating(season,'later-member',stat).score,3000);
  assert.equal(currentRating(season,id,{...stat,lane:'jungle'}).score,3000);
  assert.equal(stat.tier,'마스터');
});
