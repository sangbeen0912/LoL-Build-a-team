import test from 'node:test';
import assert from 'node:assert/strict';
import {orderTitles,recentTitles,stageRecent,meter} from '../src/title-order.js';
import {collection} from '../src/title-view.js';
import {growth} from '../src/evolution-view.js';
import {tracks} from '../src/evolution.js';
import {catalog,trophies} from '../src/titles.js';

const person={id:'me',name:'나'};
const render=(options={})=>collection({person,books:[],earned:new Map(),periods:[],equipped:new Map(),filter:'all',...options});
test('acquired order prioritizes equipped, recent, held, near, unearned and hidden without mutating inputs',()=>{
  const items=[{secret:true},{owned:true,complete:true},{ratio:.8},{ratio:.3},{owned:true,fresh:7,complete:true},{owned:true,current:true,complete:true}]
    .map((x,i)=>({i,ratio:0,fresh:0,level:0,...x}));
  const ids=mode=>orderTitles(items,mode).map(x=>x.i);
  assert.deepEqual(ids('earned'),[5,4,1,2,3,0]);
  assert.deepEqual(ids('progress').slice(0,2),[2,3]);
  assert.deepEqual(ids('default'),[0,1,2,3,4,5]);
});
test('recent grants use a private per-device baseline, expire after seven days and respect historical stamps',()=>{
  const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
  const now=1000000000,week=604800000;
  assert.equal(recentTitles(storage,'one',['old'],true,now).size,0);
  const fresh=recentTitles(storage,'one',['new'],false,now);
  assert.equal(fresh.get('new'),now);
  assert.equal(recentTitles(storage,'two',[],false,now).size,0);
  assert.equal(stageRecent('new',{stamps:new Map([['new',{at:now-week}]])},fresh,now),0);
  assert.equal(stageRecent('old',{stamps:new Map([['old',{at:now-1}]])},fresh,now),now-1);
  assert.equal(recentTitles(storage,'one',[],false,now+week).size,0);
  assert.match(meter('수집률',32,120),/26.7%/);
});
test('saved and live titles are merged once, pending titles stay protected and hidden names stay private',()=>{
  const books=[{id:'me',keys:['win5','win10']}],snapshot=structuredClone(books);
  const html=render({books,online:true,earned:new Map([['me',{keys:new Set(['win10','giant']),progress:new Map([['peak',410]])}]]),
    recent:new Map([['giant',1]]),equipped:new Map([['me',{key:'win10',name:'무패신화',rank:4}]])});
  const cards=html.split('award-results">').at(-1);
  assert.ok(cards.indexOf('무패신화')<cards.indexOf('자이언트 킬러'));
  assert.ok(cards.indexOf('자이언트 킬러')<cards.indexOf('승리의 공식'));
  assert.ok(cards.indexOf('고점 갱신')<cards.indexOf('협곡의 지배자'));
  assert.ok(html.includes('3 / '+catalog.length));
  assert.match(cards,/운영자 동기화 대기/);
  assert.match(cards,/획득 임박/);
  assert.doesNotMatch(cards,/운명의 장난/);
  assert.deepEqual(books,snapshot);
});
test('evolution tracks expose highest stage even when a lower title is equipped, preserving hidden locks',()=>{
  const keys=new Set(['evo:wins:0','evo:games:0','evo:games:1','evo:games:2']);
  const html=growth('growth',null,keys,'me');
  assert.ok(html.indexOf('고인물')<html.indexOf('승리의 맛'));
  assert.doesNotMatch(html,/불멸자|secret-immortal/);
  const first=growth('growth',null,keys,'me',{selected:'evo:wins:0'});
  assert.ok(first.indexOf('승리의 맛')<first.indexOf('고인물'));
  const pick=tracks.get('pick-Leona');
  const atlas=growth('atlas',null,new Set(pick.stages.map(c=>c.key)),'me');
  assert.match(atlas,/data-stage="4"[^>]*data-value="pick-Leona"/);
  assert.ok(atlas.indexOf('data-stage="4"')<atlas.indexOf('data-stage="0"'));
});
test('season collection includes possible trophies from finished active seasons only',()=>{
  const periods=[{start:1,end:2,records:[{result:'blue'}],name:'시즌 1'},{start:2,records:[],name:'시즌 2'}];
  const html=render({filter:'season',periods,books:[{id:'me',keys:['season:1:0']}]});
  assert.ok(html.includes('1 / '+trophies.length));
  assert.equal(html.match(/<article /g).length,trophies.length);
  assert.doesNotMatch(html,/undefined|NaN/);
});
