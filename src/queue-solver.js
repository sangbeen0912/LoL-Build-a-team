import {teamBonus} from './rating-model.js';

// Enumerate distinct teams, keeping only combinations with the fewest forced fills.
// Calculate the best unconstrained fill count for each remaining player mask first.
export function solveQueue(players,candidates,options,points,summarize){
  const {mode,teamLocks={},same=[],different=[],synergy,protection={}}=options;
  const fixed=players.some(p=>teamLocks[p.id]);
  const bit=id=>1<<players.findIndex(p=>p.id===id);
  const pairs=[...same.map(([a,b])=>[bit(a),bit(b),true]),...different.map(([a,b])=>[bit(a),bit(b),false])];
  const allowed=Array.from({length:1024},(_,mask)=>pairs.every(([a,b,match])=>
    (Boolean(mask&a)===Boolean(mask&b))===match));
  const lanes=candidates.map((list,lane)=>{
    const choices=[];
    for(const a of list)for(const b of list){
      if(a===b||teamLocks[a.player.id]==='red'||teamLocks[b.player.id]==='blue')continue;
      const x=points(a.stat),y=points(b.stat);
      const pair={a,b,lane,blue:1<<a.index,red:1<<b.index,x,y,gap:Math.abs(x-y),
        fill:0,main:0,again:0,recent:0,restore:0,unknown:0,side:0};
      pair.used=pair.blue|pair.red;
      for(const e of [a,b]){
        const history=protection[e.player.id];
        if(e.stat.assignment==='fill'){
          pair.fill++;pair.side+=e===a?1:-1;
          if(history?.previous)pair.again++;
          pair.recent+=history?.recent||0;
          if(e.stat.estimated)pair.unknown++;
        }else if(e.stat.assignment==='primary'){
          pair.main++;if(history?.previous)pair.restore++;
        }
      }
      choices.push(pair);
    }
    return choices.sort((a,b)=>a.fill-b.fill||a.again-b.again||b.main-a.main);
  }).sort((a,b)=>a.length-b.length);
  const memo=new Map();
  function minimum(depth,used){
    if(depth===5)return 0;
    if(memo.has(used))return memo.get(used);
    let n=11;
    for(const p of lanes[depth]){
      if(p.used&used)continue;
      n=Math.min(n,p.fill+minimum(depth+1,used|p.used));
      if(!n)break;
    }
    memo.set(used,n);return n;
  }
  const blue=Array(5),red=Array(5),best=[];
  let limit=10,visited=0;
  const compare=(a,b)=>{
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];
    return 0;
  };
  function search(depth,used,mask,diff,gaps,worst,fill,side,main,again,recent,restore,unknown){
    if(fill+minimum(depth,used)>limit)return;
    if(depth===5){
      if(!allowed[mask])return;
      visited++;
      if(fill<limit){limit=fill;best.length=0}
      const gap=Math.abs(diff+teamBonus(synergy,blue)-teamBonus(synergy,red));
      const band=Math.floor(gap/50);
      const rank=mode==='even'?[gap,again,Math.abs(side),recent,-restore,-main,gaps,worst,unknown]:
        mode==='main'?[-main,again,band,Math.abs(side),recent,-restore,gap,gaps,worst,unknown]:
        [again,band,Math.abs(side),recent,-restore,-main,gap,gaps,worst,unknown];
      if(best.length===3&&compare(rank,best[2].rank)>=0)return;
      const key=fixed?mask:Math.min(mask,1023^mask);
      const idx=best.findIndex(r=>r.key===key);
      if(idx>=0){
        if(compare(rank,best[idx].rank)>=0)return;
        best.splice(idx,1);
      }
      best.push({key,blue:blue.slice(),red:red.slice(),rank});
      best.sort((a,b)=>compare(a.rank,b.rank));best.splice(3);
      return;
    }
    for(const p of lanes[depth]){
      if(fill+p.fill>limit)break;
      if((used&p.used)||(!fixed&&!depth&&p.blue>p.red))continue;
      blue[p.lane]=p.a;red[p.lane]=p.b;
      search(depth+1,used|p.used,mask|p.blue,diff+p.x-p.y,gaps+p.gap,Math.max(worst,p.gap),
        fill+p.fill,side+p.side,main+p.main,again+p.again,recent+p.recent,restore+p.restore,unknown+p.unknown);
      if(options.firstOnly&&best.length)return;
    }
  }
  search(0,0,0,0,0,0,0,0,0,0,0,0,0);
  const results=best.map(({key,blue,red})=>({key,blue,red,metrics:summarize(blue,red,mode,synergy)}));
  return {results,visited,error:results.length?null:mode==='strict'?
    '주·부라인만으로 편성할 수 없어요. 고정 조건을 확인하거나 자동 배정을 허용해주세요.':
    '배정 금지와 팀·라인 고정, 같은 팀·다른 팀 조건을 함께 만족할 수 없어요. 조건을 확인해주세요.'};
}
