import {champions,championVersion} from './data/champions.js';
export {champions,championVersion};
export const championById=new Map(champions.map(c=>[c.id,c]));
export function validateMost3(ids) {
  if(ids===undefined)return null;
  if(!Array.isArray(ids)||ids.length>3)return '모스트 챔피언은 최대 3명까지 선택해주세요.';
  if(new Set(ids).size!==ids.length)return '같은 챔피언은 한 번만 선택할 수 있어요.';
  if(ids.some(id=>!championById.has(id)))return '목록에서 챔피언을 선택해주세요.';
  return null;
}
export function addChampion(ids,id) {
  const next=[...(ids||[]),id],error=validateMost3(next);
  if(error)throw new Error(error);
  return next;
}
export const searchChampions=query=>champions.filter(c=>(c.name+c.id).toLowerCase().replaceAll(' ','').includes(query.toLowerCase().replaceAll(' ','')));
export const championImage=id=>{const c=championById.get(id);return c?`https://ddragon.leagueoflegends.com/cdn/${championVersion}/img/champion/${c.image}`:'';};

// Existing most3 values were manually selected. They remain signatures, never play records.
export const signatureChampions=player=>player.signature??player.most3??[];
export const validateSignature=ids=>validateMost3(ids)?.replace('모스트 챔피언','시그니쳐 챔피언')||null;
