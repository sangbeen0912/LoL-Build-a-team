// Estimates use pre-match totals only. They are heuristics, not calibrated betting odds.
export function chance(gap){
  return .5+.4*Math.tanh(gap/1000);
}
export function trend(samples){
  if(samples.length<5)return 0;
  const mean=samples.reduce((s,x)=>s+x,0)/samples.length;
  if(Math.abs(mean)<.2)return 0;
  return Math.sign(mean)*Math.min(5,Math.round(Math.abs(mean)*10));
}
export function laneAdjustment(gap){
  return Math.sign(gap)*Math.round(7*Math.tanh(Math.abs(gap)/500))||0;
}

// Positional pair keys distinguish e.g. a top/jungle duo from the same two in bot lane.
export const links=[[0,1],[1,2],[3,4]];
export function trackDuos(log,team,residual){
  for(const [a,b] of links){
    const first=team[a].id,second=team[b].id;
    if(!log[a])log[a]=new Map();
    if(!log[a].has(first))log[a].set(first,new Map());
    const pairs=log[a].get(first);
    const pair=pairs.get(second)||{games:0,residual:0,bonus:0};
    pair.games++;
    pair.residual+=residual;
    if(pair.games>=5){
      const value=200*pair.residual/(pair.games+8);
      pair.bonus=Math.sign(value)*Math.min(60,Math.round(Math.abs(value)))||0;
    }
    pairs.set(second,pair);
  }
}
export function pairInfo(log,team,a,b){
  return log?.[a]?.get(team[a].player.id)?.get(team[b].player.id);
}
export function teamBonus(log,team){
  if(!log?.length)return 0;
  return (pairInfo(log,team,0,1)?.bonus||0)+(pairInfo(log,team,1,2)?.bonus||0)+(pairInfo(log,team,3,4)?.bonus||0);
}
