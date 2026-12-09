import { buildTeams } from './domain.js';
self.onmessage = ({data}) => {
  try { self.postMessage(buildTeams(data.players, data.options)); }
  catch { self.postMessage({error:'편성 중 문제가 생겼어요. 멤버 정보를 확인해주세요.', results:[]}); }
};
