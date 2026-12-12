export const MAX_TEAM_PAIRS=5;

export function readTeamPairs(rows,playerIds,label) {
  if(!Array.isArray(rows)||rows.length>MAX_TEAM_PAIRS)throw new Error(label+' 조건은 최대 5쌍까지 추가할 수 있어요.');
  const ids=new Set(playerIds),pairs=[];
  for(const [index,pair] of rows.entries()){
    if(!Array.isArray(pair)||pair.length!==2)throw new Error(label+' 조건 형식을 확인해주세요.');
    const [first,second]=pair;
    if(!first&&!second)continue;
    const prefix=label+' 조건 '+(index+1)+': ';
    if(!first||!second)throw new Error(prefix+'멤버를 두 명 모두 선택하거나 이 조건을 삭제해주세요.');
    if(first===second)throw new Error(prefix+'서로 다른 두 멤버를 선택해주세요.');
    if(!ids.has(first)||!ids.has(second))throw new Error(prefix+'참가 중인 멤버만 선택할 수 있어요.');
    pairs.push([first,second]);
  }
  return pairs;
}

export function pruneTeamPairs(rows,playerIds) {
  const ids=new Set(playerIds);
  return rows.map(pair=>pair.some(id=>id&&!ids.has(id))?['','']:[...pair]);
}
