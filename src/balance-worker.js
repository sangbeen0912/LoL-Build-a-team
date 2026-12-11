import { buildTeams, optimizeTeamLanes } from './domain.js';
self.onmessage = ({data}) => {
  try {
    self.postMessage(data.operation === 'optimize-lanes'
      ? {results:[optimizeTeamLanes(data.result, data.options)],error:null}
      : buildTeams(data.players, data.options));
  } catch (error) {
    self.postMessage({error:error.message || '편성 중 문제가 생겼어요. 멤버 정보를 확인해주세요.', results:[]});
  }
};
