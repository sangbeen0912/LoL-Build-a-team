import {validateMost3,validateSignature} from './champions.js';
export const LANES = [
  { id:'top', name:'탑', short:'TOP', icon:'top' },
  { id:'jungle', name:'정글', short:'JGL', icon:'jungle' },
  { id:'mid', name:'미드', short:'MID', icon:'mid' },
  { id:'adc', name:'원딜', short:'BOT', icon:'adc' },
  { id:'support', name:'서포터', short:'SUP', icon:'support' }
];
export const TIERS = ['아이언','브론즈','실버','골드','플래티넘','에메랄드','다이아몬드','마스터','그랜드마스터','챌린저'];
export const tierKey = tier => ['iron','bronze','silver','gold','platinum','emerald','diamond','master','grandmaster','challenger'][TIERS.indexOf(tier)] || 'silver';
export const laneName = id => LANES.find(l => l.id === id)?.name || id;
export function tierLabel(stat) { return `${stat.tier} ${TIERS.indexOf(stat.tier) >= 7 ? `${Number(stat.lp || 0)} LP` : stat.division}`; }
export function points(stat) {
  if(Number.isFinite(stat.adjusted))return stat.adjusted;
  const rank = TIERS.indexOf(stat.tier);
  return rank < 7 ? rank * 400 + (5 - Number(stat.division)) * 100 : 3000 + (rank - 7) * 300 + Number(stat.lp || 0) * .5;
}
export function validatePlayer(player) {
  if(player.aliases!==undefined&&(!Array.isArray(player.aliases)||player.aliases.length>5||player.aliases.some(s=>typeof s!=='string'||!s.trim()||s.length>32)))return '인게임 닉네임을 확인해주세요.';
  const mostError=validateMost3(player.most3)||validateSignature(player.signature);if(mostError)return mostError;
  if (!player.name?.trim() || player.name.trim().length > 30) return '이름은 1~30자로 입력해주세요.';
  if (!Array.isArray(player.stats) || !player.stats.length || player.stats.length > 5) return '라인을 1개 이상 등록해주세요.';
  if (new Set(player.stats.map(s => s.lane)).size !== player.stats.length) return '같은 라인은 한 번만 등록할 수 있어요.';
  for (const stat of player.stats) {
    if(stat.disabled!==undefined&&typeof stat.disabled!=='boolean')return '라인 활성화 상태를 확인해주세요.';
    if (!LANES.some(l => l.id === stat.lane) || !TIERS.includes(stat.tier)) return '라인과 티어를 확인해주세요.';
    if (TIERS.indexOf(stat.tier) < 7 && ![1,2,3,4].includes(Number(stat.division))) return '세부 티어는 1~4로 입력해주세요.';
    if (TIERS.indexOf(stat.tier) >= 7 && (!Number.isFinite(Number(stat.lp)) || Number(stat.lp) < 0 || Number(stat.lp) > 3000)) return 'LP는 0~3000으로 입력해주세요.';
  }
  return null;
}
import {available,estimate,laneCounts,modes,roleFor} from './lane-queue.js';
import {solveQueue} from './queue-solver.js';
export function laneStat(player,lane,options={}){
  if(!Object.hasOwn(modes,options.mode))return player.stats.find(s=>s.lane===lane);
  if(!available(player,lane,options.mode))return;
  const stat=player.stats.find(s=>s.lane===lane)||options.estimates?.[player.id]?.[lane]||
    estimate(player,lane,LANES,TIERS,points);
  if(stat)return {...stat,assignment:roleFor(player,lane)};
}
export function laneStats(player,options){
  return LANES.map(l=>laneStat(player,l.id,options)).filter(s=>s&&!s.disabled);
}
import {teamBonus} from './rating-model.js';

export function summarize(blue, red, mode = 'balance', synergy) {
  const blueBonus=teamBonus(synergy,blue),redBonus=teamBonus(synergy,red);
  const blueTotal = blueBonus + blue.reduce((sum, p) => sum + points(p.stat), 0);
  const redTotal = redBonus + red.reduce((sum, p) => sum + points(p.stat), 0);
  const gaps = blue.map((p, i) => Math.abs(points(p.stat) - points(red[i].stat)));
  const preferencePenalty = [...blue,...red].filter(p => p.stat.assignment?p.stat.assignment!=='primary':!p.stat.preferred).length;
  return { blueTotal, redTotal, ...(blue[0]?.stat.assignment?laneCounts(blue,red):{}), ...(synergy?.length?{blueBonus,redBonus}:{}), totalGap:Math.abs(blueTotal-redTotal), laneGap:gaps.reduce((a,b)=>a+b,0)/5, maxGap:Math.max(...gaps), preferenceCount:10-preferencePenalty,
    score:Math.abs(blueTotal-redTotal)*3 + gaps.reduce((a,b)=>a+b,0)*.45 + Math.max(...gaps)*.25 + preferencePenalty*(mode === 'preference' ? 600 : 50) };
}
// Compare draft recommendations lexicographically; historical metrics stay intact.
export function compareTeamMetrics(a, b, mode = 'balance') {
  const totalDifference=a.totalGap-b.totalGap;
  if(totalDifference)return totalDifference;
  const preferenceDifference=b.preferenceCount-a.preferenceCount;
  if(mode==='preference'&&preferenceDifference)return preferenceDifference;
  return a.laneGap-b.laneGap || a.maxGap-b.maxGap || preferenceDifference;
}
export function buildTeams(players, options = {}) {
  options={mode:'ranked',...options};
  if (players.length !== 10) return { error:'팀 편성에는 정확히 10명이 필요해요.', results:[] };
  if (new Set(players.map(p=>p.id)).size !== 10 || players.some(p => validatePlayer(p))) return { error:'멤버 정보를 확인해주세요.', results:[] };
  const optionError = placementOptionsError(players, options);
  if (optionError) return {error:optionError, results:[]};
  const locks = options.locks || {}, teamLocks = options.teamLocks || {};
  const hasTeamLocks = players.some(p=>teamLocks[p.id]);
  const candidates = LANES.map(lane => players.flatMap((player, index) => {
    const stat = laneStat(player,lane.id,options);
    return stat && !stat.disabled && (!locks[player.id] || locks[player.id] === lane.id) ? [{ index, player, stat, lane:lane.id }] : [];
  }));
  const shortage = LANES.filter((_, i)=>candidates[i].length < 2);
  if (shortage.length) return { error:`${shortage.map(l=>l.name).join(', ')} 가능한 멤버가 부족해요. 각 라인에 2명 이상 필요해요.`, results:[] };
  if(Object.hasOwn(modes,options.mode))return solveQueue(players,candidates,options,points,summarize);
  const order = [0,1,2,3,4].sort((a,b)=>candidates[a].length-candidates[b].length);
  const blue = Array(5), red = Array(5), best = [];
  const different = options.different || [];
  const same = options.same || [];
  let visited = 0;
  function recurse(depth, used, blueMask, redMask) {
    if (depth === 5) {
      for (const [first, second] of different) {
        const a = players.findIndex(p=>p.id === first), b = players.findIndex(p=>p.id === second);
        if (a >= 0 && b >= 0 && Boolean(blueMask & (1<<a)) === Boolean(blueMask & (1<<b))) return;
      }
      for (const [first, second] of same) {
        const a = players.findIndex(p=>p.id === first), b = players.findIndex(p=>p.id === second);
        if (a >= 0 && b >= 0 && Boolean(blueMask & (1<<a)) !== Boolean(blueMask & (1<<b))) return;
      }
      visited++;
      const metrics = summarize(blue, red, options.mode, options.synergy);
      if (best.length === 3 && compareTeamMetrics(metrics,best[2].metrics,options.mode) >= 0) return;
      const key = hasTeamLocks ? blueMask : Math.min(blueMask,redMask);
      const existing = best.findIndex(r=>r.key === key);
      if (existing >= 0) { if (compareTeamMetrics(best[existing].metrics,metrics,options.mode) <= 0) return; best.splice(existing,1); }
      best.push({ key, blue:blue.map(p=>({...p})), red:red.map(p=>({...p})), metrics });
      best.sort((a,b)=>compareTeamMetrics(a.metrics,b.metrics,options.mode)); best.splice(3);
      return;
    }
    const lane = order[depth];
    for (const a of candidates[lane]) {
      if (used & (1<<a.index) || teamLocks[a.player.id] === 'red') continue;
      for (const b of candidates[lane]) {
        if (a.index === b.index || used & (1<<b.index) || teamLocks[b.player.id] === 'blue' || (!hasTeamLocks && depth === 0 && a.index > b.index)) continue;
        blue[lane] = a; red[lane] = b;
        recurse(depth+1,used | (1<<a.index) | (1<<b.index),blueMask | (1<<a.index),redMask | (1<<b.index));
        if(options.firstOnly && best.length)return;
      }
    }
  }
  recurse(0,0,0,0);
  return { results:best, visited, error:best.length ? null : '등록한 라인과 팀·라인 고정, 같은 팀·다른 팀 조건을 동시에 만족하는 조합이 없어요. 라인을 추가하거나 고정 조건을 풀어주세요.' };
}
export function demoState() {
  const specs = [
    ['탑은묵직하게','top', '에메랄드',2,'jungle','플래티넘',1],
    ['정글의온도','jungle','다이아몬드',4,'top','에메랄드',3],
    ['미드산책','mid','에메랄드',1,'adc','플래티넘',2],
    ['카이팅연습중','adc','플래티넘',1,'support','골드',1],
    ['와드의요정','support','에메랄드',3,'mid','골드',2],
    ['오늘도탑','top','에메랄드',3,'support','플래티넘',3],
    ['바위게친구','jungle','에메랄드',1,'mid','플래티넘',1],
    ['미드한잔','mid','다이아몬드',4,'top','플래티넘',1],
    ['막타장인','adc','에메랄드',4,'jungle','골드',1],
    ['서폿의품격','support','플래티넘',1,'adc','플래티넘',3],
    ['협곡의밤','top','골드',1,'mid','플래티넘',4],
    ['포탑아래휴식','support','골드',2,'jungle','골드',3]
  ];
  return { name:'우리들의 협곡', players:specs.map((s,i)=>({id:`demo-${i+1}`,name:s[0],ownerUid:null,updatedAt:Date.now(),stats:[{lane:s[1],tier:s[2],division:s[3],lp:0,preferred:true},{lane:s[4],tier:s[5],division:s[6],lp:0,preferred:false}]})), matches:[], activity:[], selected:specs.slice(0,10).map((_,i)=>`demo-${i+1}`) };
}

// Draft arrangements only. Confirmed match snapshots are never edited here.
export function placementOptionsError(players, options = {}) {
  const {locks={},teamLocks={},same=[],different=[]}=options;
  const byId=new Map(players.map(p=>[p.id,p]));
  for(const p of players){
    if(p.stats.every(s=>s.disabled))return p.name+'의 활성 라인이 없어요. 한 라인 이상 활성화해주세요.';
    if(locks[p.id]&&p.stats.some(s=>s.disabled&&s.lane===locks[p.id]))return p.name+'의 '+laneName(locks[p.id])+' 라인이 비활성 상태예요. 고정을 풀거나 라인을 활성화해주세요.';
    if(locks[p.id]&&(!LANES.some(l=>l.id===locks[p.id])||!available(p,locks[p.id],options.mode)))
      return p.name+'의 '+laneName(locks[p.id])+(options.mode==='strict'?' 라인이 주·부라인이 아니에요. 고정을 풀어주세요.':' 티어가 미등록이에요. 라인·티어를 등록하거나 고정을 해제해주세요.');
    if(teamLocks[p.id]&&!['blue','red'].includes(teamLocks[p.id]))return p.name+'의 팀 고정을 확인해주세요.';
  }
  for(const lane of LANES){const fixed=players.filter(p=>locks[p.id]===lane.id);if(fixed.length>2)return lane.name+'에 세 명 이상 고정됐어요. 양 팀에 한 명씩 배치할 수 있도록 고정을 풀어주세요.';}
  for(const color of ['blue','red']){
    const fixed=players.filter(p=>teamLocks[p.id]===color);
    const label=color==='blue'?'블루':'레드';
    if(fixed.length>5)return label+' 팀에 6명 이상 고정할 수 없어요.';
    for(const lane of LANES){const ps=fixed.filter(p=>locks[p.id]===lane.id);if(ps.length>1)return label+' '+lane.name+'에 '+ps.map(p=>p.name).join(', ')+'이 중복 고정됐어요. 한 명의 고정을 풀어주세요.';}
  }
  for(const [pairs,wantSame] of [[same,true],[different,false]]){
    if(!Array.isArray(pairs)||pairs.length>5)return '같은 팀·다른 팀 조건은 각각 최대 5쌍까지 설정할 수 있어요.';
    for(const pair of pairs){
      if(!Array.isArray(pair)||pair.length!==2||pair[0]===pair[1]||pair.some(id=>!byId.has(id)))return '팀 조건에는 참가 중인 서로 다른 두 멤버를 선택해주세요.';
      const [a,b]=pair.map(id=>teamLocks[id]);
      if(a&&b&&((a===b)!==wantSame))return pair.map(id=>byId.get(id).name).join(', ')+'의 팀 고정과 '+(wantSame?'같은 팀':'다른 팀')+' 조건이 충돌해요.';
    }
  }
  return null;
}

export function arrangementError(result, options = {}) {
  if(!result||!['blue','red'].every(c=>Array.isArray(result[c])&&result[c].length===5))return '각 팀에 다섯 명이 필요해요.';
  const entries=[...result.blue,...result.red];
  if(entries.some(p=>!p?.player?.id)||new Set(entries.map(p=>p.player.id)).size!==10)return '각 멤버는 한 자리에만 배치할 수 있어요.';
  const optionError=placementOptionsError(entries.map(p=>p.player),options);if(optionError)return optionError;
  for(const color of ['blue','red'])for(const [i,entry] of result[color].entries()){
    const p=entry.player,lane=LANES[i].id;
    if(p.stats.some(s=>s.lane===lane&&s.disabled))return p.name+'의 '+laneName(lane)+' 라인은 비활성 상태예요.';
    if(options.mode==='strict'&&roleFor(p,lane)==='fill')return p.name+'의 '+laneName(lane)+' 라인은 주·부라인이 아니에요.';
    if(!available(p,lane,options.mode)&&!(!options.mode&&entry.stat?.estimated))return p.name+'의 '+laneName(lane)+' 티어가 미등록이에요. 멤버 정보에서 라인·티어를 등록해주세요.';
    if(entry.lane!==lane||entry.stat?.lane!==lane)return p.name+'의 배치 라인과 티어를 확인해주세요.';
    if(options.locks?.[p.id]&&options.locks[p.id]!==lane)return p.name+'님은 '+laneName(options.locks[p.id])+' 고정이에요. 고정을 해제한 뒤 교환해주세요.';
    if(options.teamLocks?.[p.id]&&options.teamLocks[p.id]!==color)return p.name+'님은 '+(options.teamLocks[p.id]==='blue'?'블루':'레드')+' 팀 고정이에요. 고정을 해제한 뒤 교환해주세요.';
  }
  for(const [pairs,wantSame] of [[options.same||[],true],[options.different||[],false]])for(const [a,b] of pairs){
    const onBlue=id=>result.blue.some(p=>p.player.id===id);
    if((onBlue(a)===onBlue(b))!==wantSame)return entries.filter(p=>[a,b].includes(p.player.id)).map(p=>p.player.name).join(', ')+'의 '+(wantSame?'같은 팀':'다른 팀')+' 조건과 맞지 않는 교환이에요.';
  }
  return null;
}

function checkedArrangement(result, options) {
  const next={...result,blue:[],red:[]};
  for(const color of ['blue','red'])next[color]=result[color].map((entry,i)=>{
    const lane=LANES[i].id,stat=laneStat(entry.player,lane,options);
    if(!stat&&entry.player.stats.some(s=>s.lane===lane&&s.disabled))throw Error(entry.player.name+'의 '+laneName(lane)+' 라인은 비활성 상태예요.');
    if(!stat&&options.mode==='strict')throw Error(entry.player.name+'의 주·부라인으로만 교환할 수 있어요.');
    if(!stat){const error=new Error(entry.player.name+'의 '+laneName(lane)+' 티어가 미등록이에요. 멤버 정보에서 라인·티어를 등록해주세요.');error.playerId=entry.player.id;throw error;}
    return {...entry,lane,stat};
  });
  const error=arrangementError(next,options);if(error)throw new Error(error);
  next.metrics=summarize(next.blue,next.red,options.mode,options.synergy);
  delete next.key; // Search-only partition key does not describe an edited draft.
  return next;
}

export function swapAssignments(result, firstId, secondId, options = {}) {
  if(!firstId||firstId===secondId)throw new Error('교환할 서로 다른 두 멤버를 선택해주세요.');
  const next={...result,blue:[...result.blue],red:[...result.red]};
  const locate=id=>['blue','red'].flatMap(c=>next[c].map((p,i)=>p.player.id===id?{c,i}:null)).find(Boolean);
  const a=locate(firstId),b=locate(secondId);if(!a||!b)throw new Error('현재 조합의 멤버를 다시 선택해주세요.');
  [next[a.c][a.i],next[b.c][b.i]]=[next[b.c][b.i],next[a.c][a.i]];
  return checkedArrangement(next,options);
}

export function swapTeamColors(result, options = {}) {
  return checkedArrangement({...result,blue:result.red,red:result.blue},options);
}

export function optimizeTeamLanes(result, options = {}) {
  const error=arrangementError(result,options);if(error)throw new Error(error);
  const teamLocks=Object.fromEntries(['blue','red'].flatMap(c=>result[c].map(e=>[e.player.id,c])));
  const built=buildTeams([...result.blue,...result.red].map(e=>e.player),{...options,teamLocks});
  if(built.error)throw new Error(built.error);
  return checkedArrangement(built.results[0],options);
}
