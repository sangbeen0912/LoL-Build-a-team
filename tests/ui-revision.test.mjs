import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTeams,demoState} from '../src/domain.js';
import {champions} from '../src/champions.js';
import {computeLeague} from '../src/league.js';
import {playerCard} from '../src/league-view.js';
import {prepareReport} from '../src/analysis.js';
import {insightsView,styleNote} from '../src/insights.js';
import {growth} from '../src/evolution-view.js';
import {collection} from '../src/title-view.js';

const m=buildTeams(demoState().players.slice(0,10)).results[0];
const player=m.blue[0].player;
const rows=[...m.blue,...m.red].map(({player},i)=>({id:player.id,champ:champions[i].id,k:i===0?25:i===6?15:0,d:i===0?0:i===5?15:3,assists:1,cs:100,gold:i===0?21000:10000,vision:5}));
const games=Array.from({length:6},(_,i)=>({...m,id:'g'+i,createdAt:i+1,...prepareReport(m,rows,'blue','30:00')}));
const period=computeLeague(games).periods[0];

test('all player types have explanations and accessible, metric-specific hints',()=>{
  for(const type of ['도박형','살림꾼형','든든한 국밥형','교전 지향형','하이퍼 캐리형','이니시에이터형','육각형 인재','표본 부족','지표 부족'])assert.ok(styleNote(type));
  const html=insightsView(period,player.id,'',player);
  assert.equal(html.match(/<g role="button" tabindex="0" data-tip=/g).length,6);
  assert.equal(html.match(/data-action="open-record"/g).length,2);
  assert.match(html,/class="style-note"/);
  assert.match(html,/표준편차/);
  assert.doesNotMatch(html,/전투력은 KDA와/);
});
test('tabs retain the selected player and lane and include tier history points',()=>{
  const html=playerCard(period,player,'top',player,false,'skill');
  assert.match(html,/data-action="card-tab" data-value="skill" aria-pressed="true"/);
  assert.match(html,/data-action="card-lane" data-value="top" aria-pressed="true"/);
  assert.match(html,/승리 · 가렌/);
  assert.doesNotMatch(playerCard(period,player,'top',player,false,'champ',true),/data-action="card-tab"/);
});
test('atlas keeps all stages searchable and hidden names stay out of filters',()=>{
  const atlas=growth('atlas',null,new Set(),player.id);
  assert.equal(atlas.match(/data-stage="0"/g).length,champions.length);
  assert.match(atlas,/id="atlas-stage"/);
  const html=collection({person:player,books:[],earned:new Map(),periods:[period],equipped:new Map(),filter:'hidden'});
  assert.match(html,/id="award-grade"/);
  assert.doesNotMatch(html,/운명의 장난|협곡의 부처/);
});
