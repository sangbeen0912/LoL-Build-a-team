// Estimates use pre-match totals only. They are heuristics, not calibrated betting odds.
export function chance(gap){
  return .5+.4*Math.tanh(gap/1000);
}
export const confidenceCarry=25;
export const minChange=20,maxChange=75,maxTrend=10;

// Score magnitudes are bounded after all adjustments, symmetrically for both sides.
export function boundedChange(won,total){
  const sign=won?1:-1;
  return sign*Math.min(maxChange,Math.max(minChange,sign*total));
}
export function trend(samples){
  if(samples.length<5)return 0;
  const mean=samples.reduce((s,x)=>s+x,0)/samples.length;
  // A 20 percentage-point deviation gives 4 points, 50 or more gives 10.
  if(Math.abs(mean)+1e-12<.2)return 0;
  return Math.sign(mean)*Math.min(maxTrend,Math.round(Math.abs(mean)*20));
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
