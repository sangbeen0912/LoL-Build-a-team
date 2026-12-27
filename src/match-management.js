import {LANES,validatePlayer,summarize,laneStat} from './domain.js';
import {requireActiveMatch,isDeletedMatch} from './match-stats.js';
const clone=value=>JSON.parse(JSON.stringify(value));

export function requireDeletedMatch(match) {
  if(!match)throw new Error('경기 기록을 찾지 못했어요. 이미 영구 삭제됐을 수 있어요.');
  if(!isDeletedMatch(match))throw new Error('삭제한 기록만 영구 삭제할 수 있어요. 복원된 경기는 먼저 다시 삭제해주세요.');
  return match;
}

export function createRematchDraft(match, roster, mode='balance',synergy,estimates) {
  requireActiveMatch(match);
  if(!['blue','red'].every(c=>Array.isArray(match[c])&&match[c].length===5))throw new Error('기존 경기 참가자 정보를 확인해주세요.');
  const snapshots=[...match.blue,...match.red];
  if(snapshots.some(e=>!e?.player?.id)||new Set(snapshots.map(e=>e.player.id)).size!==10)throw new Error('기존 경기 참가자 정보를 확인해주세요.');
  const players=new Map(roster.map(p=>[p.id,p])),issues=[];
  const draft={blue:[],red:[],result:null,championPicks:{},rematch:true};
  for(const color of ['blue','red'])draft[color]=match[color].map((entry,i)=>{
    const player=players.get(entry.player.id),lane=LANES[i].id;
    if(!player||player.archived){issues.push((player?.name||entry.player.name)+'은 명단에 없거나 보관된 멤버예요. 멤버를 복원해주세요.');return null;}
    if(validatePlayer(player)){issues.push(player.name+'의 멤버 정보를 먼저 확인해주세요.');return null;}
    const stat=laneStat(player,lane,{mode,estimates});
    if(player.stats.some(s=>s.lane===lane&&s.disabled)){issues.push(player.name+'의 '+LANES[i].name+' 라인이 비활성 상태예요. 다시 활성화한 뒤 재편성해주세요.');return null;}
    if(!stat&&mode==='strict'){issues.push(player.name+'의 '+LANES[i].name+'은 주·부라인이 아니에요. 자동 배정을 허용해주세요.');return null;}
    if(!stat){issues.push(player.name+'의 '+LANES[i].name+' 라인·티어를 먼저 등록해주세요.');return null;}
    return {player:clone(player),stat:clone(stat),lane,index:roster.findIndex(p=>p.id===player.id)};
  });
  if(issues.length)throw new Error(issues.join(' · '));
  draft.metrics=summarize(draft.blue,draft.red,mode,synergy);
  return draft;
}

export function createPendingMatch(draft,{id,createdAt,mode='balance',synergy}) {
  // Deliberately copy only participants. A rematch never inherits results or picks.
  const blue=clone(draft.blue),red=clone(draft.red);
  return {id,blue,red,metrics:{...summarize(blue,red,mode,synergy),ratingVersion:2},createdAt,result:null,championPicks:{},mode};
}
