import {championById} from './champions.js';

// Old match documents omit deleted and stay active without a migration.
export const isDeletedMatch=match=>match?.deleted===true;
export function requireActiveMatch(match) {
  if(!match)throw new Error('경기 기록을 찾지 못했어요.');
  if(isDeletedMatch(match))throw new Error('삭제된 경기예요. 삭제한 기록에서 복원한 뒤 수정해주세요.');
  return match;
}
export function matchEntries(match) {
  return ['blue','red'].flatMap(team=>(Array.isArray(match?.[team])?match[team]:[]).filter(entry=>typeof entry?.player?.id==='string'&&entry.player.id.length).map(entry=>({...entry,team})));
}
// Firestore maps have no meaningful key order. Only changes to report fields conflict.
export function sameReport(a,b){
  const left=a.championPicks??{},right=b.championPicks??{};
  return a.result===b.result&&a.analysis===b.analysis&&
    Object.keys(left).length===Object.keys(right).length&&
    Object.keys(left).every(id=>Object.hasOwn(right,id)&&left[id]===right[id]);
}
export function validateChampionPicks(match,picks) {
  const entries=matchEntries(match),ids=entries.map(entry=>entry.player.id);
  if(entries.length!==10||new Set(ids).size!==10)return '경기 참가자 정보를 확인해주세요.';
  if(!picks||typeof picks!=='object'||Array.isArray(picks)||Object.keys(picks).length>10)return '경기 챔피언 기록 형식이 올바르지 않아요.';
  for(const [id,champion]of Object.entries(picks)) {
    if(!ids.includes(id))return '이 경기에 참가한 멤버의 챔피언만 기록할 수 있어요.';
    if(!championById.has(champion))return '목록에서 실제 플레이한 챔피언을 선택해주세요.';
  }
  return null;
}
// Merge only edited slots. Concurrent changes to other people remain untouched.
export function mergeChampionPicks(current={},base={},draft={}) {
  const next={...current};
  for(const id of new Set([...Object.keys(base),...Object.keys(draft)])) {
    if(base[id]===draft[id])continue;
    if(current[id]!==base[id]&&current[id]!==draft[id])throw new Error('다른 운영자가 같은 멤버의 챔피언을 수정했어요. 창을 다시 열어 확인해주세요.');
    if(Object.hasOwn(draft,id))next[id]=draft[id];else delete next[id];
  }
  return next;
}
const row=values=>({...values,games:0,wins:0,losses:0,winRate:0});
function record(map,key,values,won) {
  if(!map.has(key))map.set(key,row(values));
  const value=map.get(key);value.games++;value[won?'wins':'losses']++;
  value.winRate=Math.round(value.wins/value.games*1000)/10;
}
export function buildMatchStats(matches=[],roster=[]) {
  const players=new Map(),champions=new Map(),playerChampions=new Map();
  const names=new Map(),current=new Map(roster.map(p=>[p.id,p]));
  // Latest snapshot supplies a fallback name for members no longer in the roster.
  const ordered=matches.filter(match=>!isDeletedMatch(match)).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
  for(const match of ordered)for(const entry of matchEntries(match))names.set(entry.player.id,entry.player.name);
  let completedMatches=0,championGames=0,participantGames=0;
  for(const match of ordered) {
    if(!['blue','red'].includes(match.result))continue;
    const entries=matchEntries(match);
    if(entries.length!==10||new Set(entries.map(e=>e.player.id)).size!==10)continue;
    completedMatches++;
    for(const entry of entries) {
      const id=entry.player.id,profile=current.get(id),name=profile?.name||names.get(id)||'이름 미등록',won=entry.team===match.result;
      const person={playerId:id,name,archived:!!profile?.archived};
      record(players,id,person,won);participantGames++;
      const championId=match.championPicks?.[id];
      if(!championById.has(championId))continue;
      const champion={championId,championName:championById.get(championId).name};
      record(champions,championId,champion,won);
      record(playerChampions,JSON.stringify([id,championId]),{...person,...champion},won);
      championGames++;
    }
  }
  return {players:[...players.values()],champions:[...champions.values()],playerChampions:[...playerChampions.values()],completedMatches,championGames,participantGames};
}

export function mostPlayedChampions(stats,playerId){return stats.playerChampions.filter(r=>r.playerId===playerId).sort((a,b)=>b.games-a.games||b.wins-a.wins||a.championName.localeCompare(b.championName,'ko')).slice(0,3);}
