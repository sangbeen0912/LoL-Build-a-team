export function visibleGroups(groups,defaultId=null) {
  return groups.filter(g=>!g.hidden).sort((a,b)=>Number(b.id===defaultId)-Number(a.id===defaultId)||a.joinedAt-b.joinedAt||a.id.localeCompare(b.id));
}
export function firstGroup(groups,defaultId,lastId) {
  const visible=visibleGroups(groups,defaultId);
  return visible.find(g=>g.id===defaultId)?.id || visible.find(g=>g.id===lastId)?.id || visible[0]?.id || null;
}
export function deletionSurvivor(groups,id) {
  const visible=visibleGroups(groups);
  if(!visible.some(g=>g.id===id))throw new Error('이미 삭제한 탭이에요.');
  const survivor=visible.find(g=>g.id!==id);
  if(!survivor)throw new Error('마지막 방 탭은 삭제할 수 없어요.');
  return survivor.id;
}
