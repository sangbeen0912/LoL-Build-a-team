import test from 'node:test';
import assert from 'node:assert/strict';
import {matchesQuery,pick,waitingList,recentRoster,lobbyView} from '../src/lobby.js';
const p={id:'p',name:'김학주',aliases:['우리 정글','ABC#123'],stats:[
  {lane:'mid',preferred:true},{lane:'top',disabled:true},{lane:'adc'},{lane:'support'}
]};
const q={...p,id:'q',name:'강민수'},r={...p,id:'r',name:'이지원'};
const players=[p,q,r];
const context=()=>({players,selected:new Set(),filter:{query:'',lane:'',order:'name'},favorites:new Set(),recent:new Map()});

test('이름과 인게임 닉네임은 초성, 공백, 영문 대소문자를 구분하지 않고 검색',()=>{
  for(const key of ['김학주','학주','ㄱ ㅎㅈ','우리정글','ㅇㄹㅈㄱ','abc#12','미드','원딜'])assert.ok(matchesQuery(p,key),key);
  for(const key of ['탑','서폿','ㄱㅈㅇ'])assert.equal(matchesQuery(p,key),false);
});

test('대기자만 정렬하고 주·부라인만 필터링하며 즐겨찾기를 먼저 표시',()=>{
  const ctx=context(),ids=()=>waitingList(ctx).map(x=>x.id);
  assert.deepEqual(ids(),['q','p','r']);
  ctx.selected.add('p');ctx.recent.set('r',100);ctx.filter.order='recent';
  assert.deepEqual(ids(),['r','q']);
  ctx.favorites.add('q');assert.deepEqual(ids(),['q','r']);
  ctx.filter.lane='top';assert.deepEqual(ids(),[]);
  ctx.filter.lane='adc';ctx.filter.query='이지';assert.deepEqual(ids(),['r']);
});

test('직전 경기는 삭제·보관 멤버를 제외하고 최근 참가 시각을 집계',()=>{
  const make=(createdAt,ids,deleted=false)=>({createdAt,deleted,blue:ids.map(id=>({player:{id}})),red:[]});
  const matches=[make(10,['p','q']),make(30,['r'],true),make(20,['q','gone','r'])];
  const snapshot=structuredClone(matches),{last,recent}=recentRoster(players,matches);
  assert.deepEqual(last,['q','r']);
  assert.deepEqual([...recent],[['q',20],['r',20],['p',10]]);
  assert.deepEqual(matches,snapshot);
});

test('교체한 자리만 갱신하고 중복 및 11번째 참가를 차단',()=>{
  const original=Array.from({length:10},(_,i)=>String(i)),selected=new Set(original);
  const next=pick(selected,'new','4');
  assert.deepEqual(next,original.with(4,'new'));
  assert.throws(()=>pick(selected,'new'));
  assert.throws(()=>pick(selected,'2','4'));
  assert.deepEqual([...selected],original);
});

test('선택 화면의 10칸과 결과 화면의 접힌 명단',()=>{
  const ctx={...context(),escape:String,showTier:()=>'',last:[],start:'팀 만들기',modeName:'기본'};
  ctx.selected.add('p');
  const html=lobbyView(ctx);
  assert.equal((html.match(/class="lp-empty"/g)||[]).length,9);
  assert.equal((html.match(/data-action="lobby-add"/g)||[]).length,2);
  const folded=lobbyView({...ctx,collapsed:true});
  assert.match(folded,/명단 펼치기/);
  assert.doesNotMatch(folded,/lobby-add/);
});
