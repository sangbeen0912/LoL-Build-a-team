import test from 'node:test';
import assert from 'node:assert/strict';
import {demoState,buildTeams} from '../src/domain.js';
import {computeLeague} from '../src/league.js';
import {prepareReport,prepareScores} from '../src/analysis.js';
import {gamesFor,recordBook,comparison} from '../src/record-book.js';
import {deepStats,tierFit} from '../src/deep-stats.js';
import {deepView,bookView,duelView} from '../src/book-view.js';

const draft=buildTeams(demoState().players.slice(0,10)).results[0];
const ids=[...draft.blue,...draft.red].map(e=>e.player.id);
const [a,b]=ids;
function game(n,result='blue',k=10){
  const rows=ids.map((id,i)=>({id,champ:['Naafiri','Ivern','Ahri','Ashe','Yuumi','Sion','Zac','Zed','Ezreal','Leona'][i],
    k:i===0?k:2,d:i===0?0:4,assists:i===0?7:1,cs:100,gold:10000,
    vision:20,wards:4,cc:i===0?0:12,blocked:2000,damage:i===0?20000:7500}));
  return {...draft,id:String(n),createdAt:n,metrics:{blueTotal:10000,redTotal:10500,ratingVersion:2},
    ...prepareReport(draft,rows,result,'20:00')};
}
test('기네스는 확정 경기만 시간순으로 재계산하며 동률을 경신으로 처리하지 않는다',()=>{
  const deleted={...game(2,'blue',50),deleted:true};
  const matches=[game(4,'blue',20),deleted,game(1),game(3,'blue',20),{...game(5),result:null}];
  const snapshot=structuredClone(matches);
  const {boards,breaks}=recordBook(gamesFor(matches));
  assert.equal(boards.kills.value,20);
  assert.equal(boards.kills.holders.length,2);
  assert.equal(boards.damage.value,1000);
  assert.equal(boards.pick.value,3);
  assert.equal(boards.win.value,3);
  assert.equal(boards.loss.value,3);
  assert.equal(boards.upset.value,500);
  assert.equal(boards.close.value,8);
  assert.ok(breaks.get('3').includes('kills'));
  assert.ok(!breaks.get('4').includes('kills'));
  assert.deepEqual(snapshot,matches);
  deleted.deleted=false;
  assert.equal(recordBook(gamesFor(matches)).boards.kills.value,50);
});
test('상세 기록이 비어 있으면 킬·인분·MVP를 만들지 않고 승패와 실제 선택 기록은 유지',()=>{
  const matches=[game(1),{...game(2),analysis:null,championPicks:{}},game(3)];
  const games=gamesFor(matches),{boards}=recordBook(games);
  assert.equal(boards.kills.count,2);
  assert.equal(boards.win.value,3);
  assert.equal(boards.mvp.value,1);
  assert.equal(boards.pick.value,1);
  const d=deepStats(games,a);
  assert.equal(d.main.n,2);
  assert.equal(d.win.n,3);
  assert.equal(d.win.analyzed,2);
  assert.equal(d.axes,undefined);
  assert.doesNotMatch(bookView([])+duelView([],[]),/NaN|undefined/);
});
test('개인 성향 및 예상 티어는 원본과 실제 점수에 영향을 주지 않는다',()=>{
  const matches=Array.from({length:11},(_,i)=>game(i,i===3?'red':'blue'));
  const snapshot=structuredClone(matches);
  prepareScores(matches);
  const league=computeLeague(matches),period=league.periods[0];
  const before=structuredClone(league.changes);
  const games=gamesFor(matches),d=deepStats(games,a,'top');
  assert.equal(d.axes.length,8);
  assert.ok(Math.abs(d.gold-.2)<1e-10);
  assert.ok(Math.abs(d.damage-.4)<1e-10);
  assert.equal(d.efficiency,2);
  assert.equal(d.top.n,3);
  assert.equal(d.bottom.n,3);
  assert.equal(d.loss.n,1);
  assert.equal(d.win.n,10);
  assert.ok(d.similar);
  assert.equal(deepStats(games,a,'mid').sample.length,0);
  const fit=tierFit(period,a)[0];
  assert.equal(fit.n,10);assert.ok(fit.estimate>fit.score);
  assert.doesNotMatch(deepView(period,a,'top'),/NaN|undefined/);
  assert.deepEqual(league.changes,before);
  assert.deepEqual(before,computeLeague(matches.map(({analysis,...m})=>m)).changes);
  assert.deepEqual(matches,snapshot);
});
test('수동 보정은 추세에서 제외하고 5전까지 전망을 보류한다',()=>{
  const matches=Array.from({length:8},(_,i)=>game(i+1));
  const {periods}=computeLeague(matches,[],[{at:6,id:a,lane:'top',score:1800}]);
  const fit=tierFit(periods[0],a)[0];
  assert.equal(fit.n,3);
  assert.equal(fit.trend,fit.score-1800);
  assert.equal(fit.estimate,null);
});
test('두 사람 비교는 같은 팀, 상대 팀, 맞라인을 구분한다',()=>{
  const games=gamesFor([game(1),game(2,'red'),game(3)]);
  assert.deepEqual(comparison(games,a,b).pairs.same,[2,1]);
  assert.deepEqual(comparison(games,a,ids[5]).pairs.lane,[2,1]);
  assert.deepEqual(comparison(games,a,ids[6]).pairs.opposite,[2,1]);
  assert.deepEqual(comparison(games,a,ids[6]).pairs.lane,[0,0]);
});
