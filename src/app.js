import {summary,openAnalysis} from './analysis-ui.js';
import {laneStats} from './domain.js';
import {laneEstimates} from './league.js';
import {choices,labels as laneLabels,modes as laneModes,protection,setChoices} from './lane-queue.js';
import {laneMarker,queueControls,preferenceEditor,assignmentSummary} from './lane-queue-view.js';
import {parseAliases,scoreContext} from './analysis.js';
import {scoreDetail,scoreLabel} from './score-view.js';
import {collectTitles,customKey,describe} from './titles.js';
import {badge,collection,titleAdmin} from './title-view.js';
import {releaseCorrections} from './rating-patch.js';
import {confidenceCarry,minChange,maxChange,maxTrend} from './rating-model.js';
import {tierName,standings,appliedWeight,ratingBand,currentRating,computeLeague,dayKey,rated,draftOptions} from './league.js';
import {forecast,scoreDetails,playerCard,seasonControls,leaguePage,dateList,plot,drafting} from './league-view.js';
import {MAX_TEAM_PAIRS,readTeamPairs,pruneTeamPairs} from './team-conditions.js';
import {createRematchDraft,createPendingMatch,requireDeletedMatch} from './match-management.js';
import {sameReport,buildMatchStats,matchEntries,validateChampionPicks,mergeChampionPicks,mostPlayedChampions,isDeletedMatch,requireActiveMatch} from './match-stats.js';
import {championById,championImage,searchChampions,addChampion,championVersion,signatureChampions} from './champions.js';
import {visibleGroups,firstGroup,deletionSurvivor} from './preferences.js';
import { LANES, TIERS, tierKey, tierLabel, laneName, points, validatePlayer, summarize, demoState, arrangementError, swapAssignments, swapTeamColors } from './domain.js';
import {lobbyView,waitingView,recentRoster,pick,waitingList} from './lobby.js';
import { icon } from './icons.js';
import {showcase,trackDetail} from './evolution-view.js';
import {recentTitles} from './title-order.js';
import {tracks,evolutions} from './evolution.js';
import { CloudStore,changeDisplay } from './cloud.js';
import { validateSignup, authError, playerSaveError, resetConfirmation } from './auth.js';

const root=document.querySelector('#app'), modal=document.querySelector('#modal');
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=value=>JSON.parse(JSON.stringify(value));
const uid=()=>crypto.randomUUID();
const STORE='teambuild-demo-v1';
let state, storageFailed=false;
try { state=JSON.parse(localStorage.getItem(STORE)) || demoState(); if(!Array.isArray(state.players)||state.players.some(validatePlayer)) state=demoState(); } catch {state=demoState();}
state.players.forEach(p=>p.archived??=false); state.activity??=[]; state.matches??=[];
let selected=new Set(state.selected||[]), route=location.hash.slice(1)||'home', search='', laneFilter='all';
let mode='ranked', locks={}, teamLocks={}, different=[['','']], same=[['','']], results=[], resultIndex=0, teamError='', calculating=false;
let user=null, cloudAvailable=false, cloudError='', groupId=null, group=null, members=[], claims=[], myGroups=[];
let editor=null, editorLane=null, addingLane=false, signup=false, demoProfile=state.players[0]?.id, worker=null;
let placementExpanded=false;
let generatingVersion=0, optimizeOnly=false, selectedSwap=null, arrangementIssue='', arrangementMissingId=null, undoStacks=[];
let league,view={},weight='auto',picks=null,day='',closedDays=new Set(),historyPeriod='';
const TEAM_VIEW='teambuild-formation-view';
let formationView='full';
try{if(localStorage.getItem(TEAM_VIEW)==='brief')formationView='brief';}catch{}
let lobbyKey='',favorites=new Set(),selectionUndo=[],folded=null;
const lobbyFilter={query:'',lane:'',order:'name',out:''};
function resetLobby(){
  selectionUndo=[];folded=null;
  Object.assign(lobbyFilter,{query:'',lane:'',order:'name',out:''});
}
function lobbyContext(){
  const key=JSON.stringify(['team-favorites',groupId,user?.uid]);
  if(lobbyKey!==key){
    resetLobby();lobbyKey=key;
    try{favorites=new Set(JSON.parse(localStorage.getItem(key)||'[]'))}catch{favorites=new Set()}
  }
  const players=playerList();
  if(!selected.has(lobbyFilter.out))lobbyFilter.out='';
  return {players,selected,filter:lobbyFilter,favorites,escape,registered:showRegistered,
    collapsed:folded??Boolean(results.length),undo:selectionUndo.length>0,modeName:laneModes[mode][0],
    showTier:(p,s)=>shorthand(showRegistered?tierLabel(s):laneRating(p,s)),...recentRoster(players,state.matches)};
}
function focusLobby(){
  const field=root.querySelector('#team-search');
  if(!field)return;
  field.focus({preventScroll:true});
  const box=field.getBoundingClientRect();
  if(box.top<0||box.bottom>innerHeight-120)field.closest('.lp-filter').scrollIntoView({block:'start'});
}
function changeSelection(ids){
  selectionUndo.push(clone({ids:[...selected],locks,teamLocks,same,different}));
  if(selectionUndo.length>20)selectionUndo.shift();
  selected=new Set(ids);
  lobbyFilter.out='';lobbyFilter.query='';
  invalidate();folded=false;persist();render();
}
function lobbyAction(a,id){
  const ctx=lobbyContext();
  const {players,filter,last}=ctx;
  if(a==='top')return root.querySelector('.lp-head')?.scrollIntoView({block:'start'});
  if(a==='focus'){
    root.querySelector('.lp-filter')?.scrollIntoView({block:'start'});
    return focusLobby();
  }
  if(a==='fold'){folded=!ctx.collapsed;filter.out='';render();return}
  if(a==='star'){
    if(favorites.has(id))favorites.delete(id);else favorites.add(id);
    try{localStorage.setItem(lobbyKey,JSON.stringify([...favorites]))}catch{toast('즐겨찾기를 이 기기에 저장하지 못했어요.')}
    render();return;
  }
  if(a==='undo'){
    const prior=selectionUndo.pop();if(!prior)return;
    selected=new Set(prior.ids.filter(x=>players.some(p=>p.id===x)));
    ({locks,teamLocks,same,different}=prior);
    filter.out='';filter.query='';invalidate();folded=false;persist();render();return;
  }
  if(a==='last'){
    if(!last.length)return;
    changeSelection(last);
    if(last.length<10)toast('보관되거나 없는 멤버를 제외하고 '+last.length+'명을 불러왔어요.');
    return;
  }
  if(a==='all')return changeSelection(selected.size?[]:waitingList(ctx).slice(0,10).map(p=>p.id));
  if(a==='remove')return changeSelection([...selected].filter(x=>x!==id));
  if(a==='add'){
    if(!players.some(p=>p.id===id))return;
    if(!filter.out&&selected.size>=10){
      root.querySelector('.lp-seats')?.scrollIntoView({block:'center'});
      toast('교체할 참가자 이름을 먼저 선택해주세요.');return;
    }
    const searchAgain=!!filter.query;
    changeSelection(pick(selected,id,filter.out));
    if(searchAgain)focusLobby();
    return;
  }
  if(a==='lane'){filter.lane=filter.lane===id?'':id||'';filter.query=''}
  if(a==='reset'){filter.lane='';filter.query=''}
  if(a==='swap'||a==='cancel'){filter.out=a==='cancel'||filter.out===id?'':id}
  render();
  if((a==='swap'&&filter.out)||a==='lane')root.querySelector('.lp-filter')?.scrollIntoView({block:'start'});
}

let directoryId='',archivedView=false,showRegistered=false,setting='general',statTab='league',homeSeason='',optionsOpen=false;
import {blankDraft,freeOptions,assign,draftView} from './free-draft.js';
import {gamesFor,recordBook,categories} from './record-book.js';
import {bookView,duelView} from './book-view.js';
import {ranked,analyze,styleNote} from './insights.js';
import {growth} from './evolution-view.js';
import {daily,matchesQuery,shareCard,compare} from './record-view.js';
let free=null,draftUndo=[],recordQuery='';
let historyToday=dayKey(Date.now()),openedDates=new Set();
let honorFilter='all',honorSort='earned',achievements=new Map(),equipped=new Map(),honorScope='',honorReady=false;
let loaded=new Set(),pendingGrants=new Set(),honorRetry=0;
let newAward=null;
function resetHonors(){
  newAward=null;
  if(modal.querySelector('.evo-info'))modal.close();
  loaded.clear();honorScope='';honorReady=false;honorFilter='all';honorSort='earned';pendingGrants=new Set();honorRetry=0;
}
function watchHonors(){
  if(!groupId||!group||!loaded.has('members')||!loaded.has('players'))return;
  const admin=isAdmin(),player=ownProfile()?.id;
  const scope=admin?'admin':'self:'+player;
  if(scope===honorScope)return;
  honorScope=scope;delete state.titleBooks;
  cloud.watchHonors(admin,player);
}
function addLocalGrants(grants){
  state.titleBooks??=[];
  for(const [id,keys] of grants){
    let book=state.titleBooks.find(b=>b.id===id);
    if(!book){book={id,keys:[]};state.titleBooks.push(book)}
    book.keys=[...new Set([...book.keys,...keys])];
  }
  persist();
}
function updateHonors(){
  achievements=collectTitles(league);
  equipped=new Map((state.badges||[]).map(b=>[b.id,describe(b.key,league.periods)]));
  for(const period of league.periods){
    period.badges=equipped;
    period.showcase=id=>showcase(pinsFor(id),league.periods,id);
  }
  if(groupId&&(!honorReady||!loaded.has('matches')||!state.titleBooks))return;
  const books=new Map((state.titleBooks||[]).map(b=>[b.id,new Set(b.keys)]));
  if(isAdmin()&&Date.now()>=honorRetry){
    const grants=[];
    for(const {id} of state.players){
      const keys=[...(achievements.get(id)?.keys||[])].filter(k=>!books.get(id)?.has(k)&&!pendingGrants.has(id+'|'+k));
      if(keys.length)grants.push([id,keys]);
    }
    if(grants.length){
      if(!groupId)addLocalGrants(grants);
      else{
        const pending=pendingGrants;
        const markers=grants.flatMap(([id,keys])=>keys.map(k=>id+'|'+k));
        markers.forEach(k=>pending.add(k));
        cloud.grantTitles(grants).catch(()=>{
          if(pending!==pendingGrants)return;
          honorRetry=Date.now()+30000;
          toast('칭호 지급을 저장하지 못했어요. 모임 연결과 권한을 확인해주세요.');
        }).finally(()=>markers.forEach(k=>pending.delete(k)));
      }
    }
  }
  const me=ownProfile();
  if(!me)return;
  const scopeKey=JSON.stringify([user?.uid,groupId,me.id]);
  const key='title-notice:'+scopeKey;
  try{
    const previous=localStorage.getItem(key);
    const seen=new Set(JSON.parse(previous||'[]'));
    const fresh=(state.titleBooks?.find(b=>b.id===me.id)?.keys||[]).filter(k=>!seen.has(k)&&describe(k,league.periods));
    const first=previous===null;
    if(first||fresh.length)recentTitles(localStorage,scopeKey,fresh,first);
    if(!fresh.length){if(first)localStorage.setItem(key,'[]');return}
    localStorage.setItem(key,JSON.stringify([...seen,...fresh]));
    if(first)return;
    const latest=fresh.map(k=>evolutions.get(k)).filter(Boolean).sort((a,b)=>b.rank-a.rank)[0];
    if(latest)newAward={id:me.id,item:latest,others:fresh.length-1};
    const scope=state;
    setTimeout(()=>{
      if(scope===state&&me.id===ownProfile()?.id){
        const label=latest?.level>1?'칭호 진화 성공':'새 칭호 획득';
        toast('✦ '+label+' · '+(latest?.name||describe(fresh[0],league.periods).name)+(fresh.length>1?' 외 '+(fresh.length-1)+'개':'')+' · 내 프로필에서 확인하세요.');
      }
    },450);
  }catch{}
}
const pinsFor=id=>state.badges?.find(b=>b.id===id)?.pins||[];
// Shared keyboard, pointer and tap affordances. Keep tips outside clipping panels.
const tip=document.createElement('aside');
tip.id='quick-tip';tip.hidden=true;tip.setAttribute('role','tooltip');
document.body.append(tip);
let source;
function hideTip(){
  source?.removeAttribute('aria-describedby');source=null;tip.hidden=true;
}
function quickCard(id){
  const p=state.players.find(x=>x.id===id);if(!p)return '';
  const period=league.periods.at(-1),r=standings(period).find(x=>x.id===id);
  return `<b>${escape(p.name)}</b> ${badge(equipped.get(id))}<p>${escape(period.name)} · ${r?r.games+'전 '+r.wins+'승 '+(r.games-r.wins)+'패':'기록 없음'}</p>
    ${p.stats.filter(s=>!s.disabled).map(s=>{
      const row=period.rows.get(id+'/'+s.lane);
      return `<div class="mini-line">${laneName(s.lane)} <b>${escape(laneRating(p,s))}</b> ${row?Math.round(row.wins*100/row.games)+'%':'—'}</div>`;
    }).join('')}${compactMost3(p)}`;
}
function reveal(el){
  hideTip();
  if(!el)return;
  if(el.dataset.mini)tip.innerHTML=quickCard(el.dataset.mini);
  else tip.textContent=el.dataset.tip;
  if(!tip.textContent)return;
  source=el;el.setAttribute('aria-describedby',tip.id);tip.hidden=false;
  const rect=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
  tip.style.left=Math.max(8,Math.min(innerWidth-w-8,rect.left+rect.width/2-w/2))+'px';
  tip.style.top=Math.max(8,rect.top>h+14?rect.top-h-8:Math.min(innerHeight-h-8,rect.bottom+8))+'px';
}
const hintTarget=e=>e.target.closest?.('[data-tip],[data-mini]');
document.addEventListener('pointerover',e=>{if(e.pointerType==='mouse'&&hintTarget(e)!==source)reveal(hintTarget(e))});
document.addEventListener('pointerout',e=>{if(e.pointerType==='mouse'&&source&&!source.contains(e.relatedTarget))hideTip()});
document.addEventListener('focusin',e=>reveal(hintTarget(e)||e.target.querySelector?.('.fighter[data-mini]')));
document.addEventListener('focusout',hideTip);
document.addEventListener('click',e=>{
  const el=hintTarget(e);
  if(el&&!el.closest('[data-action]'))reveal(el);
  else hideTip();
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')hideTip();
  if(['Enter',' '].includes(e.key)&&hintTarget(e)?.matches('svg *')){e.preventDefault();reveal(hintTarget(e))}
});
window.addEventListener('scroll',hideTip,true);
let longPress,heldPointer=false;
document.addEventListener('pointerdown',e=>{
  clearTimeout(longPress);heldPointer=false;
  const mini=e.target.closest('[data-mini]');
  if(!mini||e.pointerType==='mouse')return;
  longPress=setTimeout(()=>{heldPointer=true;reveal(mini)},450);
});
for(const event of ['pointerup','pointercancel','pointermove'])document.addEventListener(event,()=>clearTimeout(longPress));
document.addEventListener('click',e=>{
  if(!heldPointer)return;
  heldPointer=false;e.preventDefault();e.stopImmediatePropagation();reveal(hintTarget(e));
},true);
window.addEventListener('resize',hideTip);

function filterHonors(){
  const list=root.querySelector('.honors .award-results');
  if(!list)return;
  const read=id=>root.querySelector('#'+id)?.value||'';
  const clean=s=>s.toLowerCase().replaceAll(' ','');
  const stage=read('atlas-stage'),grade=read('award-grade'),status=read('award-state'),kind=read('growth-kind');
  const query=clean(read('atlas-search')||read('award-query')||read('growth-query'));
  for(const card of list.children){
    const d=card.dataset;
    const t=tracks.get(d.value);
    const type=d.secret==='1'?'secret':t?.branch?'branch':'regular';
    const text=t?[t.label,t.champ,...t.stages.map(c=>c.name)].join(' '):card.querySelector('strong')?.textContent||'';
    card.hidden=!!((status==='custom'?d.custom!=='1':status&&status!==d.owned)||
      (stage&&stage!==d.stage)||(grade&&grade!==d.rank)||(kind&&kind!==type)||!clean(text).includes(query));
  }
  list.scrollTop=0;
  const next=root.querySelector('.award-next');
  if(next)next.hidden=!!(query||grade||status);
  const empty=list.parentElement.querySelector('.filter-empty');
  if(!list.querySelector(':scope > :not([hidden])')){
    if(!empty)list.insertAdjacentHTML('afterend','<p class="filter-empty note">조건에 맞는 칭호가 없어요.</p>');
  }else empty?.remove();
}
document.addEventListener('change',e=>{
  if(e.target.id!=='award-sort')return;
  honorSort=e.target.value;
  render();
  root.querySelector('#award-sort')?.focus({preventScroll:true});
  filterHonors();
});
for(const event of ['input','change'])document.addEventListener(event,e=>{if(e.target.closest('.ui-filters'))filterHonors()});
document.addEventListener('click',e=>{
  for(const menu of document.querySelectorAll('.match-menu[open]'))if(!menu.contains(e.target)||e.target.closest('button'))menu.open=false;
});
function myTitles(){
  const id=ownProfile()?.id;
  const item=newAward?.id===id?newAward?.item:null;
  const notice=item&&state.titleBooks?.find(b=>b.id===id)?.keys.includes(item.key)?`<section class="showcase rank-${item.rank}">
    <span>✦ ${item.level>1?'진화 성공':'칭호 획득'} · ${escape((item.level>1?tracks.get(item.id).stages[item.level-2].name+' → ':'')+item.name)}${newAward.others?' 외 '+newAward.others+'개':''}</span>
    ${btn('기록 보기','title-track','compact ghost',`data-id="${escape(id)}" data-value="${item.id}"`)}
    ${btn('장착하기','title-equip','compact primary',`data-id="${escape(id)}" data-value="${item.key}"`)}
    ${btn('확인','title-noted','compact ghost')}</section>`:'';
  let recent=new Map();
  try{if(id)recent=recentTitles(localStorage,JSON.stringify([user?.uid,groupId,id]))}catch{}
  return notice+collection({sort:honorSort,recent,person:ownProfile(),books:state.titleBooks||[],earned:achievements,periods:league.periods,equipped,filter:honorFilter,online:!!groupId,pins:pinsFor(ownProfile()?.id)});
}
async function titleAction(a,id,value){
  if(a==='title-noted'){newAward=null;render();return}
  if(a==='title-filter'){honorFilter=value;render();return}
  if(a==='title-track'){
    if(id!==ownProfile()?.id)throw Error('내 프로필을 확인해주세요.');
    showModal('진화 기록',trackDetail(value,id,state.titleBooks||[],achievements,league.periods,pinsFor(id),equipped.get(id)?.key));return;
  }
  if(a==='title-equip'||a==='title-pin'){
    const pin=a==='title-pin';
    if(pin&&!value)throw Error('전시할 칭호를 선택해주세요.');
    if(id!==ownProfile()?.id)throw Error('본인 프로필에서만 장착할 수 있어요.');
    if(value&&(!state.titleBooks?.find(b=>b.id===id)?.keys.includes(value)||!describe(value,league.periods)))throw Error('획득한 칭호를 선택해주세요.');
    const context=state;
    if(!pin&&value===newAward?.item.key)newAward=null;
    if(groupId)await cloud.equipTitle(id,value,pin);
    else{
      const next=changeDisplay(state.badges?.find(b=>b.id===id)||{},value,pin);
      state.badges=(state.badges||[]).filter(b=>b.id!==id);
      if(next.key||next.pins.length)state.badges.push({id,...next});
      persist();render();
    }
    if(state!==context)return;
    if(modal.open&&modal.querySelector('.evo-info'))modal.close();
    toast(pin?'대표 업적을 변경했어요.':value?'대표 칭호를 장착했어요.':'칭호를 해제했어요.');return;
  }
  if(!isAdmin())throw Error('운영자만 칭호를 지급할 수 있어요.');
  const name=root.querySelector('#award-name'),rank=root.querySelector('#award-rank');
  if(a==='title-copy'){
    const item=describe(value,league.periods);
    if(item){name.value=item.name;rank.value=item.rank}return;
  }
  const recipient=playerList().find(p=>p.id===root.querySelector('#award-person').value);
  if(!recipient)throw Error('지급할 멤버를 선택해주세요.');
  const key=customKey(name.value,Number(rank.value));
  if(state.titleBooks?.find(b=>b.id===recipient.id)?.keys.includes(key))throw Error('이미 보유한 칭호예요.');
  if(!confirm(recipient.name+'님에게 ‘'+name.value.trim()+'’ 칭호를 영구 지급할까요?'))return;
  const grants=[[recipient.id,[key]]];
  if(groupId)await cloud.grantTitles(grants);
  else{addLocalGrants(grants);render()}
  toast('칭호를 지급했어요.');
}
let ratingCorrections=[],correctionVersion=0;
function resetLeague(){resetLobby();bookPeriod='';duelIds=[];profilePeriod='';profileLane='';profileTab='overview';recordTabs.clear();recordQuery='';if(modal.querySelector('#record-memo,.share-card,.score-report'))modal.close();resetHonors();if(modal.classList.contains('scan-dialog'))modal.close();correctionVersion++;ratingCorrections=[];directoryId='';homeSeason='';archivedView=false;setting='general';statTab='league';optionsOpen=false;openedDates.clear();view={};day='';closedDays.clear();weight='auto';historyPeriod='';picks=null;}
function weighted(players){return rated(players,league.periods.at(-1),weight);}
function filteredRecords(){return league.periods[historyPeriod]?.records||state.matches;}
function pointChange(m,id){
  const d=league.changes.get(m.id)?.get(id);
  return d?'<strong class="'+(d>0?'sky':'rose')+'">'+(d>0?'+':'')+d+'점</strong>':'';
}
let expandedMatches=new Set();
let historyView='matches',statView='players',statSearch='',statPerson='all',statMinGames=1,statSort='games',matchEditor=null,matchChampionSearch='',pendingMatchDeletion=null;
let matchStats=buildMatchStats(state.matches,state.players);
let defaultGroupId=null,championSearch='',pendingLaneRemoval=null;
const tabs=()=>visibleGroups(myGroups,defaultGroupId);

let authReady=false, authInProgress=false, authEmail='';
const cloud=new CloudStore(onAuth,onCloudData,onCloudError);
const playerList=()=>state.players.filter(p=>!p.archived);
const isAdmin=()=>!groupId || members.some(m=>m.id===user?.uid && m.role==='admin') || group?.ownerUid===user?.uid;
const isOwner=()=>groupId && group?.ownerUid===user?.uid;
const ownProfile=()=>groupId ? state.players.find(p=>p.ownerUid===user?.uid) : state.players.find(p=>p.id===demoProfile);
const canEdit=p=>!groupId || isAdmin() || p?.ownerUid===user?.uid;
const activePlayers=()=>playerList().filter(p=>selected.has(p.id));
const date=value=>new Intl.DateTimeFormat('ko-KR',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(new Date(value));
const btn=(label,action,kind='',extra='')=>`<button class="btn ${kind}" ${action==='save-group'?'type="submit"':`type="button" data-action="${action}"`} ${extra}>${label}</button>`;
const avatar=(p,index=0)=>`<span class="avatar a${index%5}" aria-hidden="true">${escape(p.name.slice(0,1))}</span>`;
const tier=stat=>`<span class="tier ${tierKey(stat.tier)}">${escape(tierLabel(stat))}</span>`;

const navItems=[['home','home','홈'],['team','teams','팀 편성'],['members','users','멤버 관리'],['history','history','경기 기록'],['stats','chart','전적 및 통계'],['my','user','내 프로필'],['settings','settings','모임 설정']];
function navigation(mobile=false){
  return navItems.filter(([id])=>!mobile||['home','team','history','stats'].includes(id)).map(([id,ic,label])=>
    `<a href="#${id}" ${route===id?'aria-current="page"':''}>${mobile?icon(ic):''}${mobile?({history:'기록',stats:'전적'}[id]||label):label}</a>`).join('');
}
function segments(action,items,current){
  return `<div class="segments">${items.map(([id,label])=>`<button type="button" data-action="${action}" data-value="${id}" aria-pressed="${id===current}">${label}</button>`).join('')}</div>`;
}
function portrait(p){
  const id=signatureChampions(p)[0]||mostPlayedChampions(matchStats,p.id)[0]?.championId;
  return id&&championById.has(id)?`<img class="portrait" alt="" src="${championImage(id)}">`:avatar(p);
}
function persist(){
  if(groupId){try{localStorage.setItem(`teambuild-selection-${groupId}`,JSON.stringify([...selected]));}catch{} return;}
  state.selected=[...selected];
  try{localStorage.setItem(STORE,JSON.stringify(state));}catch{if(!storageFailed){storageFailed=true;toast('기기 저장 공간이 부족해요. 설정에서 데이터를 내보내주세요.');}}
}
function toast(message){const el=document.querySelector('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),4000);}
function invalidate(){free=null;draftUndo=[];folded=null;picks=null;optimizeOnly=false;selectedSwap=null;arrangementIssue='';arrangementMissingId=null;undoStacks=[];prunePlacement();results=[];teamError='';calculating=false;generatingVersion++;worker?.terminate();worker=null;}
function addActivity(text){state.activity.unshift({id:uid(),text,createdAt:Date.now(),actorUid:'local'});state.activity=state.activity.slice(0,100);}
function currentSynergy(){return weight===0?undefined:league.periods.at(-1).synergy}
function placementOptions(){const base=baseOptions();return free?freeOptions(base,free):base}
function baseOptions(){const ids=activePlayers().map(p=>p.id);return {mode,locks,teamLocks,synergy:currentSynergy(),protection:protection(state.matches),
  estimates:laneEstimates(activePlayers(),league.periods.at(-1),weight),different:readTeamPairs(different,ids,'서로 다른 팀'),same:readTeamPairs(same,ids,'같은 팀')};}
function prunePlacement(){const ids=new Set(activePlayers().map(p=>p.id));locks=Object.fromEntries(Object.entries(locks).filter(([id])=>ids.has(id)));teamLocks=Object.fromEntries(Object.entries(teamLocks).filter(([id])=>ids.has(id)));different=pruneTeamPairs(different,ids);same=pruneTeamPairs(same,ids);}
function placementControls(){
  const players=activePlayers(),fixed=players.filter(p=>locks[p.id]||teamLocks[p.id]).length;
  const row=p=>`<div class="placement-row ${locks[p.id]||teamLocks[p.id]?'has-lock':''}"><strong title="${escape(p.name)}">${escape(p.name)}</strong><select class="placement-team ${teamLocks[p.id]?'is-fixed '+teamLocks[p.id]:''}" data-team-lock="${p.id}" aria-label="${escape(p.name)} 팀 고정">${[['','팀 자동'],['blue','블루'],['red','레드']].map(([v,l])=>`<option value="${v}" ${teamLocks[p.id]===v?'selected':''}>${l}</option>`).join('')}</select><select class="placement-lane ${locks[p.id]?'is-fixed':''}" data-lock="${p.id}" aria-label="${escape(p.name)} 라인 고정"><option value="">라인 자동</option>${locks[p.id]&&!laneStats(p,{mode}).some(s=>s.lane===locks[p.id])?`<option value="${escape(locks[p.id])}" selected>${escape(laneName(locks[p.id]))} · 사용 불가</option>`:''}${laneStats(p,{mode}).map(s=>`<option value="${s.lane}" ${locks[p.id]===s.lane?'selected':''}>${laneName(s.lane)} · ${s.estimated?'예상':laneLabels[s.assignment]}</option>`).join('')}</select>${canEdit(p)?`<button class="icon-btn placement-edit" data-action="edit-player" data-id="${p.id}" aria-label="${escape(p.name)} 라인·티어 수정" title="라인·티어 수정">${icon('edit','small')}</button>`:'<span></span>'}</div>`;
  return `<section class="panel placement-controls ${placementExpanded?'is-expanded':'is-collapsed'}" aria-label="멤버별 팀과 라인 고정"><div class="placement-heading"><h2><button class="placement-toggle" type="button" data-action="toggle-placement" aria-expanded="${placementExpanded}" aria-controls="placement-options" aria-label="배치 고정 ${placementExpanded?'접기':'펼치기'}"><span>배치 고정</span><span class="placement-overview">${players.length}명 선택 · ${fixed}명 고정</span>${icon('down','small')}</button></h2>${btn('조건 초기화','reset-placement','ghost compact')}</div><div id="placement-options" ${placementExpanded?'':'hidden'}><p class="placement-description">정한 자리만 고정하고 나머지는 자동 편성해요.</p>${players.length?`<div class="placement-grid">${[players.slice(0,5),players.slice(5,10)].filter(ps=>ps.length).map(ps=>`<div class="placement-column"><div class="placement-columns-heading" aria-hidden="true"><span>멤버</span><span>팀</span><span>라인</span><span></span></div>${ps.map(row).join('')}</div>`).join('')}</div>`:'<p class="placement-empty">아래 참가 명단에서 멤버를 선택해주세요.</p>'}<p class="placement-footnote">색상이 있는 항목은 고정 · 연필 버튼에서 라인·티어 수정 · 이번 편성에만 적용</p></div></section>`;
}
function editArrangement(change){try{const old=results[resultIndex],next=change(old);(undoStacks[resultIndex]??=[]).push(clone(old));results[resultIndex]=next;selectedSwap=null;arrangementIssue='';arrangementMissingId=null;render();toast('배치를 변경하고 라인별 전력을 다시 계산했어요.');}catch(error){arrangementIssue=error.message;arrangementMissingId=error.playerId||null;render();toast(error.message);}}
let previousPage='';
function render(){
  hideTip();
  const context=JSON.stringify([groupId,user?.uid,ownProfile()?.id,route,statTab,profileTab,honorFilter]);
  const samePage=previousPage===context;
  previousPage=context;
  const retained=samePage?[...root.querySelectorAll('.ui-filters input,.ui-filters select,#season-search')].map(el=>[el.id,el.value]):[];
  const scrollAreas=['.honor-list','.atlas','.growth-list','.ladder>div','.scan-grid'];
  const locations=samePage?scrollAreas.map(sel=>root.querySelector(sel)?.scrollTop||0):[];
  league=computeLeague(state.matches,state.seasonEvents,ratingCorrections);
  updateHonors();
  matchStats=buildMatchStats(state.matches,state.players);
  if(!navItems.some(n=>n[0]===route))route='home';
  const pending=claims.filter(c=>c.status==='pending').length;
  const pages={home:homePage,team:teamPage,members:membersPage,my:myPage,history:historyPage,stats:statsPage,settings:settingsPage};
  const rooms=user?tabs():[];
  const today=dayKey(Date.now());
  if(today!==historyToday){historyToday=today;openedDates.clear();closedDays.clear();}
  const pairOpen=root.querySelector('.fold')?.open;
  const status=cloudError?'연결 확인 필요':groupId?(group?'모임 연결됨':'연결 중'):'체험 · 기기 저장';
  root.innerHTML=`<header class="site-head"><div class="bar">
    <a class="wordmark" href="#home">팀빌드</a>
    <nav aria-label="주 메뉴">${navigation()}</nav>
    <button class="room-name" data-action="groups"><span>${escape(state.name)}</span>${icon('down','small')}</button>
    <span class="connection">${status}</span>
    ${user?`<details class="user-menu"><summary aria-label="계정 메뉴">${escape((user.displayName||user.email||'나').slice(0,1))}</summary><div><b>${escape(user.displayName||user.email)}</b><a href="#my">내 프로필</a><a href="#settings">모임 설정 ${pending||''}</a>${btn('계정 이름 변경','rename-account','ghost compact')}${btn('로그아웃','logout','ghost compact')}</div></details>`:btn('로그인','login','primary compact')}
  </div></header>
  <main class="desk" id="main-content">
  ${rooms.length>1?`<nav class="rooms" aria-label="방 바로가기">${rooms.map(g=>`<button aria-pressed="${groupId===g.id}" data-action="open-group" data-id="${escape(g.id)}">${g.id===defaultGroupId?'★ ':''}${escape(g.name)}</button>`).join('')}</nav>`:''}
  ${cloudError?`<div class="error-box">${escape(cloudError)} ${btn('다시 연결','retry-cloud','compact')}</div>`:''}
  ${groupId&&!cloudError&&(!loaded.has('players')||!loaded.has('matches'))?'<div role="status" class="notice loading-status">모임 기록을 불러오고 있어요…</div>':''}
  ${pages[route]()}</main>
  <nav class="dock" aria-label="모바일 메뉴">${navigation(true)}<button data-action="more-menu">${icon('settings')}더보기</button></nav>`;
  if(pairOpen)root.querySelector('.fold')?.setAttribute('open','');
  for(const [id,value] of retained){
    const field=root.querySelector('#'+id);
    if(field){field.value=value;if(id==='season-search')field.dispatchEvent(new Event('input',{bubbles:true}))}
  }
  if(retained.length)filterHonors();
  locations.forEach((v,i)=>{const node=root.querySelector(scrollAreas[i]);if(node)node.scrollTop=v});

}
function headline(label,actions=''){return `<div class="headline"><h1>${label}</h1>${actions}</div>`;}
function homePage(){
  const season=league.periods[homeSeason]||league.periods.at(-1),me=ownProfile();
  const records=season.records.filter(m=>m.result).reverse();
  const personal=me&&standings(season).find(p=>p.id===me.id);
  const rate=p=>p?Math.round(p.wins*1000/p.games)/10+'%':'—';
  const mine=me?records.filter(m=>matchEntries(m).some(e=>e.player.id===me.id)):[];
  const won=m=>m[m.result].some(e=>e.player.id===me?.id);
  const today=state.matches.filter(m=>!isDeletedMatch(m)&&dayKey(m.createdAt)===historyToday);
  const waiting=state.matches.filter(m=>!m.result&&!isDeletedMatch(m)).sort((a,b)=>b.createdAt-a.createdAt);
  const earned=achievements.get(me?.id),keys=new Set([...earned?.keys||[],...state.titleBooks?.find(b=>b.id===me?.id)?.keys||[]]);
  const recentAwards=[...earned?.stamps||[]].sort((a,b)=>b[1].order-a[1].order).slice(0,3);
  return `<div class="headline"><h1>${escape(state.name)}</h1>
    <select id="home-period" aria-label="홈 시즌">${league.periods.map((s,i)=>`<option value="${i}" ${season===s?'selected':''}>${escape(s.name)}</option>`).join('')}</select>
    <a class="btn primary" href="#team">팀 편성하기</a></div>
    <div class="summary-line panel four"><div>멤버<b>${playerList().length}명</b></div><div>시즌 경기<b>${records.length}경기</b></div><div>오늘 경기<b>${today.length}경기</b></div><div>내 승률<b>${rate(personal)}</b></div></div>
    ${waiting.length?btn('결과 대기 '+waiting.length+'경기 · 최근 경기 열기 ›','open-record','compact ghost pending-link',`data-id="${escape(waiting[0].id)}"`):''}
    <div class="split"><section class="panel"><h2 class="cap">최근 경기<a href="#history">전체 기록 ›</a></h2>
    ${records.slice(0,6).map(m=>{
      const e=matchEntries(m).find(e=>e.player.id===me?.id),c=e&&championById.get(m.championPicks?.[me.id]);
      return `<button class="game-link" data-action="open-record" data-id="${escape(m.id)}"><small>${dayKey(m.createdAt).slice(5)}</small>
        <b class="${(e?won(m):m.result==='blue')?'sky':'rose'}">${e?(won(m)?'승리':'패배'):(m.result==='blue'?'블루 승':'레드 승')}</b>
        <span>${e?laneName(e.stat.lane)+' · '+(c?escChampion(c):'챔피언 미기록'):escape(m[m.result][0].player.name)+' 외 4명'}</span>${e?pointChange(m,me.id):''} ›</button>`;
    }).join('')||'<p class="empty-mini">아직 결과가 입력된 경기가 없어요.</p>'}</section>
    <section class="panel"><h2 class="cap">내 전적<a href="#my">내 프로필 ›</a></h2>
    ${me?`<div class="identity">${portrait(me)}<b>${escape(me.name)}</b><span>${personal?personal.wins+'승 '+(personal.games-personal.wins)+'패':'기록 없음'}</span>
    <div class="form-run">${mine.slice(0,10).map(m=>won(m)?'<i>승</i>':'<i class="loss">패</i>').join('')}</div></div>
    ${laneTable(me,season,true)}`:'<p class="empty-mini"><a href="#my">프로필을 연결하고 내 전적 보기 ›</a></p>'}</section></div>
    <div class="split home-more"><section class="panel panel-pad"><h2>오늘의 내전 결산</h2>
    <p>블루 ${today.filter(m=>m.result==='blue').length}승　레드 ${today.filter(m=>m.result==='red').length}승　결과 대기 ${today.filter(m=>!m.result).length}경기</p>${dayButton(today,historyToday)}
    ${recentAwards.length?`<h3>최근 달성한 칭호</h3>${recentAwards.map(([key])=>badge(describe(key,league.periods))).join(' ')}`:''}</section>
    ${me?`<section class="panel panel-pad">${growth('all',earned,keys,me.id)||'다음 진화를 기다리고 있어요.'}</section>`:''}</div>`;
}
function escChampion(c){return `<img src="${championImage(c.id)}" width="25" height="25" alt=""> ${escape(c.name)}`;}
function teamPage(){
  const ready=selected.size===10&&!calculating;
  const start=btn(calculating?'계산 중…':results.length?'다시 편성':'팀 만들기','generate','primary compact',ready?'':'disabled');
  return `${headline('팀 편성',btn('+ 멤버 추가','add-player','ghost compact',isAdmin()?'':'disabled'))}
  <div class="segments"><button data-action="stop-draft" aria-pressed="${!picks}">자동 편성</button>
  <button data-action="start-draft" aria-pressed="${!!free}" ${!ready||free?'disabled':''}>팀장 드래프트</button>
  <button data-action="start-sequential" aria-pressed="${!!picks&&!free}" ${!ready||picks&&!free?'disabled':''}>순서 지명</button></div>
  ${free?draftView(weighted(activePlayers()),baseOptions(),free,draftUndo.length,calculating,teamError?`<p class="error-box">${escape(teamError)}</p>`:results.length?resultSection():''):picks?drafting(activePlayers(),picks):`<div class="control-bar">${placementControls()}
  <button aria-label="편성 설정 및 내전 보정" class="tune" data-action="tune" aria-expanded="${optionsOpen}"><span>편성 설정 · 내전 보정</span><span class="tune-short">설정 · 보정</span> ${league.periods.at(-1).off?'없음':weight==='auto'?'자동':weight+'%'} ${icon('down','small')}</button></div>
  <section class="panel tune-panel" ${optionsOpen?'':'hidden'}><div>
  <div class="league"><label>내전 실력 보정 · ${escape(league.periods.at(-1).name)}
  <select id="rating-weight" ${league.periods.at(-1).off?'disabled':''}><option value="auto" ${weight==='auto'&&!league.periods.at(-1).off?'selected':''}>자동 · 라인별 경기 수</option>${Array.from({length:11},(_,i)=>i*10).map(n=>`<option value="${n}" ${n===(league.periods.at(-1).off?0:weight)?'selected':''}>${n===0?'등록 티어만':n===100?'내전 티어만':'등록 '+(100-n)+'% + 내전 '+n+'%'}</option>`).join('')}</select></label>
  <p>${league.periods.at(-1).off?'비시즌에는 등록 티어만 적용해요.':weight==='auto'?'이월 신뢰도와 이번 시즌 라인별 전적을 합쳐 내전 티어를 최대 90% 반영해요.':'직접 지정한 비율로 편성해요. 전적과 이월 점수가 모두 없으면 등록 티어만 사용해요.'}</p>
  <details class="rating-guide"><summary>경기 수별 보정 기준</summary>
  <p>이전 시즌의 라인별 신뢰도 경기 수는 ${confidenceCarry}%만 이월하고 소수점은 버려요. 시즌 점수 이월률은 별도로 적용해요.</p>
  <table><thead><tr><th>라인 전적</th><th>내전 반영</th><th>기본 증감</th></tr></thead>
  <tbody>${[[0,'0전'],[1,'1~5전'],[6,'6~10전'],[11,'11~20전'],[21,'21전 이상']].map(([n,label])=>`<tr><td>${label}</td><td>${ratingBand(n).weight}%</td><td>${n?'±'+ratingBand(n).base+'점':'—'}</td></tr>`).join('')}</tbody></table>
  <p>상대 팀 전력은 최대 ±10점, 맞라인 티어 차이는 최대 ±7점 반영해요. 같은 라인의 직전 5~10경기 승률이 예상보다 20%p 이상 높으면 승리 시, 낮으면 패배 시 4~${maxTrend}점 더 변동해요.</p>
  <p>최종 증감 폭은 ${minChange}~${maxChange}점이에요. 비시즌에는 변동이 없어요. 개인 활약도는 제외하며 수동 반영 비율은 편성에만 적용돼요.</p></details>
</div></div><div>${queueControls(mode)}
  <hr class="divider"/><details class="fold"><summary>같은 팀·다른 팀 조건 ${icon('plus','small')}</summary>${pairControls('different','서로 다른 팀',different)}${pairControls('same','같은 팀',same)}</details></div></section>
  <div class="lp-builder">${lobbyView({...lobbyContext(),start})}
  <div class="formation">
  ${teamError?`<div class="error-box result-section" id="results">${escape(teamError)}</div>`:''}${calculating?`<div class="busy-overlay result-section loading" id="results">${icon('spark')} 가능한 라인 조합을 비교하고 있어요.</div>`:''}${results.length?resultSection():''}</div></div>`}`;}

function pairControls(type,label,rows){
  const count=rows.filter(pair=>pair.every(Boolean)).length;
  return `<section class="constraint-block" aria-label="${label} 조건"><div class="pair-heading"><h3>${label}</h3><span>${count} / ${MAX_TEAM_PAIRS}쌍</span></div><p class="pair-help">필요한 조건만 추가해요. 빈 조건은 적용하지 않아요.</p>${rows.map((pair,row)=>`<div class="pair-row"><span class="pair-number">${row+1}</span>${[0,1].map(slot=>`<select class="constraint-select" data-pair="${type}" data-row="${row}" data-index="${slot}" aria-label="${label} 조건 ${row+1} 멤버 ${slot+1}"><option value="">멤버 선택</option>${activePlayers().map(p=>`<option value="${p.id}" ${pair[slot]===p.id?'selected':''}>${escape(p.name)}</option>`).join('')}</select>`).join('')}<button class="icon-btn" data-action="remove-pair" data-type="${type}" data-index="${row}" aria-label="${label} 조건 ${row+1} 삭제" title="조건 삭제">${icon('close','small')}</button></div>`).join('')}${btn(icon('plus','small')+' 조건 추가','add-pair','ghost compact',`data-type="${type}" ${rows.length>=MAX_TEAM_PAIRS?'disabled':''} aria-label="${label} 조건 추가"`)}</section>`;
}
function shorthand(label){
  const i=TIERS.findIndex(rank=>label.startsWith(rank+' ' )||rank===label);
  if(i<0)return '—';
  return `<span class="tier ${tierKey(TIERS[i])}" title="${escape(label)}">${['I','B','S','G','P','E','D','M','GM','C'][i]}${i<7?escape(label.split(' ')[1]):''}</span>`;
}
function laneRating(p,s,period=league.periods.at(-1)){
  const rating=currentRating(period,p.id,s);
  return period.off||(!rating.games&&!rating.carry&&!period.adjustments.has(p.id+'/'+s.lane))?tierLabel(s):rating.tier;
}
function rosterTable(players){
  return `<table class="sheet directory"><thead><tr><th>닉네임</th>${LANES.map(l=>`<th>${l.id==='support'?'서폿':l.name}</th>`).join('')}</tr></thead>
  <tbody>${players.map(p=>`<tr class="${(directoryId===p.id)?'chosen':''}">
   <td><button data-action="inspect" data-id="${escape(p.id)}" data-mini="${escape(p.id)}">${escape(p.name)}</button></td>
  ${LANES.map(l=>{
    const s=p.stats.find(x=>x.lane===l.id);
    if(s?.disabled)return `<td title="${escape(tierLabel(s))} · 편성 제외"><span class="lane-off">꺼짐</span></td>`;
    return s?`<td title="등록 ${escape(tierLabel(s))} · 내전 ${escape(laneRating(p,s))}">${laneMarker(p,s)}${shorthand(showRegistered?tierLabel(s):laneRating(p,s))}</td>`:'<td class="dim">–</td>';
  }).join('')}</tr>`).join('')}</tbody></table>${players.length?'':'<p class="empty-mini">표시할 멤버가 없어요.</p>'}`;
}

function resultSection(){const r=results[resultIndex];return `<section class="result-section ${formationView}" id="results"><div class="result-heading"><div class="result-tabs">${results.map((_,i)=>`<button class="result-tab ${i===resultIndex?'active':''}" data-action="result" data-index="${i}" aria-pressed="${i===resultIndex}">조합 ${i+1}${r.rematch?' · 재편성':i===0?' · 추천':''}</button>`).join('')}</div>${segments('formation-view',[['brief','간략 보기'],['full','상세 보기']],formationView)}</div><div class="panel">
  ${r.rematch?'<p class="rematch-note">기존 팀원과 라인을 불러왔어요. 점수는 현재 티어 기준이며 챔피언 0/10명 · 승패 미입력이에요. 경기 확정 시 새 기록으로 저장돼요.</p>':''}<div class="arrangement-toolbar"><span class="note">${selectedSwap?escape([...r.blue,...r.red].find(e=>e.player.id===selectedSwap)?.player.name)+' 선택 중':formationView==='brief'?'내전 티어 · 두 명을 눌러 교환 · 이름 길게 눌러 전적':'등록 → 내전 · 두 명을 눌러 교환 · 이름 길게 눌러 전적'}</span>${selectedSwap?btn('선택 취소','cancel-swap','ghost compact'):''}${btn('되돌리기','undo-arrangement','ghost compact',undoStacks[resultIndex]?.length?'':'disabled')}${btn(optimizeOnly?'라인 최적화 중…':'라인 최적화','optimize-lanes','ghost compact',optimizeOnly?'disabled':'')}</div>${arrangementIssue?`<div class="arrangement-error" role="alert">${escape(arrangementIssue)}${arrangementMissingId&&canEdit(state.players.find(p=>p.id===arrangementMissingId))?btn('멤버 라인·티어 수정','edit-player','compact ghost',`data-id="${arrangementMissingId}"`):''}</div>`:''}
  ${assignmentSummary(r.metrics,mode)}${forecast(r,league.periods.at(-1),weight!==0)}
  <div class="matchup"><div class="scoreline"><b>블루팀 ${r.metrics.blueTotal.toLocaleString()}</b><small>${r.metrics.totalGap}점 차이</small><b>레드팀 ${r.metrics.redTotal.toLocaleString()}</b></div>
  ${LANES.map((l,i)=>`<div class="versus">${slot(r.blue[i],i,'blue')}<button class="swap-mid" data-action="swap-lane" data-index="${i}" title="${l.name} 양 팀 교환" aria-label="${l.name} 양 팀 교환">${i===3?'ADC':l.short}${laneDifference(r,i)}${icon('swap','small')}</button>${slot(r.red[i],i,'red')}</div>`).join('')}</div>
  <details class="compare"><summary>상세 비교 · 전력 그래프</summary><div class="result-summary"><div><div class="metric-label">팀 전력 차이</div><div class="metric-value accent">${r.metrics.totalGap.toLocaleString()}<small>점</small></div></div><div><div class="metric-label">라인 평균 격차</div><div class="metric-value">${Math.round(r.metrics.laneGap).toLocaleString()}<small>점</small></div></div><div><div class="metric-label">주·부라인 배정</div><div class="metric-value">${r.metrics.primary+r.metrics.secondary}<small>/ 10명</small></div></div><div><div class="metric-label">평가 기준</div><div class="small">${laneModes[mode][0]}</div></div></div>${plot(r)}</details><div class="result-actions">${btn(`${icon('swap','small')} 팀 색상 바꾸기`,'swap-teams','ghost')}${btn(`${icon('copy','small')} 결과 복사`,'copy-result','ghost')}${btn(`${icon('check','small')} 경기 확정`,'confirm-match','primary',!isAdmin()?'disabled title="운영자가 경기를 확정할 수 있어요"':'')}</div></div></section>`;}
function laneDifference(r,i){
  const d=points(r.blue[i].stat)-points(r.red[i].stat);
  const text=d>0?'◀ '+d:d<0?(-d)+' ▶':'동점';
  return `<strong class="${d>0?'sky':d<0?'rose':''}" title="${d? (d>0?'블루':'레드')+'팀 '+Math.abs(d)+'점 우세':'동점'}">${text}</strong>`;
}
function slot(p,i,color){
  const s=p.stat,id=p.player.id,current=laneRating(p.player,s),lock=teamLocks[id]||locks[id]||free?.sides[id]||free?.lanes[id];
  const season=league.periods.at(-1),record=season.rows.get(id+'/'+s.lane);
  const rate=record?Math.round(100*record.wins/record.games)+'%':'기록 없음';
  const full=formationView==='full';
  return `<button class="battle-slot ${color}" data-action="select-swap" data-id="${escape(id)}" aria-pressed="${selectedSwap===id}" aria-label="${escape(p.player.name)} ${color==='blue'?'블루':'레드'} ${LANES[i].name} 교환 선택">
    <span class="fighter" data-mini="${escape(id)}">${badge(equipped.get(p.player.id))}<b>${free?.captains[color]===id?'★ ':''}${escape(p.player.name)}</b>${lock?'<small aria-label="고정">🔒</small>':''}</span>
    ${full?compactMost3(p.player):''}
    <span class="slot-tier" title="내전 ${escape(current)}">${full?`<small title="${s.estimated?'예상':'등록'} ${escape(tierLabel(s))}">${shorthand(tierLabel(s))} → </small>`:''}${shorthand(current)}
      ${full?`<small class="slot-rate" title="시즌 ${laneName(s.lane)} 승률 · ${record?.games||0}전">${record?'승률 '+rate:rate}</small>`:''}</span>
    <span class="power"><em class="assign-kind ${s.assignment}">${s.estimated?'자동·예상':laneLabels[s.assignment]||''}</em>${points(s).toLocaleString()}${full?`<small>내전 ${appliedWeight(season,id,s.lane,weight)}%</small>`:''}</span>
  </button>`;
}
function laneTable(p,period=league.periods.at(-1),home=false){
  return `<table class="sheet lanes"><thead><tr><th>라인</th><th>${home?'승률':'등록 티어'}</th><th>내전 티어</th><th>경기 수</th></tr></thead><tbody>
    ${LANES.map(l=>{
      const s=p.stats.find(x=>x.lane===l.id),r=period.rows.get(p.id+'/'+l.id);
      const label=period.off?'비시즌':r?tierName(r.score):s?laneRating(p,s,period):'';
      return `<tr><td>${l.name}${s?.disabled?'<small class="lane-off"> 꺼짐</small>':s?laneMarker(p,s):''}</td><td>${home?(r?Math.round(100*r.wins/r.games)+'%':'—'):(s?tier(s):'—')}</td>
        <td class="sky">${escape(label||'—')}${!r&&s&&!period.off?'<small> '+(period.adjustments.has(p.id+'/'+l.id)?'보정':period.seeds.has(p.id+'/'+l.id)?'이월':'초기')+'</small>':''}</td>
        <td>${r?.games||0}전</td></tr>`;
    }).join('')}</tbody></table>`;
}
function matchingPlayers(){
  return state.players.filter(p=>!!p.archived===archivedView&&p.name.toLowerCase().includes(search.toLowerCase())&&(laneFilter==='all'||p.stats.some(s=>s.lane===laneFilter)));
}
function directoryBody(){
  const list=matchingPlayers(),p=list.find(p=>p.id===directoryId)||list[0];
  directoryId=p?.id||'';
  return `<section class="panel directory-scroll">${rosterTable(list)}</section>
  ${p?`<section class="panel detail" id="member-detail"><div class="identity">${portrait(p)}<b>${escape(p.name)}</b>${badge(equipped.get(p.id))}<small>${p.ownerUid?'계정 연결됨':'운영자 등록'}</small>
  ${archivedView?(isAdmin()?btn('명단으로 복원','restore-player','compact',`data-id="${escape(p.id)}"`):''):btn(canEdit(p)?'정보 수정':'정보 보기','edit-player','compact',`data-id="${escape(p.id)}"`)}</div>
  ${showcase(pinsFor(p.id),league.periods,p.id)}${laneTable(p)}${most3Markup(p)}
  ${!archivedView?`<div class="cap">${btn(selected.has(p.id)?'참가 취소':'참가 선택','toggle-player','compact ghost',`data-id="${escape(p.id)}"`)}${btn('시즌 전적 보기','member-stats','compact',`data-id="${escape(p.id)}"`)}</div>`:''}</section>`:''}`;
}
function membersPage(){return `${headline('멤버 관리 <em>'+playerList().length+'명</em>',btn('+ 멤버 추가','add-player','primary compact',isAdmin()?'':'disabled'))}
  ${segments('directory-tab',[['active','활성 멤버'],['archive','보관함']],archivedView?'archive':'active')}<div class="page-toolbar"><label class="search-box">${icon('search')}<input id="member-search" placeholder="멤버 이름 검색" type="search" value="${escape(search)}" aria-label="멤버 이름 검색"/></label><select id="lane-filter" aria-label="등록 라인 필터"><option value="all">모든 라인</option>${LANES.map(l=>`<option value="${l.id}" ${laneFilter===l.id?'selected':''}>${l.name}</option>`).join('')}</select>${btn(showRegistered?'등록 티어 ⇄':'내전 티어 ⇄','toggle-tier','compact ghost')}</div>
  <div id="member-cards" class="split">${directoryBody()}</div>`;}

let profileTab='overview',profileLane='',profilePeriod='',simpleHistory=false;
function profileContent(p){
  const period=league.periods[profilePeriod]||league.periods.at(-1);
  const row=standings(period).find(r=>r.id===p.id);
  const games=period.records.filter(m=>m.result&&matchEntries(m).some(e=>e.player.id===p.id)).reverse();
  const stats=row?`${row.games}전 · ${row.wins}승 ${row.games-row.wins}패 · 승률 ${Math.round(row.wins*100/row.games)}%`:'시즌 기록 없음';
  const recent=games.slice(0,10).map(m=>{
    const won=m[m.result].some(e=>e.player.id===p.id);
    return `<button class="${won?'sky':'rose'}" data-action="open-record" data-id="${escape(m.id)}" data-tip="${dayKey(m.createdAt)} · 경기 보기">${won?'승':'패'}</button>`;
  }).join('');
  const tabs=segments('profile-tab',[['overview','종합 정보'],['skill','실력 분석'],['champ','챔피언'],['titles','칭호']],profileTab);
  const select=`<select aria-label="프로필 시즌" id="profile-period">${league.periods.map((s,i)=>`<option value="${i}" ${s===period?'selected':''}>${escape(s.name)}</option>`).join('')}</select>`;
  if(profileTab==='titles')return tabs+myTitles();
  const style=row?analyze(period,p.id,'',p).style:'표본 부족';
  return `<div class="profile-stats">${select}<b>${stats}</b><span data-tip="${escape(styleNote(style))}" tabindex="0">${style} ⓘ</span></div>
    ${showcase(pinsFor(p.id),league.periods,p.id,true)}
    ${tabs}
    ${profileTab==='overview'?`<div class="split"><section class="panel"><h2 class="cap">라인별 티어</h2>${laneTable(p,period)}</section>
    <section class="panel"><h2 class="cap">최근 경기 <small>최신순</small></h2><div class="recent-buttons">${recent||'기록 없음'}</div>${most3Markup(p)}</section></div>`:
    `<section class="panel panel-pad league self-card">${profileTab==='champ'?most3Markup(p):''}${playerCard(period,p,profileLane,p,false,profileTab,true)}</section>`}`;
}
function seasonOverview(){
  const period=league.periods[view.season]||league.periods.at(-1);
  const list=standings(period,view.lane);
  const rows=list.map(p=>`<button class="season-person" data-action="personal-record" data-id="${escape(p.id)}"><strong>${escape(p.name)}</strong><span>${laneName(p.lanes[0].lane)}</span><span>${p.wins}승 ${p.games-p.wins}패</span><b class="sky">${Math.round(100*p.wins/p.games)}% ›</b></button>`).join('');
  return `<section class="panel panel-pad league"><div class="league-row">
    <select id="league-period" aria-label="시즌 선택">${league.periods.map((s,i)=>`<option value="${i}" ${period===s?'selected':''}>${escape(s.name)}</option>`).join('')}</select>
    <select id="league-lane" aria-label="라인 선택"><option value="">전체 라인</option>${LANES.map(l=>`<option value="${l.id}" ${view.lane===l.id?'selected':''}>${l.name}</option>`).join('')}</select>
    <input type="search" id="season-search" placeholder="멤버 검색" aria-label="시즌 멤버 검색"></div>
    <h2>${escape(period.name)} · ${period.records.filter(m=>m.result).length}경기 · ${list.length}명</h2>
    <div class="season-person note"><span>멤버</span><span>주라인</span><span>전적</span><span>승률</span></div>${rows||'기록 없음'}</section>`;
}
function myPage(){const p=ownProfile();return `${headline('내 프로필')}${!groupId?`<div class="notice">현재는 체험 모드예요. 로그인하고 모임에 참여하면 본인 프로필을 연결할 수 있어요.</div><label class="field">체험할 프로필<select id="demo-profile">${playerList().map(x=>`<option value="${x.id}" ${p?.id===x.id?'selected':''}>${escape(x.name)}</option>`).join('')}</select></label>`:''}${p?`<div class="profile-hero">${avatar(p,4)}<div><h2>${escape(p.name)} ${badge(equipped.get(p.id))}</h2><p>${groupId?'내 계정과 연결된 프로필':'예시 프로필'} · ${date(p.updatedAt)} 수정</p></div>${btn(`${icon('edit','small')} 내 스탯 수정`,'edit-player','primary',`data-id="${p.id}"`)}</div>${profileContent(p)}`:`<section class="panel panel-pad"><div class="empty-state">${icon('user')}<h3>아직 연결된 프로필이 없어요.</h3><p>기존 명단에서 본인을 찾아 연결을 요청하거나 새 프로필을 등록해주세요.</p>${btn('내 프로필 직접 등록','add-self','primary')}</div><h3>기존 명단에서 찾기</h3>${playerList().filter(x=>!x.ownerUid).map(x=>`<div class="claim-row"><span>${escape(x.name)}</span>${claims.some(c=>c.uid===user?.uid&&c.status==='pending')?'<span class="muted small">운영자 확인 대기 중</span>':btn('본인 연결 요청','claim','compact',`data-id="${x.id}"`)}</div>`).join('')||'<p class="note">연결 가능한 프로필이 없어요.</p>'}</section>`}`;}
function recordedChampion(m,entry){const id=m.championPicks?.[entry.player.id],champion=championById.get(id);const content=champion?`<img src="${championImage(id)}" alt="" loading="lazy"/><span>${escape(champion.name)}</span>`:'<span>챔피언 미기록</span>';return isAdmin()&&!isDeletedMatch(m)?`<button class="played-champion ${champion?'':'unrecorded'}" data-action="match-champions" data-id="${escape(m.id)}" data-player="${escape(entry.player.id)}" aria-label="${escape(entry.player.name)} 플레이 챔피언 ${champion?escape(champion.name):'선택'}">${content}</button>`:`<span class="played-champion ${champion?'':'unrecorded'}">${content}</span>`;}
function historyPage(){
  const games=historyView==='deleted'?[]:gamesFor(state.matches);
  const milestones=recordBook(games).breaks;
  const reports=new Map(games.map(g=>[g.m.id,g.rows]));
  const all=[...state.matches].sort((a,b)=>b.createdAt-a.createdAt),matches=all.filter(m=>!isDeletedMatch(m)&&matchesQuery(m,recordQuery)&&(!day||dayKey(m.createdAt)===day)&&(historyPeriod===''||filteredRecords().includes(m))),deleted=all.filter(isDeletedMatch),numbers=new Map(all.map((m,i)=>[m.id,all.length-i]));return `${headline('경기 기록')}<div class="history-view-tabs" role="tablist" aria-label="경기 기록 보기">${[['matches','경기 목록'],['deleted',`삭제한 기록 ${deleted.length}`]].map(([value,label])=>`<button id="history-tab-${value}" role="tab" aria-selected="${historyView===value}" aria-controls="history-${value}" data-action="history-view" data-value="${value}" class="${historyView===value?'active':''}">${label}</button>`).join('')}</div><section id="history-${historyView}" role="tabpanel" aria-labelledby="history-tab-${historyView}">${historyView==='matches'?`<div class="league league-row"><form id="match-search"><input type="search" name="query" placeholder="멤버 · 챔피언 · 메모" aria-label="경기 검색" value="${escape(recordQuery)}"><button class="btn compact ghost" type="submit">검색</button>${recordQuery?btn('해제','clear-query','compact ghost'):''}</form><select id="record-period" aria-label="기록 시즌"><option value="">전체 시즌</option>${league.periods.map((s,i)=>`<option value="${i}" ${String(i)===historyPeriod?'selected':''}>${escape(s.name)}</option>`).join('')}</select>${historyView==='matches'?`<input type="date" id="record-day" aria-label="경기 날짜" value="${escape(day)}">${btn('전체 날짜','clear-day','compact ghost')}${btn(simpleHistory?'챔피언 표시':'이름만 보기','simple-history','compact ghost')}`:''}</div>`:''}
  ${historyView==='deleted'?deletedHistoryPage(deleted,numbers):`<div class="count-strip"><div>전체 경기 <strong>${matches.length}</strong></div><div>결과 입력 <strong>${matches.filter(m=>['blue','red'].includes(m.result)).length}</strong></div></div>${matches.length?dateList(matches,m=>historyCard(m,numbers.get(m.id),milestones.get(m.id),reports.get(m.id)),closedDays,openedDates,historyToday,dayButton):recordQuery||day||historyPeriod!==''?'<p>조건에 맞는 경기가 없어요.</p>':`<section class="panel empty-state">${icon('history')}<h3>${deleted.length?'표시할 경기 기록이 없어요.':'첫 번째 내전을 기다리고 있어요.'}</h3><p>${deleted.length?'삭제한 기록 탭에서 경기 기록을 복원할 수 있어요.':'팀을 편성한 뒤 ‘경기 확정’을 누르면 이곳에 저장돼요.'}</p>${deleted.length?btn('삭제한 기록 보기','history-view','ghost','data-value="deleted"'):'<a href="#team" class="btn primary">팀 편성하기</a>'}</section>`}`}</section>`;}
const recordTabs=new Map();
function compactTeam(m,color){
  const won=m.result===color;
  return `<span class="history-compact-team ${color}"><span class="history-team-outcome">${color==='blue'?'블루':'레드'}<span class="history-outcome ${won?'win':m.result?'loss':'pending'}">${m.result?(won?'승리':'패배'):'대기'}</span></span>
  <span class="history-compact-names">${m[color].map(({player})=>{
    const c=championById.get(m.championPicks?.[player.id]);
    return `<span>${c&&!simpleHistory?`<img loading="lazy" alt="${escape(c.name)}" src="${championImage(c.id)}">`:''}<span data-tip="${escape(player.name)}">${escape(player.name)}</span></span>`;
  }).join('')}</span></span>`;
}
function historyCard(m,number,milestones=[],rows=ranked(m)){
  const deleted=isDeletedMatch(m),expanded=expandedMatches.has(m.id),id=escape(m.id);
  const time=rows[0]?.time;
  const tabs=[['result','종합 결과'],...(rows.length?[['lane','맞라인 비교'],['data','상세 통계']]:[]),...(league.details.has(m.id)?[['points','티어 변동']]:[])];
  const current=tabs.find(([k])=>k===recordTabs.get(m.id))?.[0]||'result';
  function side(color,i){
    const p=m[color][i],r=rows[i+(color==='red'?5:0)];
    return `<div class="duel-side ${color}">${recordedChampion(m,p)}
      <span><b>${m.metrics.captains?.[color]===p.player.id?'★ ':''}${escape(p.player.name)}</b>
      <small>${p.stat.estimated?'자동·예상 ':p.stat.assignment==='fill'?'자동 ':''}${tier(p.stat)} ${pointChange(m,p.player.id)}</small></span>
      ${r?`<span>${r.k}/${r.d}/${r.assists}<small><button class="score-btn" data-action="score-detail" data-id="${id}" data-index="${r.i}" aria-label="${escape(r.name)} 활약도 상세">${scoreLabel(r)}</button></small></span>`:''}</div>`;
  }
  const act=(label,a,css='ghost',extra='')=>btn(label,a,'compact '+css,`data-id="${id}" ${extra}`);
  const more=(label,body)=>`<details class="match-menu"><summary>${label} ▾</summary><div>${body}</div></details>`;
  const admin=isAdmin();
  const controls=()=>deleted?(admin?act('경기 기록 복원','restore-match','primary')+act('영구 삭제','purge-match','ghost danger'):'운영자가 복원할 수 있어요.'):
    (admin?((m.result||m.analysis)?act('경기 기록 수정','edit-match-stats','primary'):'')+act('자동 분석','scan-match',m.result?'ghost':'primary')+
    more(m.result?'결과 수정':'승패 입력',act('블루 승리','set-winner','ghost sky','data-winner="blue"')+act('레드 승리','set-winner','ghost rose','data-winner="red"')+(m.result?act('결과 취소','set-winner','ghost','data-winner=""'):''))+
    act('다시 편성','reuse-match'):'')+act('공유 이미지','share-card')+
    more('더보기',act('텍스트 복사','copy-match')+(admin?act('경기 메모','memo')+act('챔피언 기록','match-champions')+act('경기 기록 삭제','delete-match','ghost danger'):''));
  const body=()=>current==='data'?summary(m,true,true):current==='lane'?compare(rows).replace('<details','<details open'):
    current==='points'?scoreDetails(m,league).replace('<details','<details open'):
    `<div class="duels">${LANES.map((l,i)=>`<div class="duel">${side('blue',i)}<b>${l.short}</b>${side('red',i)}</div>`).join('')}</div>
    <small class="note">챔피언 ${matchEntries(m).filter(p=>championById.has(m.championPicks?.[p.player.id])).length}/10명 · 전력 차이 ${m.metrics.totalGap.toLocaleString()}점</small>
    ${m.memo?`<p class="record-note">${escape(m.memo)}</p>`:''}`;
  return `<article class="panel history-card ${deleted?'deleted-match':!m.result?'waiting':''}" data-match-id="${id}">
    <button type="button" class="history-toggle" data-action="toggle-match" data-id="${id}" aria-expanded="${expanded}" aria-controls="match-details-${id}">
    <span class="history-head"><span><strong>내전 ${number}</strong>${milestones.length?'<small class="rb-new">NEW RECORD</small>':''} · ${date(m.createdAt)} ${time?' · '+escape(time):''}</span>
    <span class="history-disclosure">${deleted?'삭제됨 · ':!m.result?'결과 대기 · ':''}${expanded?'접기':'상세 보기'} ${icon('down','small')}</span></span>
    ${expanded?'':`<span class="history-compact-teams">${compactTeam(m,'blue')}${compactTeam(m,'red')}</span>`}</button>
    <div class="history-details" id="match-details-${id}" ${expanded?'':'hidden'}>${expanded?`${milestones.length?`<p class="rb-break">역대 기록 경신 · ${milestones.map(k=>categories[k][0]).join(' · ')}</p>`:''}<div class="team-outcomes"><b class="sky">블루 ${m.result?m.result==='blue'?'승리':'패배':''}</b><b class="rose">레드 ${m.result?m.result==='red'?'승리':'패배':''}</b></div>
    ${tabs.length>1?segments('match-tab',tabs,current):''}${body()}<div class="history-actions">${controls()}</div>`:''}</div></article>`;
}
function dayButton(ms,key){
  return ms.some(m=>m.result)?btn('날짜별 결산','daily-recap','compact ghost',`data-id="${key}"`):'';
}
function deletedHistoryPage(matches,numbers){return `<div class="deleted-history-note"><h2>삭제한 경기 <span class="number-badge">${matches.length}</span></h2><p class="note">삭제한 경기는 승률과 모스트 3에 포함되지 않아요. 복원하면 원래 참가자·챔피언·결과가 그대로 돌아오고, 결과가 입력된 경기는 통계에 다시 반영돼요. 영구 삭제한 기록은 복원할 수 없어요.</p></div>${matches.length?dateList(matches,m=>historyCard(m,numbers.get(m.id)),closedDays):day||historyPeriod!==''?'<p>선택한 기간에 경기가 없어요.</p>':`<section class="panel empty-state">${icon('history')}<h3>삭제한 경기 기록이 없어요.</h3><p>경기 기록에서 삭제한 경기는 이곳에서 확인하고 복원할 수 있어요.</p></section>`}`;}
function showDeleteMatch(id){if(!isAdmin())throw new Error('운영자만 경기 기록을 삭제할 수 있어요.');const m=requireActiveMatch(state.matches.find(m=>m.id===id));pendingMatchDeletion={id,kind:'soft',groupId,uid:user?.uid};showModal('경기 기록을 삭제할까요?',`<p class="modal-description"><strong>${date(m.createdAt)} 경기</strong><br/>${m.result?`${m.result==='blue'?'블루':'레드'} 팀 승리`:'결과 대기'} · 챔피언 ${Object.keys(m.championPicks||{}).length}/10명 기록</p><div class="delete-match-preview">${['blue','red'].map(team=>`<p><strong>${team==='blue'?'블루':'레드'} 팀</strong><br/>${m[team].map(p=>escape(p.player.name)).join(' · ')}</p>`).join('')}</div><p class="delete-match-description">삭제하면 경기 목록과 모든 승률·모스트 3 집계에서 제외돼요. 경기 정보는 보존되며 <strong>‘삭제한 기록’</strong> 탭에서 복원할 수 있어요.</p><div class="inline-error" id="match-error" role="alert"></div>`,`${btn('취소','close-modal','ghost')}${btn('경기 기록 삭제','confirm-delete-match','danger',`data-id="${escape(id)}"`)}`);}
async function setMatchDeleted(id,deleted){if(!isAdmin())throw new Error('운영자만 경기 기록을 삭제하거나 복원할 수 있어요.');const pending=pendingMatchDeletion,context={groupId,uid:user?.uid};if(deleted&&(!pending||pending.id!==id||pending.kind!=='soft'||pending.groupId!==groupId||pending.uid!==user?.uid))throw new Error('모임이나 계정이 바뀌었어요. 삭제 확인창을 다시 열어주세요.');const m=state.matches.find(m=>m.id===id);if(!m)throw new Error('경기 기록을 찾지 못했어요.');if(groupId)await cloud.setMatchDeleted(id,deleted);else{if(isDeletedMatch(m)!==deleted){m.deleted=deleted;invalidate();addActivity(deleted?'경기 기록 삭제':'경기 기록 복원');persist();}}if(groupId!==context.groupId||user?.uid!==context.uid)return;if(pendingMatchDeletion===pending)pendingMatchDeletion=null;if(matchEditor?.id===id)clearMatchEditor();if(deleted)modal.close();render();toast(deleted?'경기 기록을 삭제했어요. 승률과 모스트 3에서 제외돼요.':'경기 기록을 복원했어요. 결과가 입력된 경기는 통계에도 다시 반영돼요.');}

function reuseMatch(id){
  if(!isAdmin())throw new Error('운영자만 기존 팀을 새 경기로 준비할 수 있어요.');
  const draft=createRematchDraft(state.matches.find(m=>m.id===id),weighted(state.players),mode,currentSynergy(),laneEstimates(state.players,league.periods.at(-1),weight));
  resetLobby();invalidate();selected=new Set([...draft.blue,...draft.red].map(e=>e.player.id));locks={};teamLocks={};same=[['','']];different=[['','']];
  results=[draft];resultIndex=0;persist();route='team';location.hash='team';render();
  document.querySelector('#results')?.scrollIntoView({behavior:'smooth',block:'nearest'});
  toast('같은 팀을 불러왔어요. 챔피언·승패는 비어 있고 경기 확정 시 새 기록이 생겨요.');
}
function showPermanentDelete(id){
  if(!isAdmin())throw new Error('운영자만 기록을 영구 삭제할 수 있어요.');
  const m=requireDeletedMatch(state.matches.find(m=>m.id===id));
  pendingMatchDeletion={id,kind:'permanent',groupId,uid:user?.uid};
  showModal('이 경기 기록을 영구 삭제할까요?',`<p class="modal-description"><strong>${date(m.createdAt)} 경기</strong> · ${m.result?(m.result==='blue'?'블루':'레드')+' 팀 승리':'결과 대기'}</p><div class="delete-match-preview">${['blue','red'].map(color=>`<p><strong>${color==='blue'?'블루':'레드'} 팀</strong><br/>${m[color].map(e=>escape(e.player.name)).join(' · ')}</p>`).join('')}</div><p class="permanent-delete-warning"><strong>영구 삭제하면 이 경기의 참가자·챔피언·승패 기록을 복원할 수 없어요.</strong><br/>다른 경기 기록은 유지되고, 이 경기는 이미 통계에서 제외되어 있어요.</p><div class="inline-error" id="match-error" role="alert"></div>`,btn('취소','close-modal','ghost')+btn('이 경기 영구 삭제','confirm-purge-match','danger',`data-id="${escape(id)}"`));
}
async function permanentlyDeleteMatch(id){
  if(!isAdmin())throw new Error('운영자만 기록을 영구 삭제할 수 있어요.');
  const pending=pendingMatchDeletion,context={groupId,uid:user?.uid};
  if(!pending||pending.kind!=='permanent'||pending.id!==id||pending.groupId!==groupId||pending.uid!==user?.uid)throw new Error('모임이나 계정이 바뀌었어요. 영구 삭제 확인창을 다시 열어주세요.');
  requireDeletedMatch(state.matches.find(m=>m.id===id));
  if(groupId)await cloud.permanentlyDeleteMatch(id);
  else{state.matches=state.matches.filter(m=>m.id!==id);addActivity('삭제한 경기 기록 영구 삭제');persist();}
  if(context.groupId!==groupId||context.uid!==user?.uid)return;
  if(pendingMatchDeletion===pending)pendingMatchDeletion=null;
  if(matchEditor?.id===id)clearMatchEditor();
  modal.close();render();toast('경기 기록을 영구 삭제했어요. 이 기록은 복원할 수 없어요.');
}

function statisticsPage(){const stats=buildMatchStats(filteredRecords(),state.players);return `<div class="count-strip stats-overview"><div>결과 입력 <strong>${stats.completedMatches}<small>경기</small></strong></div><div>참가 멤버 <strong>${stats.players.length}<small>명</small></strong></div><div>챔피언 기록 <strong>${stats.championGames}<small>/${stats.participantGames}회</small></strong></div></div><details class="note stats-scope"><summary>통계 집계 기준</summary>${groupId?'현재 모임의':'체험 데이터의'} 결과가 입력된 경기만 집계해요. 챔피언 미기록 경기는 사람별 승률에만 포함돼요. 삭제한 경기는 집계에서 제외돼요. 시그니쳐는 플레이 기록에 자동 포함되지 않아요.</details><section class="panel statistics-panel"><div class="statistics-heading"><h2>우리 모임의 내전 전적</h2><div class="filter-tabs stats-tabs" role="group" aria-label="승률 통계 종류">${[['players','사람별'],['champions','챔피언별'],['playerChampions','사람별 챔피언']].map(([value,label])=>`<button class="filter-tab ${statView===value?'active':''}" data-action="stats-view" data-value="${value}" aria-pressed="${statView===value}">${label}</button>`).join('')}</div></div><div class="statistics-controls"><label class="search-box">${icon('search')}<input id="stats-search" type="search" aria-label="승률 통계 검색" placeholder="멤버·챔피언 검색" value="${escape(statSearch)}"/></label>${statView==='playerChampions'?`<label class="stats-filter">멤버<select id="stats-person" aria-label="승률 통계 멤버"><option value="all">모든 멤버</option>${stats.players.sort((a,b)=>a.name.localeCompare(b.name,'ko')).map(p=>`<option value="${escape(p.playerId)}" ${statPerson===p.playerId?'selected':''}>${escape(p.name)}${p.archived?' (보관)':''}</option>`).join('')}</select></label>`:''}<label class="stats-filter">최소 전적<select id="stats-min-games" aria-label="최소 전적">${[1,3,5,10].map(n=>`<option value="${n}" ${statMinGames===n?'selected':''}>${n}전 이상</option>`).join('')}</select></label><label class="stats-filter">정렬<select id="stats-sort" aria-label="통계 정렬"><option value="games" ${statSort==='games'?'selected':''}>전적 많은 순</option><option value="winRate" ${statSort==='winRate'?'selected':''}>승률 높은 순</option></select></label></div><div id="statistics-results">${statisticsRows(stats)}</div></section><p class="note">승률 = 승리 ÷ (승리 + 패배) × 100. 챔피언 전적은 플레이 횟수 기준이며 같은 경기에서 같은 챔피언을 여러 명이 사용하면 각각 집계해요. 보관한 멤버의 전적도 유지돼요.</p>`;}
let bookPeriod='',duelIds=[];
function recordStats(){
  const games=gamesFor(league.periods[bookPeriod]?.records||state.matches);
  return `<div class="league league-row"><select id="book-period" aria-label="집계 기간"><option value="">전체 시즌</option>
    ${league.periods.map((s,i)=>`<option value="${i}" ${String(i)===bookPeriod?'selected':''}>${escape(s.name)}</option>`).join('')}</select></div>
    ${statTab==='book'?bookView(games):duelView(games,duelIds)}`;
}
function statsPage(){
  return `${headline('전적 및 통계')}
    ${segments('stats-tab',[['overview','시즌 종합'],['league','개인 전적'],['statistics','승률·챔피언 통계'],['book','기네스북'],['duel','멤버 비교'],['pairs','듀오 및 라이벌'],['titles','칭호 도감']],statTab)}
    ${['book','duel'].includes(statTab)?recordStats():statTab==='overview'?seasonOverview():statTab==='titles'?myTitles():statTab==='statistics'?`<div class="league league-row"><select id="record-period" aria-label="기록 시즌"><option value="">전체 시즌</option>${league.periods.map((s,i)=>`<option value="${i}" ${String(i)===historyPeriod?'selected':''}>${escape(s.name)}</option>`).join('')}</select></div>${statisticsPage()}`:leaguePage(league,view,false,statTab==='pairs',state.players)}`;
}
function statisticsRows(stats=buildMatchStats(filteredRecords(),state.players)){const query=statSearch.trim().toLocaleLowerCase(),rows=stats[statView].filter(r=>r.games>=statMinGames&&(`${r.name||''} ${r.championName||''}`).toLocaleLowerCase().includes(query)&&(statView!=='playerChampions'||statPerson==='all'||r.playerId===statPerson)).sort((a,b)=>b[statSort]-a[statSort]||b.games-a.games||b.wins-a.wins||(`${a.name||''}${a.championName||''}${a.playerId||''}`).localeCompare(`${b.name||''}${b.championName||''}${b.playerId||''}`,'ko'));if(!rows.length)return `<div class="empty-state stats-empty">${icon('trophy')}<h3>${stats.completedMatches?'표시할 전적이 없어요.':'아직 결과가 입력된 경기가 없어요.'}</h3><p>${stats.completedMatches?(statView==='players'?'검색어와 최소 전적 조건을 확인해주세요.':'경기 기록에서 실제 플레이한 챔피언을 등록하거나 검색 조건을 바꿔주세요.'):'경기 기록에서 승리 팀을 입력하면 통계가 쌓여요.'}</p></div>`;return `<table class="statistics-table"><caption class="sr-only">${statView==='players'?'사람별':statView==='champions'?'챔피언별':'사람별 챔피언'} 내전 승률</caption><thead><tr><th scope="col">${statView==='players'?'멤버':statView==='champions'?'챔피언':'멤버 / 챔피언'}</th><th scope="col">전적</th><th scope="col">승</th><th scope="col">패</th><th scope="col">승률</th></tr></thead><tbody>${rows.map(r=>`<tr><th scope="row"><span class="stat-identity">${r.championId?`<img src="${championImage(r.championId)}" alt="" loading="lazy"/>`:''}<span class="stat-names">${r.name?`${statView==='players'?`<button class="text-btn stat-person-link" data-action="stats-person-detail" data-id="${escape(r.playerId)}" title="${escape(r.name)} 챔피언별 전적">${escape(r.name)}</button>`:`<strong>${escape(r.name)}</strong>`}${r.archived?'<small class="muted">보관한 멤버</small>':''}`:''}${r.championName?`<span class="${r.name?'muted small':''}">${escape(r.championName)}</span>`:''}</span></span></th><td>${r.games}<small>전</small></td><td class="win-count">${r.wins}</td><td class="loss-count">${r.losses}</td><td><strong class="win-rate">${r.winRate.toLocaleString('ko-KR',{maximumFractionDigits:1})}<small>%</small></strong></td></tr>`).join('')}</tbody></table>`;}

function settingsPage(){
  const tabs=[['general','일반'],['roles','멤버 권한'],['season','시즌 관리'],...(isAdmin()?[['honors','칭호 지급']]:[]),['data','데이터']];
  return `${headline('모임 설정')}${segments('setting-tab',tabs,setting)}<div class="settings-grid">
  ${setting==='honors'&&isAdmin()?titleAdmin(playerList(),state.titleBooks||[],league.periods):setting==='general'?`${user?`<section class="panel"><h2>내 계정</h2><p>${escape(user.displayName||'내 계정')}</p>${btn('계정 이름 변경','rename-account','ghost')+btn('로그아웃','logout','ghost')}<p class="note">계정 이름을 바꿔도 방 이름과 등록한 멤버 이름은 유지돼요.</p></section>`:''}<section class="panel"><h2>모임 정보</h2><form id="group-name-form"><label class="field">모임 이름<input name="name" maxlength="40" value="${escape(state.name)}" required ${!isAdmin()?'disabled':''}/></label>${btn('모임 이름 저장','save-group','primary',!isAdmin()?'disabled':'')}</form><hr class="divider"/><div class="section-label">저장 상태</div><p class="note">${groupId&&group&&!cloudError?'Firebase에 저장하며 같은 모임의 멤버와 공유해요.':cloudAvailable?'Firebase 연결 준비가 완료됐어요. 로그인 후 모임을 만들어주세요.':'현재 체험 데이터는 이 브라우저에 저장돼요. Firebase 프로젝트를 연결하면 공동 저장을 사용할 수 있어요.'}</p><div class="history-actions">${btn(user?'모임 만들기·참여':'로그인하고 모임 시작',user?'groups':'login','ghost')}${groupId?btn('초대 링크 만들기','invite','ghost'):''}</div></section>`:setting==='roles'?`  ${groupId?`<section class="panel"><h2>참여 계정과 권한</h2><p class="note">일반 멤버는 본인 스탯을 수정하고, 운영자는 전체 명단과 경기를 관리해요. 운영 권한은 모임장이 변경해요.</p>${members.map(m=>`<div class="setting-member"><span>${escape(m.displayName)} ${m.id===group?.ownerUid?'<span class="accent small">모임장</span>':''}</span>${isOwner()&&m.id!==user.uid?`<select data-member-role="${m.id}" aria-label="${escape(m.displayName)} 권한"><option value="member" ${m.role==='member'?'selected':''}>일반 멤버</option><option value="admin" ${m.role==='admin'?'selected':''}>운영자</option></select>`:`<span class="muted small">${m.role==='admin'?'운영자':'일반 멤버'}</span>`}</div>`).join('')}</section><section class="panel"><h2>본인 프로필 연결 요청</h2>${claims.filter(c=>c.status==='pending').map(c=>`<div class="claim-row"><span>${escape(members.find(m=>m.id===c.uid)?.displayName||'멤버')}<br/><small class="muted">${escape(state.players.find(p=>p.id===c.playerId)?.name||'프로필')} 연결 요청</small></span>${isAdmin()?`<div>${btn('승인','approve-claim','compact primary',`data-id="${c.id}"`)}${btn('거절','reject-claim','compact ghost',`data-id="${c.id}"`)}</div>`:'<span class="muted small">확인 대기</span>'}</div>`).join('')||'<p class="note">대기 중인 요청이 없어요.</p>'}</section>`:'<p class="empty-mini">로그인 후 모임에서 권한을 관리할 수 있어요.</p>'}`:setting==='season'?`<section class="panel league"><h2>시즌 관리</h2>${seasonControls(league,isAdmin(),true)}
    ${[...league.periods].reverse().map(s=>`<div class="setting-member"><span>${escape(s.name)}</span><small>${s.records.length}경기 · ${s.end?dayKey(s.end)+' 종료':'현재'}</small></div>`).join('')}</section>`:`  <section class="panel"><h2>데이터 관리</h2><p class="note">멤버별 티어와 경기 기록을 JSON 파일로 내보낼 수 있어요. 체험 모드에서만 명단 가져오기를 제공해요.</p><div class="history-actions">${btn(`${icon('download','small')} 데이터 내보내기`,'export','ghost')}${!groupId?btn('명단 가져오기','import','ghost'):''}</div>${!groupId?`<hr class="divider"/><p class="note">예시 명단 대신 빈 명단으로 시작할 수 있어요. 현재 데이터는 먼저 내보내는 것을 권장해요.</p><div class="history-actions">${btn('빈 명단으로 시작','empty-roster','ghost')}${btn('예시 명단 다시 불러오기','reset-demo','ghost') + btn('이전 체험 데이터 복원','restore-backup','ghost')}</div>`:''}
  ${state.players.some(p=>p.archived)?`<details class="archive-list"><summary>보관한 멤버 ${state.players.filter(p=>p.archived).length}명</summary>${state.players.filter(p=>p.archived).map(p=>`<div class="setting-member"><span>${escape(p.name)}</span>${isAdmin()?btn('명단으로 복원','restore-player','compact',`data-id="${p.id}"`):''}</div>`).join('')}</details>`:''}</section>  <section class="panel"><h2>티어 점수 기준</h2><p class="note">단계마다 100점씩 올라가요. 마스터 이상은 티어 기본 점수에 LP × 0.5를 더해요. 모임 내 비교를 위한 초기 기준이에요.</p>${TIERS.map((t,i)=>`<div class="setting-member"><span class="tier ${tierKey(t)}">${t}</span><span class="muted">${i<7?`${i*400+100} ~ ${i*400+400}점`:`${3000+(i-7)*300}점 + LP 반영`}</span></div>`).join('')}</section><section class="panel"><h2>최근 변경 기록</h2>${state.activity.slice(0,15).map(a=>`<div class="activity-row">${escape(a.text)}<small>${date(a.createdAt)}${groupId?` · ${escape(members.find(m=>m.id===a.actorUid)?.displayName||'멤버')}`:''}</small></div>`).join('')||'<p class="note">멤버 정보나 경기 기록을 수정하면 이곳에 남아요.</p>'}</section>`}</div>`;}

function showModal(title,body,footer=''){modal.classList.remove('match-dialog');modal.innerHTML=`<div class="modal-head"><h2 id="modal-title">${title}</h2><button class="icon-btn" data-action="close-modal" aria-label="닫기">${icon('close')}</button></div><div class="modal-body">${body}</div>${footer?`<div class="modal-footer">${footer}</div>`:''}`;if(!modal.open)modal.showModal();}
function showEditor(player=null,self=false){
  if(player&&!canEdit(player)){showModal(escape(player.name),player.stats.map(s=>`<div class="member-lane">${icon(s.lane)}${laneName(s.lane)}${s.disabled?' · 꺼짐':laneMarker(player,s)}${tier(s)}</div>`).join('')+most3Markup(player));return;}
  if(!player&&groupId&&!isAdmin()&&!self)throw new Error('본인 프로필은 내 스탯에서 등록해주세요.');
  if(self&&ownProfile())throw new Error('이미 본인 프로필이 있어요.');
  editor=player?clone(player):{id:uid(),name:'',ownerUid:self?user?.uid||null:null,stats:[{lane:'top',tier:'골드',division:4,lp:0,preferred:true}],archived:false,updatedAt:Date.now()};
  championSearch='';editor.signature=[...signatureChampions(editor)];delete editor.most3;editor.isNew=!player;editorLane=editor.stats[0].lane;addingLane=false;renderEditor();
}
function renderEditor(){const s=editor.stats.find(s=>s.lane===editorLane);showModal(editor.isNew?'새 멤버 등록':'멤버 정보 수정',`<p class="modal-description">주·부라인을 우선하고 부족한 자리는 다른 라인으로 자동 배정해요.</p><label class="field">멤버 이름<input id="player-name" maxlength="30" placeholder="닉네임 또는 이름" value="${escape(editor.name)}" autocomplete="off"/></label><label class="field">인게임 닉네임 · 선택<input id="player-aliases" maxlength="169" placeholder="본계정, 부계정" value="${escape((editor.aliases||[]).join(', '))}" autocomplete="off"><small class="note">점수판에 보이는 이름을 쉼표로 구분해 최대 5개까지 입력하세요.</small></label>${preferenceEditor(editor)}<div class="section-label">라인별 티어</div><div class="lane-tabs" role="tablist" aria-label="등록한 라인">${editor.stats.map(stat=>`<button role="tab" aria-selected="${stat.lane===editorLane}" class="lane-tab ${stat.lane===editorLane?'active':''}" data-action="editor-tab" data-lane="${stat.lane}">${icon(stat.lane)}${laneName(stat.lane)}${stat.disabled?'':laneMarker(editor,stat)}${stat.disabled?'<span class="off-label">꺼짐</span>':''}</button>`).join('')}${editor.stats.length<5?`<button class="lane-tab add" data-action="editor-add-line">${icon('plus','small')} 라인 추가</button>`:''}</div>${addingLane?`<div class="add-lane-options">${LANES.filter(l=>!editor.stats.some(s=>s.lane===l.id)).map(l=>`<button data-action="editor-add-choice" data-lane="${l.id}">${icon(l.id)}${l.name}</button>`).join('')}</div>`:''}
  <section class="lane-editor"><div class="lane-editor-heading"><span>${icon(s.lane)} ${laneName(s.lane)} 티어</span>${editor.stats.length>1?`<button class="text-btn" data-action="editor-remove-line">이 라인 삭제</button>`:''}</div><label class="lane-enable"><input type="checkbox" id="lane-active" ${s.disabled?'':'checked'}> ${laneName(s.lane)} 라인 편성 허용</label><p class="note">끄면 티어와 기존 전적은 유지하고 새 팀 편성에서 제외해요.</p><div class="tier-picker" role="group" aria-label="티어 선택">${TIERS.map(t=>`<button class="tier-option tier ${tierKey(t)} ${s.tier===t?'selected':''}" data-action="editor-tier" data-tier="${t}" aria-pressed="${s.tier===t}">${t}</button>`).join('')}</div>${TIERS.indexOf(s.tier)<7?`<div class="field"><span>세부 티어</span><div class="division-options" role="group" aria-label="세부 티어 선택">${[4,3,2,1].map(d=>`<button class="division-option ${s.division===d?'selected':''}" data-action="editor-division" data-division="${d}" aria-pressed="${s.division===d}">${d}</button>`).join('')}</div></div>`:`<label class="field">LP<input id="player-lp" type="number" min="0" max="3000" value="${s.lp||0}"/></label>`}</section>${championPicker()}<div id="editor-error" class="inline-error" role="alert"></div>`,`${!editor.isNew&&isAdmin()?btn(`${icon('archive','small')} 명단에서 보관`,'archive-player','ghost compact'):'<span class="muted small">저장 후에도 수정할 수 있어요.</span>'}<div>${btn('취소','close-modal','ghost')}${btn('멤버 저장','save-player','primary')}</div>`);}
function readEditor(){if(!editor)return;editor.name=modal.querySelector('#player-name')?.value??editor.name;
  const aliases=parseAliases(modal.querySelector('#player-aliases')?.value||'');
  if(aliases.length)editor.aliases=aliases;else delete editor.aliases;
  const s=editor.stats.find(s=>s.lane===editorLane);const enabled=modal.querySelector('#lane-active');if(enabled){if(enabled.checked)delete s.disabled;else s.disabled=true}
  if(modal.querySelector('#player-lp'))s.lp=Number(modal.querySelector('#player-lp').value);}
async function savePlayer(){readEditor();setChoices(editor,...choices(editor).map(s=>s.lane));const error=validatePlayer(editor);if(error){modal.querySelector('#editor-error').textContent=error;return;}const {isNew,...p}=editor;p.name=p.name.trim();p.updatedAt=Date.now();p.archived??=false;
  if(groupId){
    try {await cloud.savePlayer(p,isNew);}
    catch(error){
      const message=playerSaveError(error,isAdmin());
      if(!message)throw error;
      throw new Error(message,{cause:error});
    }
  }else{const i=state.players.findIndex(x=>x.id===p.id);if(i<0)state.players.push(p);else state.players[i]=p;addActivity(`${p.name} · ${isNew?'멤버 등록':'라인별 티어 수정'}`);persist();}
  invalidate();modal.close();editor=null;render();toast('멤버 정보를 저장했어요.');
}
function showLogin(){
  if(!authReady){showModal('로그인을 준비하고 있어요.',`<p class="modal-description">계정 연결 상태를 확인 중이에요. 잠시 후 다시 시도해주세요.</p>`,btn('다시 확인','login','primary'));return;}
  if(!cloudAvailable){showModal('공동 저장 연결 준비',`<p class="modal-description">로그인 서버 연결을 준비 중이에요. 현재는 체험 모드로 팀 편성 기능을 사용할 수 있어요.</p>`,btn('체험 계속하기','close-modal','primary'));return;}
  showModal(signup?'우리 모임에 함께할 준비.':'다시 만나서 반가워요.',`<p class="modal-description">${signup?'계정을 만들고 내 라인별 실력을 저장하세요.':'로그인하고 친구들과 내전 명단을 함께 관리하세요.'}</p>${btn('<span class="google-mark" aria-hidden="true">G</span> Google 계정으로 계속','google-login','wide google-login')}<div class="auth-divider">또는 이메일로 시작</div><div class="auth-tabs"><button type="button" data-action="auth-tab" data-signup="false" class="${!signup?'active':''}" aria-pressed="${!signup}">로그인</button><button type="button" data-action="auth-tab" data-signup="true" class="${signup?'active':''}" aria-pressed="${signup}">회원가입</button></div><form id="auth-form">${signup?'<label class="field">닉네임<input name="displayName" maxlength="20" autocomplete="nickname" placeholder="모임에서 사용할 이름" required/></label>':''}<label class="field">이메일<input name="email" type="email" maxlength="254" autocomplete="email" placeholder="name@example.com" value="${escape(authEmail)}" required/></label><label class="field">비밀번호<span class="password-field"><input id="auth-password" name="password" type="password" minlength="${signup?8:6}" maxlength="128" autocomplete="${signup?'new-password':'current-password'}" placeholder="${signup?'8자 이상 입력':'비밀번호 입력'}" required/><button type="button" class="password-toggle" data-action="toggle-password" data-target="auth-password" aria-label="비밀번호 표시" aria-pressed="false">표시</button></span></label>${signup?'<label class="field">비밀번호 확인<input name="confirmation" type="password" minlength="8" maxlength="128" autocomplete="new-password" placeholder="한 번 더 입력해주세요" required/></label>':`<div class="auth-options">${btn('비밀번호를 잊으셨나요?','forgot-password','text-btn')}</div>`}<button type="submit" class="btn primary wide">${signup?'회원가입':'로그인'}</button><div class="inline-error" id="auth-error" role="alert"></div>${signup?'<p class="note">가입하면 이메일 확인 메일을 보내드려요. 비밀번호는 Firebase에서 안전하게 관리해요.</p>':'<p class="note">이 기기에서 로그인 상태가 유지돼요. 공용 기기에서는 이용 후 로그아웃해주세요.</p>'}</form>`);
}
function showReset(){
  authEmail=modal.querySelector('[name="email"]')?.value||authEmail;
  showModal('비밀번호를 다시 설정해요.',`<p class="modal-description">가입할 때 사용한 이메일을 입력하면 비밀번호 재설정 안내를 보내드려요.</p><form id="reset-form"><label class="field">이메일<input type="email" name="email" autocomplete="email" value="${escape(authEmail)}" placeholder="name@example.com" required/></label><button type="submit" class="btn primary wide">재설정 메일 보내기</button><div class="inline-error" id="auth-error" role="alert"></div></form>`,btn('로그인으로 돌아가기','login','ghost'));
}
function compactMost3(p){
  const picks=mostPlayedChampions(matchStats,p.id);
  function row(label,ids){
    return `<span class="most3-compact" aria-label="${label}"><span>${label}</span>${Array.from({length:3},(_,i)=>{
      const id=ids[i],c=championById.get(id);
      if(!c)return '<i class="blank-pick" aria-hidden="true"></i>';
      const detail=label==='모스트 3'?' · '+picks[i].games+'전 '+picks[i].wins+'승 '+picks[i].losses+'패':'';
      return `<img src="${championImage(id)}" alt="${escape(c.name)}" title="${label} · ${escape(c.name)}${detail}">`;
    }).join('')}</span>`;
  }
  return `<span class="player-champion-summary">${row('시그니쳐',signatureChampions(p))}${row('모스트 3',picks.map(c=>c.championId))}</span>`;
}
function most3Markup(p){const signatures=signatureChampions(p),most=mostPlayedChampions(matchStats,p.id);return `<div class="profile-champion-summary"><div class="most3-display"><span class="small muted">시그니쳐</span>${signatures.map(id=>`<span class="champion-chip"><img loading="lazy" src="${championImage(id)}" alt=""/><span>${escape(championById.get(id)?.name||id)}</span></span>`).join('')||'<span class="small muted">미등록</span>'}</div><div class="most3-display"><span class="small muted">모스트 3</span>${most.map(c=>`<span class="champion-chip"><img loading="lazy" src="${championImage(c.championId)}" alt=""/><span>${escape(c.championName)} <small class="muted">${c.games}전 · ${Math.round(c.wins*100/c.games)}%</small></span></span>`).join('')||'<span class="small muted">결과가 입력된 플레이 기록 없음</span>'}</div></div>`;}
function championPicker(){return `<section class="champion-picker"><div class="lane-editor-heading"><strong>시그니쳐</strong><span class="note">직접 선택 · 최대 3명</span></div><div class="champion-slots">${[0,1,2].map(i=>{const id=editor.signature?.[i];return id?`<div class="champion-slot"><img src="${championImage(id)}" alt=""/><strong>${i+1}. ${escape(championById.get(id)?.name||id)}</strong><div>${i?btn('앞으로','champion-up','compact ghost',`data-index="${i}" aria-label="${escape(championById.get(id)?.name)} 순위 올리기"`):''}${btn('해제','champion-remove','compact ghost',`data-index="${i}" aria-label="${escape(championById.get(id)?.name)} 선택 해제"`)}</div></div>`:`<div class="champion-slot empty">${i+1}순위 · 챔피언 선택</div>`;}).join('')}</div><label class="field">챔피언 검색<input id="champion-search" type="search" placeholder="챔피언 이름 검색" value="${escape(championSearch)}" autocomplete="off"/></label><div id="champion-results" class="champion-results">${championResults()}</div><p class="note">Riot Data Dragon · ${championVersion} · 직접 선택한 시그니쳐예요. 모스트 3는 경기 기록으로 자동 집계해요.</p></section>`;}
function championResults(){const results=searchChampions(championSearch);return results.length?results.map(c=>{const chosen=editor.signature?.includes(c.id);return `<button type="button" class="champion-option ${chosen?'selected':''}" data-action="champion-add" data-id="${c.id}" ${chosen||(editor.signature?.length||0)>=3?'disabled':''} aria-label="${escape(c.name)} 선택" aria-pressed="${!!chosen}"><img src="${championImage(c.id)}" alt="" loading="lazy"/><span>${escape(c.name)}</span></button>`;}).join(''):'<p class="note">검색 결과가 없어요.</p>';}
async function refreshGroups(){const uid=user?.uid;if(!uid)return false;const [groups,prefs]=await Promise.all([cloud.listGroups(),cloud.getPreferences()]);if(user?.uid!==uid)return false;myGroups=groups;defaultGroupId=prefs.defaultGroupId;return true;}
async function loginWorkspace(){if(!await refreshGroups())return;const id=firstGroup(myGroups,defaultGroupId,localStorage.getItem(`teambuild-last-group-${user.uid}`));if(new URL(location.href).searchParams.has('invite')||!id)await showGroups();else await openGroup(id);}
async function completeLogin(){
  authInProgress=false; user=cloud.auth.currentUser; render();
  try { await loginWorkspace(); } catch(error) { showModal('로그인 완료',`<p class="modal-description">${escape(user?.displayName||'멤버')}님, 로그인했어요.</p><div class="error-box">모임을 불러오지 못했어요. 잠시 후 다시 시도해주세요.</div>`,`${btn('로그아웃','logout','ghost')}${btn('내 모임 다시 불러오기','groups','primary')}`); }
}
async function showGroups(){
  if(!user){showLogin();return;}if(!await refreshGroups())return;
  showModal('내 내전 모임',`<div class="signed-in-profile">${avatar({name:user.displayName||user.email||'나'},4)}<div><strong>${escape(user.displayName||'내 계정')}</strong><small>${escape(user.email||'Google 계정')}</small></div></div>${user.providerData.some(p=>p.providerId==='password')&&!user.emailVerified?`<div class="notice">이메일 확인이 아직 완료되지 않았어요. 받은 메일을 확인해주세요. ${btn('확인 메일 다시 보내기','resend-verification','compact ghost')}</div>`:''}<p class="modal-description">새 모임을 만들거나 친구에게 받은 초대 코드로 참여해요. 체험 명단은 실제 모임에 자동으로 복사되지 않아요.</p><div class="room-management">${tabs().map(g=>`<div class="room-row"><button class="group-list-item" data-action="open-group" data-id="${escape(g.id)}">${g.id===defaultGroupId?'★ ':''}${escape(g.name)}${icon('chevron','small')}</button><div class="room-tools">${btn(g.id===defaultGroupId?'첫 화면 해제':'첫 화면으로 고정','pin-group','compact ghost',`data-id="${escape(g.id)}" aria-pressed="${g.id===defaultGroupId}"`)}${btn('탭 삭제','delete-tab','compact ghost',`data-id="${escape(g.id)}" ${tabs().length<2?'disabled title="마지막 방 탭은 삭제할 수 없어요"':''}`)}</div></div>`).join('')}</div>${myGroups.some(g=>g.hidden)?`<details><summary>삭제한 방 탭 복원</summary>${myGroups.filter(g=>g.hidden).map(g=>`<div class="setting-member"><span>${escape(g.name)}</span>${btn('탭 복원','restore-tab','compact ghost',`data-id="${escape(g.id)}"`)}</div>`).join('')}</details>`:''}<p class="note">★ 고정한 방이 맨 위에 표시되고 로그인할 때 먼저 열려요. 탭 삭제는 내 목록에만 적용되며 방 데이터는 보존돼요.</p><hr class="divider"/><form id="create-group-form"><label class="field">새 모임 이름<input name="name" maxlength="40" required placeholder="예: 금요일 협곡 모임"/></label><button class="btn primary wide" type="submit">새 모임 만들기</button></form><hr class="divider"/><form id="join-group-form"><label class="field">초대 코드<input name="code" required placeholder="친구가 보내준 초대 코드" value="${escape(new URL(location.href).searchParams.get('invite')||'')}"/></label><button class="btn ghost wide" type="submit">초대 코드로 참여</button></form>${groupId?`<hr class="divider"/>${btn('체험 모드로 돌아가기','local-mode','ghost wide')}`:''}`,`<span class="muted small">내 계정으로 로그인 중</span>${btn('계정 이름 변경','rename-account','ghost compact')}${btn(`${icon('logout','small')} 로그아웃`,'logout','ghost compact')}`);
}
async function openGroup(id){
  expandedMatches.clear();resetLeague();
  placementExpanded=false;
  if(matchEditor||pendingMatchDeletion){clearMatchEditor();pendingMatchDeletion=null;modal.close();}statPerson='all';statSearch='';
  invalidate();selected=new Set();locks={};teamLocks={};different=[['','']];same=[['','']];state={name:'모임 불러오는 중',players:[],matches:[],activity:[]};members=[];claims=[];group=null;groupId=id;cloudError='';
  try{selected=new Set(JSON.parse(localStorage.getItem(`teambuild-selection-${id}`))||[]);}catch{}
  modal.close();route='home';location.hash='home';render();
  try{const opened=await cloud.watchGroup(id);if(opened&&groupId===id&&cloud.user?.uid===user?.uid)localStorage.setItem(`teambuild-last-group-${user.uid}`,id);}catch(error){cloudError=error.message;render();throw error;}
}
async function onAuth(next){const previousUid=user?.uid;user=next;if(previousUid!==next?.uid){myGroups=[];defaultGroupId=null;if(previousUid)loadLocal();}if(authInProgress){render();return;}if(next){try{await loginWorkspace();}catch(error){onCloudError(error);}}else if(groupId){loadLocal();}render();}
async function refreshCorrections(){
  honorReady=false;
  const version=++correctionVersion;
  let next=[];
  try{
    next=await releaseCorrections(group,state.players,state.matches);
    if(version===correctionVersion)honorReady=!!group&&loaded.has("players")&&loaded.has("matches");
  }catch(error){
    if(version===correctionVersion)toast('내전 점수 보정을 확인하지 못했어요.');
  }
  if(version!==correctionVersion||!groupId)return;
  if(JSON.stringify(next)!==JSON.stringify(ratingCorrections)){
    ratingCorrections=next;
    invalidate();
  }
  render();
}
function onCloudData(kind,data){loaded.add(kind);cloudError='';if(kind==='group'){group=data;if((state.seasonEvents?.length||0)!==(data?.seasonEvents?.length||0))invalidate();state.seasonEvents=data?.seasonEvents||[];state.name=data?.name||'내 모임';}else if(kind==='members')members=data;else if(kind==='claims')claims=data;else{state[kind]=data;if(kind==='matches')invalidate();if(kind==='matches'&&matchEditor&&!data.some(m=>m.id===matchEditor.id&&!isDeletedMatch(m))){clearMatchEditor();modal.close();toast('이 경기 기록이 삭제되었거나 더 이상 없어요. 경기 목록을 확인해주세요.');}if(kind==='players'){selected=new Set([...selected].filter(id=>data.some(p=>p.id===id&&!p.archived)));invalidate();}}
  watchHonors();
  if(groupId&&['group','players','matches'].includes(kind))void refreshCorrections();
  else render();
}
function onCloudError(error){cloudError=error.code==='permission-denied'?'접근 권한을 확인할 수 없어요. 다시 로그인하거나 운영자에게 문의해주세요.':'클라우드와 연결하지 못했어요. 네트워크와 Firebase 설정을 확인해주세요.';console.error('Firebase',error.code||error.message);render();toast(cloudError);}
function loadLocal(){expandedMatches.clear();resetLeague();placementExpanded=false;locks={};teamLocks={};different=[['','']];same=[['','']];if(matchEditor||pendingMatchDeletion){clearMatchEditor();pendingMatchDeletion=null;modal.close();}statPerson='all';statSearch='';cloud.stop();groupId=null;group=null;members=[];claims=[];cloudError='';try{state=JSON.parse(localStorage.getItem(STORE))||demoState();}catch{state=demoState();}state.players.forEach(p=>p.archived??=false);selected=new Set(state.selected||[]);invalidate();render();}
function generate(keepTeams=false,draft=null){
  if(selected.size!==10)throw new Error('참가할 멤버를 정확히 10명 선택해주세요.');
  const original=keepTeams?results[resultIndex]:null;
  if(keepTeams&&!original)throw new Error('먼저 팀을 편성해주세요.');
  const options=draft||placementOptions();
  if(keepTeams){const error=arrangementError(original,options);if(error)throw new Error(error);}
  if(!keepTeams&&!free)invalidate();else{if(!keepTeams){results=[];teamError='';}worker?.terminate();generatingVersion++;selectedSwap=null;arrangementIssue='';arrangementMissingId=null;}
  calculating=true;optimizeOnly=keepTeams;render();const version=generatingVersion;
  worker=new Worker(new URL('./balance-worker.js',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>{if(version!==generatingVersion)return;calculating=false;optimizeOnly=false;worker.terminate();worker=null;
    if(keepTeams){if(data.error){arrangementIssue=data.error;render();return;}editArrangement(()=>data.results[0]);}
    else{results=data.results;undoStacks=[];resultIndex=0;teamError=data.error||'';render();document.querySelector('#results')?.scrollIntoView({behavior:'smooth',block:'nearest'});}};
  worker.onerror=()=>{if(version!==generatingVersion)return;calculating=false;optimizeOnly=false;const message='팀 계산을 시작하지 못했어요. 다시 시도해주세요.';if(keepTeams)arrangementIssue=message;else teamError=message;worker?.terminate();worker=null;render();};
  worker.postMessage({players:clone(weighted(activePlayers())),options,...(keepTeams?{operation:'optimize-lanes',result:clone(original)}:{})});
}
function resultText(r){return ['팀빌드 · 내전 팀 편성',...['blue','red'].flatMap(color=>['',`${color==='blue'?'블루':'레드'} 팀`,...r[color].map((p,i)=>`${LANES[i].name}: ${p.player.name} (${p.stat.estimated?'예상 ':''}${tierLabel(p.stat)} · ${laneLabels[p.stat.assignment]||'직접 배정'})`)]),'',`팀 전력 차이: ${r.metrics.totalGap}점`].join('\n');}
async function copy(text){try{await navigator.clipboard.writeText(text);toast('클립보드에 복사했어요.');}catch{showModal('복사할 내용',`<label class="field">아래 내용을 선택해서 복사해주세요.<textarea readonly rows="15">${escape(text)}</textarea></label>`);}}
async function confirmMatch(){if(!isAdmin())throw new Error('운영자가 경기를 확정할 수 있어요.');const r=results[resultIndex];if(!r)throw new Error('먼저 팀을 편성해주세요.');const error=arrangementError(r,placementOptions());if(error)throw new Error(error);const match=createPendingMatch(r,{id:uid(),createdAt:Date.now(),mode,synergy:currentSynergy()});if(free)match.metrics.captains={...free.captains};if(groupId)await cloud.saveMatch(match);else{state.matches.push(match);addActivity('새 내전 경기 확정');persist();}invalidate();recordQuery='';historyView='matches';historyPeriod='';day='';closedDays.clear();openedDates.clear();expandedMatches.clear();route='history';location.hash='history';render();toast('경기를 확정하고 기록에 저장했어요.');}
function clearMatchEditor(){matchEditor=null;modal.classList.remove('match-dialog');}
function requireMatchEditor(){if(!matchEditor||matchEditor.groupId!==groupId||matchEditor.uid!==user?.uid){clearMatchEditor();throw new Error('모임이나 계정이 바뀌었어요. 경기 기록을 다시 열어주세요.');}if(!isAdmin())throw new Error('운영자만 경기 챔피언을 기록할 수 있어요.');const m=state.matches.find(m=>m.id===matchEditor.id);return requireActiveMatch(m);}
function showMatchChampions(id,playerId=null){if(!isAdmin())throw new Error('운영자만 경기 챔피언을 기록할 수 있어요.');const m=state.matches.find(m=>m.id===id);requireActiveMatch(m);matchEditor={id,base:clone(m.championPicks||{}),picks:clone(m.championPicks||{}),groupId,uid:user?.uid,focusId:playerId};matchChampionSearch='';renderMatchEditor();}
function renderMatchEditor(){const m=requireMatchEditor(),entries=matchEntries(m);if(matchEditor.focusId){renderMatchPicker();return;}showModal('경기 챔피언 기록',`<p class="modal-description">${date(m.createdAt)} 경기 · ${Object.keys(matchEditor.picks).length}/10명 선택<br/>각 멤버가 실제로 플레이한 챔피언을 선택해주세요. 저장 전 변경은 기록에 반영되지 않아요.</p><div class="match-editor-teams">${['blue','red'].map(team=>`<section class="match-editor-side ${team}"><h3>${team==='blue'?'BLUE TEAM':'RED TEAM'}</h3>${entries.filter(p=>p.team===team).map((p,i)=>{const championId=matchEditor.picks[p.player.id],c=championById.get(championId);return `<div class="match-pick-row"><div><small class="muted">${LANES[i].name}</small><strong>${escape(p.player.name)}</strong></div><button type="button" class="match-pick-button ${c?'selected':''}" data-action="match-pick-open" data-player="${escape(p.player.id)}" aria-label="${escape(p.player.name)} 플레이 챔피언 선택">${c?`<img src="${championImage(c.id)}" alt=""/><span>${escape(c.name)}</span>`:`${icon('plus','small')}<span>챔피언 선택</span>`}</button></div>`;}).join('')}</section>`).join('')}</div><p class="note">빈 칸은 챔피언 통계에서 제외돼요. 승리 팀을 기록하면 사람별·챔피언별 승률과 모스트 3가 자동으로 갱신돼요.</p><div class="inline-error" id="match-error" role="alert"></div>`,`${btn('취소','close-modal','ghost')}${btn('챔피언 기록 저장','save-match-champions','primary')}`);modal.classList.add('match-dialog');}
function renderMatchPicker(){const m=requireMatchEditor(),entry=matchEntries(m).find(p=>p.player.id===matchEditor.focusId);if(!entry)throw new Error('경기 참가자를 찾지 못했어요.');const profile=state.players.find(p=>p.id===entry.player.id)||entry.player,signature=signatureChampions(profile),current=matchEditor.picks[entry.player.id];showModal(`${escape(entry.player.name)} · 플레이 챔피언`,`${btn('경기 명단으로 돌아가기','match-pick-back','ghost compact')}<p class="modal-description">이 경기에서 실제로 플레이한 챔피언을 선택해주세요. 시그니쳐는 자동으로 기록되지 않아요.</p>${signature.length?`<div class="section-label">시그니쳐에서 선택</div><div class="match-signature-options">${signature.filter(id=>championById.has(id)).map(id=>matchChampionButton(championById.get(id),current)).join('')}</div>`:''}<label class="field">전체 챔피언 검색<input id="match-champion-search" type="search" autocomplete="off" placeholder="챔피언 이름 검색" value="${escape(matchChampionSearch)}"/></label><div class="champion-results match-champion-results" id="match-champion-results">${matchChampionResults()}</div><div class="inline-error" id="match-error" role="alert"></div>`,`${btn('선택 해제','match-pick-clear','ghost',!current?'disabled':'')}${btn('명단으로 돌아가기','match-pick-back','primary')}`);modal.classList.add('match-dialog');}
function matchChampionButton(c,current){return `<button type="button" class="champion-option ${current===c.id?'selected':''}" data-action="match-pick-select" data-id="${c.id}" aria-label="${escape(c.name)} 플레이 기록" aria-pressed="${current===c.id}"><img src="${championImage(c.id)}" alt="" loading="lazy"/><span>${escape(c.name)}</span></button>`;}
function matchChampionResults(){const selected=matchEditor?.picks[matchEditor?.focusId];return searchChampions(matchChampionSearch).map(c=>matchChampionButton(c,selected)).join('')||'<p class="note">검색 결과가 없어요.</p>';}
async function saveMatchChampions(){const m=requireMatchEditor(),draft=matchEditor;const error=validateChampionPicks(m,draft.picks);if(error)throw new Error(error);if(groupId)await cloud.saveMatchChampions(m.id,draft.picks,draft.base);else{const merged=mergeChampionPicks(m.championPicks||{},draft.base,draft.picks);m.championPicks=merged;addActivity('경기 플레이 챔피언 기록');persist();}if(matchEditor===draft){clearMatchEditor();modal.close();render();}toast('플레이 챔피언을 저장했어요. 결과가 입력된 경기의 승률과 모스트 3에 반영돼요.');}

async function saveWinner(id,result){if(!isAdmin())throw new Error('운영자만 경기 결과를 수정할 수 있어요.');const m=state.matches.find(m=>m.id===id);if(!m)return;requireActiveMatch(m);const next={...m,result:result||null};if(groupId)await cloud.setMatchResult(id,next.result);else{Object.assign(m,next);invalidate();addActivity(result?`${result==='blue'?'블루':'레드'} 팀 승리 기록`:'경기 결과 취소');persist();render();}toast('경기 결과를 저장했어요.');}
async function archivePlayer(id,restore=false){const p=state.players.find(p=>p.id===id);if(!p||!isAdmin())return;if(groupId)await cloud.archivePlayer(p);else{p.archived=!restore;addActivity(`${p.name} · ${restore?'명단 복원':'명단에서 보관'}`);persist();}if(!restore){selected.delete(id);selectionUndo=[];}invalidate();persist();modal.close();render();toast(restore?'명단에 복원했어요.':'멤버를 보관했어요. 설정에서 복원할 수 있어요.');}
function exportData(){const blob=new Blob([JSON.stringify({...state,titleBooks:groupId?undefined:state.titleBooks,exportedAt:new Date().toISOString(),version:1},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`teambuild-${new Date().toISOString().slice(0,10)}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function showImport(){showModal('명단 가져오기','<p class="modal-description">팀빌드에서 내보낸 JSON 파일의 멤버를 가져와요. 기존 멤버는 유지하고 새로운 ID로 추가해요. 경기 기록은 가져오지 않아요.</p><label class="field">JSON 파일<input id="import-file" class="file-input" type="file" accept=".json,application/json"/></label><div class="inline-error" id="import-error" role="alert"></div>',`<span></span>${btn('명단 가져오기','perform-import','primary')}`);}
async function importData(){if(groupId)throw new Error('명단 가져오기는 체험 모드에서만 사용할 수 있어요.');const file=modal.querySelector('#import-file').files[0];if(!file)throw new Error('가져올 파일을 선택해주세요.');if(file.size>2e6)throw new Error('2MB 이하의 파일을 선택해주세요.');const data=JSON.parse(await file.text());if(!Array.isArray(data.players)||data.players.length>100||data.players.some(validatePlayer))throw new Error('올바른 팀빌드 명단 파일이 아니에요. 한 번에 100명까지 가져올 수 있어요.');for(const p of data.players)state.players.push({id:uid(),name:p.name.trim(),stats:p.stats.map(({adjusted,...raw})=>raw),...(signatureChampions(p).length?{signature:clone(signatureChampions(p))}:{}),ownerUid:null,updatedAt:Date.now(),archived:false});addActivity(`멤버 ${data.players.length}명 가져오기`);persist();invalidate();modal.close();render();toast(`${data.players.length}명을 추가했어요.`);}
function confirmLocalReset(kind){showModal(kind==='empty'?'빈 명단으로 시작할까요?':'예시 명단을 다시 불러올까요?',`<p class="modal-description">현재 체험 명단과 경기 기록은 이 브라우저의 백업에 보관해요. 실제 Firebase 모임 데이터는 바뀌지 않아요.</p>`,`${btn('취소','close-modal','ghost')}${btn('변경하기','do-local-reset','primary',`data-kind="${kind}"`)}`);}

function updateFree(action,id,value){
  if(!free||calculating)return;
  if(action==='undo')free=draftUndo.pop()||free;
  else{
    const next=action==='reset'?blankDraft():assign(activePlayers(),baseOptions(),free,id,action,value);
    if(next===free)return;
    draftUndo.push(free);free=next;
  }
  results=[];teamError='';selectedSwap=null;undoStacks=[];arrangementIssue='';arrangementMissingId=null;render();
}
function editMemo(m){
  if(!isAdmin())throw Error('운영자만 메모를 수정할 수 있어요.');
  const scope=groupId,owner=user?.uid,base=m.memo||'';
  showModal('경기 메모',`<textarea id="record-memo" maxlength="500" rows="5" aria-label="경기 메모">${escape(base)}</textarea><p id="match-error" role="alert"></p>`,btn('저장','save-memo','primary'));
  const save=modal.querySelector('[data-action="save-memo"]');
  save.onclick=e=>{
    e.stopPropagation();
    safe(async()=>{
      if(scope!==groupId||owner!==user?.uid||!isAdmin())throw Error('권한을 확인해주세요.');
      const memo=modal.querySelector('#record-memo').value.trim();
      if(scope)await cloud.saveMemo(m.id,base,memo);
      else{requireActiveMatch(m);m.memo=memo;persist();render();}
      if(save.isConnected){modal.close();toast('메모를 저장했어요.');}
    },save);
  };
}
function previewShare(m){
  const canvas=shareCard(m);
  showModal('디스코드 공유 이미지','<p id="match-error" role="alert"></p>',btn('PNG 저장','download-card','ghost')+btn('이미지 복사','copy-card','primary'));
  modal.querySelector('.modal-body').prepend(canvas);
  for(const b of modal.querySelectorAll('.modal-footer button'))b.onclick=e=>{
    e.stopPropagation();
    safe(async()=>{
      const blob=await new Promise(resolve=>canvas.toBlob(resolve));
      if(!blob)throw Error('이미지를 만들 수 없어요.');
      if(b.dataset.action==='copy-card'){
        try{await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);toast('이미지를 복사했어요.');}
        catch{throw Error('복사가 지원되지 않아요. PNG로 저장해주세요.');}
      }else{
        const a=document.createElement('a');a.href=URL.createObjectURL(blob);
        a.download='내전-'+dayKey(m.createdAt)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      }
    },b);
  };
}
document.addEventListener('submit',e=>{
  if(e.target.id!=='match-search')return;
  e.stopImmediatePropagation();
  e.preventDefault();recordQuery=e.target.elements.query.value.trim();render();
});
async function action(button){const a=button.dataset.action,id=button.dataset.id,index=Number(button.dataset.index);
  if(authInProgress&&['login','google-login','auth-tab','forgot-password'].includes(a)){toast('로그인을 처리하고 있어요. 잠시만 기다려주세요.');return;}
  const value=button.dataset.value;
  if(a.startsWith('title-'))return titleAction(a,id,value);
  if(a==='more-menu'){showModal('더보기',`<div class="more-links">${navigation()}</div>`);return;}
  if(a==='open-record'){if(modal.open)modal.close();recordTabs.delete(id);recordQuery='';
    const m=state.matches.find(x=>x.id===id);if(!m)return;
    day='';historyPeriod='';historyView='matches';closedDays.clear();openedDates.clear();
    expandedMatches.clear();openedDates.add(dayKey(m.createdAt));expandedMatches.add(id);if(route==='history'){render();root.querySelector('.history-toggle[aria-expanded="true"]')?.scrollIntoView({block:'start'})}else location.hash='history';return;
  }
  if(a==='formation-view'){
    formationView=value==='brief'?'brief':'full';
    try{localStorage.setItem(TEAM_VIEW,formationView);}catch{toast('이 기기에서 보기 설정을 저장하지 못했어요.');}
    render();return;
  }
  if(a.startsWith('lobby-'))return lobbyAction(a.slice(6),id);
  if(a==='tune'){optionsOpen=!optionsOpen;render();return;}
  if(a==='toggle-tier'){showRegistered=!showRegistered;render();return;}
  if(a==='directory-tab'){archivedView=value==='archive';search='';laneFilter='all';render();return;}
  if(a==='inspect'){
    const scroll=root.querySelector('.directory-scroll').scrollTop;
    directoryId=id;render();root.querySelector('.directory-scroll').scrollTop=scroll;
    if(innerWidth<820)root.querySelector('#member-detail')?.scrollIntoView({block:'nearest'});return;
  }
  if(a==='setting-tab'){setting=value;render();return;}
  if(a==='daily-recap'){
    const ms=state.matches.filter(m=>!isDeletedMatch(m)&&dayKey(m.createdAt)===id&&(route==='home'?true:matchesQuery(m,recordQuery)&&(historyPeriod===''||filteredRecords().includes(m))));
    showModal(escape(id)+' · 결산',daily(ms).replace('<details','<details open')||'결과 대기 중');return;
  }
  if(a==='simple-history'){simpleHistory=!simpleHistory;render();return}
  if(a==='match-tab'){
    const card=button.closest('[data-match-id]'),y=card.getBoundingClientRect().top;
    recordTabs.set(card.dataset.matchId,value);render();
    const next=[...root.querySelectorAll('[data-match-id]')].find(e=>e.dataset.matchId===card.dataset.matchId);
    if(next)window.scrollBy(0,next.getBoundingClientRect().top-y);
    return;
  }
  if(a==='profile-tab'){profileTab=value;render();return}
  if(a==='personal-record'){view.person=id;view.cardLane=view.lane||'';statTab='league';render();return}
  if(a==='card-tab'){view.cardTab=value;render();return}
  if(a==='stats-tab'){statTab=value;render();return;}
  if(a==='member-stats'){view={person:id};statTab='league';location.hash='stats';return;}
  if(a==='toggle-placement'){placementExpanded=!placementExpanded;render();return;}
  if(a==='reuse-match')return reuseMatch(id);
  if(a==='purge-match')return showPermanentDelete(id);
  if(a==='confirm-purge-match')return permanentlyDeleteMatch(id);
  if(a==='delete-match')return showDeleteMatch(id);
  if(a==='confirm-delete-match')return setMatchDeleted(id,true);
  if(a==='restore-match')return setMatchDeleted(id,false);
  if(a==='toggle-match'){if(!state.matches.some(m=>m.id===id))return;expandedMatches.has(id)?expandedMatches.delete(id):expandedMatches.add(id);render();return;}
  if(a==='add-pair'||a==='remove-pair'){selectionUndo=[];const type=button.dataset.type;if(!['same','different'].includes(type))return;const rows=type==='same'?same:different;if(a==='add-pair'){if(rows.length>=MAX_TEAM_PAIRS)return;rows.push(['','']);}else rows.splice(index,1);invalidate();render();root.querySelector('.fold')?.setAttribute('open','');return;}
  if(a==='card-lane'){
    if(route==='my'){profileLane=value;render();return}
    const active=root.querySelector('.ladder [data-action="show-record"][aria-pressed="true"]');
    const card=root.querySelector('.ladder article');
    if(!active||!card)return;
    const period=league.periods[view.season]||league.periods.at(-1);
    view.person=active.dataset.id;view.cardLane=value;
    const profile=state.players.find(p=>p.id===view.person);
    card.innerHTML=playerCard(period,{id:view.person,name:active.querySelector('b').textContent},value,profile,statTab==='pairs',view.cardTab);
    card.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    return;
  }
  if(a==='show-record'){ const list=root.querySelector('.ladder>div').scrollTop;view.person=id;render();root.querySelector('.ladder>div').scrollTop=list;if(innerWidth<961)root.querySelector('.ladder article')?.scrollIntoView({block:'start'});return;}
  if(a==='fold-day'){const set=id===historyToday?closedDays:openedDates;set.has(id)?set.delete(id):set.add(id);render();return;}
  if(a==='clear-day'){day='';render();return;}
  if(a==='clear-query'){recordQuery='';render();return;}
  if(a==='memo'||a==='share-card'){
    const m=requireActiveMatch(state.matches.find(x=>x.id===id));return a==='memo'?editMemo(m):previewShare(m);
  }
  if(a==='free-finish')return generate(false,placementOptions());
  if(a.startsWith('free-'))return updateFree(a.slice(5),id,value);
  if(a==='start-draft'||a==='start-sequential'){baseOptions();invalidate();picks=[];if(a==='start-draft')free=blankDraft();render();document.querySelector('#draft')?.scrollIntoView({block:'center'});return;}
  if(a==='stop-draft'){if(free)invalidate();picks=null;render();return;}
  if(a==='undo-draft'){picks.pop();render();return;}
  if(a==='pick-draft'){draftOptions(activePlayers(),placementOptions(),[...picks,id]);picks.push(id);render();return;}
  if(a==='finish-draft'&&picks?.length===10){generate(false,draftOptions(activePlayers(),placementOptions(),picks));return;}
  if(a==='season-start'||a==='season-end'){
    if(!isAdmin())throw Error('운영자만 시즌을 관리할 수 있어요.');
    const start=a==='season-start',events=state.seasonEvents||[],scope=groupId;
    const name=start?root.querySelector('#season-name').value.trim():'';
    if(start&&!name)throw Error('시즌 이름을 입력해주세요.');
    if(start&&league.periods.some(s=>s.name.replace(/\s/g,'')===name.replace(/\s/g,'')))throw Error('다른 시즌 이름을 입력해주세요.');
    if(!confirm(start?(events.length?'':'시즌 1을 종료하고 ')+name+'을 시작할까요? 이전 기록은 보존돼요.':'현재 시즌을 종료할까요? 다음 시즌까지 점수 변동이 멈춰요.'))return;
    const event={name,at:Date.now(),carry:start?Number(root.querySelector('#carry').value):0};
    if(groupId)await cloud.appendSeason(event,events.length);
    else{state.seasonEvents=[...events,event];persist();}
    if(scope===groupId){invalidate();view={};render();toast(start?'새 시즌을 시작했어요.':'시즌을 종료했어요.');}
    return;
  }
  if(a==='history-view'){historyView=button.dataset.value;render();return;}
  if(a==='stats-view'){statView=button.dataset.value;statSearch='';statPerson='all';render();return;}
  if(a==='stats-person-detail'){statView='playerChampions';statPerson=id;statSearch='';statMinGames=1;render();return;}
  if(a==='match-champions')return showMatchChampions(id,button.dataset.player||null);
  if(a==='score-detail'){
    const m=state.matches.find(m=>m.id===id);
    const r=m&&ranked(m)[index];
    if(r)showModal('개인 활약도',scoreDetail(r));
    return;
  }
  if(a==='scan-match'||a==='edit-match-stats'){
    if(!isAdmin())throw Error('운영자만 경기 결과를 기록할 수 있어요.');
    const base=clone(requireActiveMatch(state.matches.find(m=>m.id===id))),scope=groupId,account=user?.uid;
    openAnalysis(modal,showModal,base,state.players,async patch=>{
      if(scope!==groupId||account!==user?.uid||!isAdmin())throw Error('모임이나 권한이 변경됐어요.');
      const m=requireActiveMatch(state.matches.find(m=>m.id===id));
      if(groupId){
        await cloud.saveAnalysis(id,base,patch);
        if(scope!==groupId||account!==user?.uid||!isAdmin())return;
        // A verified write can finish before the live collection listener fires.
        const current=requireActiveMatch(state.matches.find(item=>item.id===id));
        if(!sameReport(current,patch)){
          if(!sameReport(current,base))throw Error('다른 변경 사항이 있어요. 경기 기록을 다시 열어주세요.');
          state.matches=state.matches.map(item=>item===current?{...current,...patch}:item);
          invalidate();render();
        }
      }else{
        Object.assign(m,patch);invalidate();addActivity('경기 결과 분석 저장');persist();render();
      }
      toast('경기 결과와 개인 활약도를 저장했어요.');
    },scoreContext(state.matches.find(x=>x.id===id)),a==='edit-match-stats');
    return;
  }
  if(a==='match-pick-open'){requireMatchEditor();matchEditor.focusId=button.dataset.player;matchChampionSearch='';renderMatchEditor();return;}
  if(a==='match-pick-back'){requireMatchEditor();matchEditor.focusId=null;renderMatchEditor();return;}
  if(a==='match-pick-select'){requireMatchEditor();if(!championById.has(id))throw new Error('챔피언을 확인해주세요.');matchEditor.picks[matchEditor.focusId]=id;matchEditor.focusId=null;renderMatchEditor();return;}
  if(a==='match-pick-clear'){requireMatchEditor();delete matchEditor.picks[matchEditor.focusId];matchEditor.focusId=null;renderMatchEditor();return;}
  if(a==='save-match-champions')return saveMatchChampions();
  if(a==='rename-account'){showModal('계정 이름 변경',`<form id="account-name-form"><label class="field">계정 이름<input name="name" maxlength="20" value="${escape(user?.displayName||'')}" required autocomplete="nickname"/></label><p class="note">기존 방 이름, 멤버 이름과 스탯은 그대로 유지돼요.</p><div class="inline-error" id="auth-error" role="alert"></div><button class="btn primary wide" type="submit">이름 저장</button></form>`);return;}
  if(a==='pin-group'){await cloud.pinGroup(defaultGroupId===id?null:id);await showGroups();render();toast('첫 화면 설정을 저장했어요.');return;}
  if(a==='delete-tab'){await refreshGroups();deletionSurvivor(myGroups,id);const target=myGroups.find(g=>g.id===id);showModal('이 방 탭을 삭제할까요?',`<p>${escape(target.name)}</p><p class="modal-description">내 방 목록에서 탭을 삭제해요. 방의 멤버, 스탯, 경기 기록과 다른 사람의 방 목록은 유지되며 나중에 복원할 수 있어요.</p>`,btn('취소','groups','ghost')+btn('탭 삭제','confirm-delete-tab','primary',`data-id="${escape(id)}"`));return;}
  if(a==='confirm-delete-tab'){await cloud.deleteTab(id);await refreshGroups();if(groupId===id)await openGroup(firstGroup(myGroups,defaultGroupId));await showGroups();render();toast('내 목록에서 방 탭을 삭제했어요.');return;}
  if(a==='restore-tab'){await cloud.restoreTab(id);await showGroups();render();return;}
  if(a.startsWith('champion-')){readEditor();if(a==='champion-add')editor.signature=addChampion(editor.signature,id);if(a==='champion-remove')editor.signature=editor.signature.filter((_,i)=>i!==index);if(a==='champion-up'&&index>0)[editor.signature[index-1],editor.signature[index]]=[editor.signature[index],editor.signature[index-1]];renderEditor();return;}
  if(a==='confirm-remove-line'){if(editor.stats.length<=1)throw new Error('마지막 라인은 삭제할 수 없어요.');editor.stats=editor.stats.filter(s=>s.lane!==pendingLaneRemoval);editorLane=editor.stats[0].lane;renderEditor();return;}
  if(a==='cancel-remove-line'){renderEditor();return;}
  if(a==='close-modal'){modal.close();editor=null;clearMatchEditor();pendingMatchDeletion=null;return;}
  if(a==='add-player')return showEditor();if(a==='edit-player')return showEditor(state.players.find(p=>p.id===id));if(a==='add-self')return showEditor(null,true);
  if(a==='save-player')return savePlayer();if(a==='archive-player')return archivePlayer(editor.id);if(a==='restore-player')return archivePlayer(id,true);
  if(a.startsWith('editor-')){readEditor();const s=editor.stats.find(s=>s.lane===editorLane);if(a==='editor-tab'){editorLane=button.dataset.lane;addingLane=false;}if(a==='editor-add-line')addingLane=!addingLane;if(a==='editor-add-choice'){editor.stats.push({lane:button.dataset.lane,tier:'골드',division:4,lp:0,preferred:false});editorLane=button.dataset.lane;addingLane=false;}if(a==='editor-remove-line'){if(editor.stats.length<=1)throw new Error('마지막 라인은 삭제할 수 없어요.');pendingLaneRemoval=editorLane;showModal('이 라인 탭을 삭제할까요?',`<p>${laneName(editorLane)} 라인의 티어 입력을 삭제해요. 멤버 저장을 눌러야 반영돼요.</p>`,btn('취소','cancel-remove-line','ghost')+btn('라인 삭제','confirm-remove-line','primary'));return;}if(a==='editor-tier')s.tier=button.dataset.tier;if(a==='editor-division')s.division=Number(button.dataset.division);renderEditor();return;}
  if(a==='toggle-player'){selectionUndo=[];if(selected.has(id))selected.delete(id);else if(selected.size<10)selected.add(id);else throw new Error('참가 멤버는 10명까지 선택할 수 있어요.');invalidate();persist();render();return;}
  if(a==='generate')return generate();if(a==='result'){if(calculating)return;resultIndex=index;selectedSwap=null;arrangementIssue='';arrangementMissingId=null;render();return;}
  if(['select-swap','swap-lane','swap-teams','undo-arrangement','optimize-lanes','cancel-swap'].includes(a)&&calculating)return;
  if(a==='select-swap'){if(!selectedSwap){selectedSwap=id;arrangementIssue='';arrangementMissingId=null;render();}else if(selectedSwap===id){selectedSwap=null;arrangementIssue='';arrangementMissingId=null;render();}else editArrangement(r=>swapAssignments(r,selectedSwap,id,placementOptions()));return;}
  if(a==='cancel-swap'){selectedSwap=null;arrangementIssue='';arrangementMissingId=null;render();return;}
  if(a==='undo-arrangement'){const previous=undoStacks[resultIndex]?.pop();if(previous){results[resultIndex]=previous;selectedSwap=null;arrangementIssue='';arrangementMissingId=null;render();toast('이전 배치로 되돌렸어요.');}return;}
  if(a==='optimize-lanes')return generate(true);
  if(a==='reset-placement'){selectionUndo=[];locks={};teamLocks={};same=[['','']];different=[['','']];invalidate();render();return;}
  if(a==='swap-lane'||a==='swap-teams'){editArrangement(r=>a==='swap-lane'?swapAssignments(r,r.blue[index].player.id,r.red[index].player.id,placementOptions()):swapTeamColors(r,placementOptions()));return;}
  if(a==='copy-result')return copy(resultText(results[resultIndex]));if(a==='confirm-match'){if(calculating)throw new Error('라인 최적화가 끝나면 확정해주세요.');return confirmMatch();}if(a==='set-winner')return saveWinner(id,button.dataset.winner);if(a==='copy-match')return copy(resultText(state.matches.find(m=>m.id===id)));
  if(a==='login')return showLogin();if(a==='logout'){await cloud.logout();modal.close();toast('로그아웃했어요.');return;}if(a==='auth-tab'){authEmail=modal.querySelector('[name="email"]')?.value||authEmail;signup=button.dataset.signup==='true';showLogin();return;}
  if(a==='google-login'){authInProgress=true;try{await cloud.googleLogin();await completeLogin();toast('Google 계정으로 로그인했어요.');}finally{authInProgress=false;}return;}
  if(a==='forgot-password')return showReset();
  if(a==='resend-verification'){await cloud.resendVerification();toast('이메일 확인 메일을 다시 보냈어요.');return;}
  if(a==='toggle-password'){const input=modal.querySelector(`#${button.dataset.target}`),show=input.type==='password';input.type=show?'text':'password';button.textContent=show?'숨기기':'표시';button.setAttribute('aria-pressed',String(show));button.setAttribute('aria-label',show?'비밀번호 숨기기':'비밀번호 표시');return;}
  if(a==='groups')return showGroups();if(a==='open-group')return openGroup(id);if(a==='local-mode'){loadLocal();modal.close();return;}if(a==='retry-cloud')return openGroup(groupId);
  if(a==='invite'){if(!groupId){showGroups();return;}if(!isAdmin())throw new Error('운영자가 초대 링크를 만들 수 있어요.');const code=await cloud.invite();const link=new URL(location.href);link.hash='';link.search=`invite=${code}`;showModal('친구와 함께 내전 준비',`<p class="modal-description">링크를 받은 친구는 로그인 후 모임에 참여할 수 있어요. 초대 코드는 7일 동안 유효해요.</p><label class="field">초대 링크<textarea id="invite-link" rows="3" readonly>${escape(link.toString())}</textarea></label><label class="field">초대 코드<input readonly value="${code}"/></label>`, `<span></span>${btn(`${icon('copy','small')} 링크 복사`,'copy-invite','primary')}`);return;}
  if(a==='copy-invite')return copy(modal.querySelector('#invite-link').value);
  if(a==='claim'){await cloud.claim(id);toast('운영자에게 프로필 연결을 요청했어요.');return;}if(a==='approve-claim'||a==='reject-claim'){await cloud.resolveClaim(claims.find(c=>c.id===id),a==='approve-claim');toast('연결 요청을 처리했어요.');return;}
  if(a==='export')return exportData();if(a==='import')return showImport();if(a==='perform-import')return importData();if(a==='empty-roster'||a==='reset-demo')return confirmLocalReset(a==='empty-roster'?'empty':'demo');
  if(a==='restore-backup'){if(groupId)return;const previous=JSON.parse(localStorage.getItem('teambuild-local-backup')||'null');if(!previous||!Array.isArray(previous.players)||previous.players.some(validatePlayer))throw new Error('복원할 백업이 없어요.');localStorage.setItem('teambuild-local-backup',JSON.stringify(state));resetLobby();state=previous;selected=new Set(state.selected||[]);invalidate();persist();render();toast('이전 체험 데이터를 복원했어요.');return;}
  if(a==='do-local-reset'){if(groupId)return;try{localStorage.setItem('teambuild-local-backup',JSON.stringify(state));}catch{}state=button.dataset.kind==='empty'?{name:'나의 내전 모임',players:[],matches:[],activity:[],selected:[]}:demoState();state.players.forEach(p=>p.archived=false);resetLobby();selected=new Set(state.selected);locks={};teamLocks={};different=[['','']];same=[['','']];invalidate();persist();modal.close();render();toast('명단을 준비했어요.');return;}
}
async function safe(fn,button){if(button?.dataset.busy)return;if(button){button.dataset.busy='true';button.disabled=true;}try{await fn();}catch(error){const msg=friendlyError(error);const inline=modal.querySelector('#auth-error,#editor-error,#import-error,#match-error');if(modal.open&&inline)inline.textContent=msg;else toast(msg);console.error(error.code||error.message);}finally{if(button?.isConnected){button.disabled=false;delete button.dataset.busy;}}}
function friendlyError(error){return authError(error)||(error.code==='permission-denied'?'Firebase에서 요청을 거절했어요. 현재 계정의 모임 권한과 입력 내용을 확인해주세요.':error.message)||'처리하지 못했어요. 다시 시도해주세요.';}
modal.addEventListener('click',event=>{if(event.target.closest('.more-links a'))modal.close();});
document.addEventListener('click',event=>{const b=event.target.closest('button[data-action]');if(!b||b.disabled)return;event.preventDefault();safe(()=>action(b),b);});
modal.addEventListener('change',event=>{
  const t=event.target;
  if(!editor||(!t.matches('[data-choice]')&&t.id!=='lane-active'))return;
  safe(()=>{
    readEditor();
    const [a,b]=choices(editor).map(s=>s.lane);
    if(t.dataset.choice==='0')setChoices(editor,t.value,t.value===b?a:b);
    else if(t.dataset.choice==='1')setChoices(editor,t.value===a?b:a,t.value);
    else setChoices(editor,a,b);
    renderEditor();
  });
});
document.addEventListener('change',event=>{const t=event.target;if(t.dataset.freeLane){safe(()=>{try{updateFree('lane',t.dataset.freeLane,t.value)}catch(e){render();throw e}});return;}if(t.id==='home-period'){homeSeason=t.value;render();return;}if(t.id==='rating-weight'){weight=t.value==='auto'?'auto':Number(t.value);invalidate();render();return;}
  if(t.id==='profile-period'){profilePeriod=t.value;render();return}
  if(t.id==='league-period'){view.season=Number(t.value);render();return;}
  if(t.id==='league-lane'){view.cardLane=t.value;view.lane=t.value;render();return;}
  if(t.id==='book-period'){bookPeriod=t.value;duelIds=[];render();return;}
  if(t.hasAttribute('data-duel')){duelIds=[...root.querySelectorAll('[data-duel]')].map(el=>el.value);render();return;}
  if(t.id==='record-period'){historyPeriod=t.value;statPerson='all';render();return;}
  if(t.id==='record-day'){day=t.value;openedDates.add(day);closedDays.delete(day);render();return;}
  if(t.id==='stats-person'){statPerson=t.value;render();}if(t.id==='stats-min-games'){statMinGames=Number(t.value);render();}if(t.id==='stats-sort'){statSort=t.value;render();}if(t.id==='lobby-sort'){lobbyFilter.order=t.value;render();}
  if(t.name==='balance-mode'){mode=t.value;invalidate();render();}if(t.dataset.lock){selectionUndo=[];locks[t.dataset.lock]=t.value;invalidate();render();}if(t.dataset.teamLock){selectionUndo=[];teamLocks[t.dataset.teamLock]=t.value;invalidate();render();}if(t.dataset.pair){selectionUndo=[];(t.dataset.pair==='same'?same:different)[Number(t.dataset.row)][Number(t.dataset.index)]=t.value;invalidate();render();root.querySelector('.fold')?.setAttribute('open','');}if(t.id==='lane-filter'){laneFilter=t.value;render();}if(t.id==='demo-profile'){profileLane='';demoProfile=t.value;render();}if(t.dataset.memberRole)safe(async()=>{await cloud.setRole(t.dataset.memberRole,t.value);toast('운영 권한을 변경했어요.');});});
document.addEventListener('input',event=>{const t=event.target;if(t.id==='season-search'){
    const query=t.value.trim().toLowerCase();
    for(const row of root.querySelectorAll('.ladder button[data-action="show-record"],button.season-person'))row.hidden=!row.querySelector('b,strong').textContent.toLowerCase().includes(query);
    return;
  }if(t.id==='stats-search'){statSearch=t.value;document.querySelector('#statistics-results').innerHTML=statisticsRows();}if(t.id==='match-champion-search'){matchChampionSearch=t.value;document.querySelector('#match-champion-results').innerHTML=matchChampionResults();}if(t.id==='champion-search'){championSearch=t.value;document.querySelector('#champion-results').innerHTML=championResults();}if(t.id==='team-search'){lobbyFilter.query=t.value;root.querySelector('#lobby-waiting').innerHTML=waitingView(lobbyContext());}if(t.id==='member-search'){search=t.value;document.querySelector('#member-cards').innerHTML=directoryBody();}});
document.addEventListener('submit',event=>{event.preventDefault();const form=event.target,data=new FormData(form),b=form.querySelector('button[type="submit"]')||form.querySelector('button');if(form.id==='auth-form'&&authInProgress)return;safe(async()=>{
  if(form.id==='auth-form'){authEmail=String(data.get('email')).trim();if(signup){const error=validateSignup({displayName:data.get('displayName'),email:authEmail,password:data.get('password'),confirmation:data.get('confirmation')});if(error)throw new Error(error);}authInProgress=true;try{const result=await cloud.emailLogin(authEmail,data.get('password'),signup,data.get('displayName')||'');await completeLogin();toast(signup?(result.verificationSent?'회원가입했어요. 이메일 확인 메일도 보냈어요.':'회원가입했어요. 내 모임에서 이메일 확인 메일을 다시 보낼 수 있어요.'):'로그인했어요.');}finally{authInProgress=false;}}
  if(form.id==='account-name-form'){await cloud.renameAccount(String(data.get('name')));user=cloud.auth.currentUser;render();await showGroups();toast('계정 이름을 저장했어요.');}
  if(form.id==='reset-form'){authEmail=String(data.get('email')).trim();await cloud.resetPassword(authEmail);showModal('메일함을 확인해주세요.',`<p class="modal-description">${resetConfirmation}</p>`,btn('로그인으로 돌아가기','login','primary'));}
  if(form.id==='create-group-form'){const name=data.get('name').trim();if(!name)throw new Error('모임 이름을 입력해주세요.');const id=await cloud.createGroup(name);await refreshGroups();await openGroup(id);toast('새 모임을 만들었어요. 멤버를 추가해주세요.');}
  if(form.id==='join-group-form'){const id=await cloud.joinGroup(data.get('code').trim());await refreshGroups();await openGroup(id);history.replaceState({},'',location.pathname+'#my');route='my';render();toast('모임에 참여했어요. 본인 프로필을 연결해주세요.');}
  if(form.id==='group-name-form'){const name=data.get('name').trim();if(!name)throw new Error('모임 이름을 입력해주세요.');if(!isAdmin())throw new Error('운영자만 모임 이름을 바꿀 수 있어요.');if(groupId)await cloud.rename(name);else{state.name=name;addActivity('모임 이름 변경');persist();render();}toast('모임 이름을 저장했어요.');}
},b);});
window.addEventListener('hashchange',()=>{if(route==='history'&&location.hash!=='#history'){openedDates.clear();closedDays.clear();expandedMatches.clear();}route=location.hash.slice(1)||'home';modal.querySelector('.more-links')&&modal.close();search='';render();window.scrollTo({top:0});if(route==='history'&&openedDates.size)root.querySelector('.history-toggle[aria-expanded="true"]')?.scrollIntoView({block:'nearest'});});
// Keep a long-running match log aligned with the Korean calendar day.
function checkHistoryDate(){
  if(route==='history'&&!document.hidden&&!modal.open&&dayKey(Date.now())!==historyToday)render();
}
document.addEventListener('visibilitychange',checkHistoryDate);
setInterval(checkHistoryDate,30000);
window.addEventListener('storage',e=>{if(e.key===STORE&&!groupId){loadLocal();toast('다른 탭에서 바뀐 명단을 반영했어요.');}});
modal.addEventListener('click',e=>{if(e.target===modal){const b=modal.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)modal.close();}});
render();
cloud.init().then(available=>{authReady=true;cloudAvailable=available;render();if(new URL(location.href).searchParams.has('invite')){if(available)user?showGroups():showLogin();else toast('초대에 참여하려면 Firebase 연결이 필요해요.');}}).catch(error=>{authReady=true;cloudError='Firebase 초기화에 실패했어요. 현재는 기기 저장 모드로 사용할 수 있어요.';render();console.error(error.message);});
