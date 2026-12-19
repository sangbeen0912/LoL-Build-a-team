import {matchEntries,validateChampionPicks} from './match-stats.js';
export const fields={k:'킬',d:'데스',assists:'도움',cs:'CS',gold:'골드',damage:'딜량',vision:'시야',cc:'군중 제어',heal:'회복',taken:'받은 피해',blocked:'피해 감소',wards:'와드 설치',clears:'와드 제거',towers:'포탑'};
export const keys=Object.keys(fields);
export const required=keys.slice(0,5);
export function mergeStats(data){
  const {board,kda,gold}=data;
  if(!board)return [];
  return board.rows.map((row,i)=>{
    const copy={...row},team=i<5?0:5;
    const matches=Array.from({length:5},(_,j)=>j+team).filter(j=>{
      const line=kda?.[j],money=gold?.[j];
      return (line||money!=null)&&(!line||line===[row.k,row.d,row.assists].join('/'))&&
        (money==null||row.gold==null||money===row.gold);
    });
    if(matches.length===1){
      const col=matches[0];
      const candidates=board.rows.slice(team,team+5).filter(p=>
        (!kda?.[col]||kda[col]===[p.k,p.d,p.assists].join('/'))&&
        (gold?.[col]==null||p.gold==null||gold[col]===p.gold));
      if(candidates.length!==1)return copy;
      const j=matches[0];
      for(const key of keys.slice(4))if(data[key]?.[j]!=null)copy[key]=data[key][j];
    }
    return copy;
  });
}
export function parseAliases(value){
  const values=[...new Set(value.split(/[,，\n]/).map(x=>x.trim()).filter(Boolean))];
  if(values.length>5||values.some(s=>s.length>32))throw Error('닉네임은 각각 32자 이내로 최대 5개까지 입력해주세요.');
  return values;
}

export function prepareReport(match,rows,result,time){
  const entries=matchEntries(match);
  if(!['blue','red'].includes(result))throw Error('승리 팀을 확인해주세요.');
  if(time&&!/^\d{1,3}:[0-5]\d$/.test(time))throw Error('경기 시간은 분:초로 입력해주세요.');
  if(rows.length!==10||new Set(rows.map(r=>r.id)).size!==10)throw Error('참가자를 중복 없이 10명 연결해주세요.');
  const picks={},ordered=entries.map(({player,team})=>{
    const index=rows.findIndex(r=>r.id===player.id),r=rows[index];
    if(!r||team!==(index<5?'blue':'red'))throw Error('참가자와 팀을 확인해주세요. 팀이 반대라면 팀 전환을 눌러주세요.');
    if(!r.champ)throw Error('챔피언 10명을 확인해주세요.');
    picks[player.id]=r.champ;
    return keys.map((key,i)=>{
      const v=r[key];
      if(v==null||v===''){
        if(i<required.length)throw Error(player.name+' · '+fields[key]+' 수치를 확인해주세요.');
        return null;
      }
      if(!Number.isInteger(+v)||+v<0||+v>(i<3?999:999999))throw Error(fields[key]+' 수치를 확인해주세요.');
      return +v;
    });
  });
  const error=validateChampionPicks(match,picks);if(error)throw Error(error);
  // Compact, versioned rows use immutable match order. No image data or aliases.
  return {result,championPicks:picks,analysis:JSON.stringify({v:1,time,rows:ordered})};
}
export function reportRows(match){
  if(!match?.analysis)return [];
  try{
    const {v,time,rows}=JSON.parse(match.analysis);
    if(v!==1||typeof time!=='string'||rows.length!==10||!rows.every(r=>Array.isArray(r)&&r.length===keys.length&&r.every((x,i)=>x===null?i>=5:Number.isInteger(x)&&x>=0&&x<=999999)))return [];
    return matchEntries(match).map(({player},i)=>({id:player.id,champ:match.championPicks?.[player.id],time,...Object.fromEntries(keys.map((k,j)=>[k,rows[i][j]]))}));
  }catch{return []}
}
// Compare opposing lanes, omitting any metric missing for either side.
const weights=[[15,25,20,15,10,5,10],[15,15,15,10,20,10,15],[15,30,20,15,10,5,5],[15,35,20,15,5,5,5],[15,5,5,0,30,30,15]];
export function performance(rows){
  const metrics=rows.map((r,i)=>{
    const start=i<5?0:5,total=rows.slice(start,start+5).reduce((n,p)=>n+p.k,0);
    return [(r.k+r.assists)/Math.max(1,r.d),r.damage,r.gold,r.cs,total?(r.k+r.assists)/total:0,r.vision,r.towers];
  });
  return metrics.map((a,i)=>{
    const b=metrics[(i+5)%10];
    let sum=0,used=0;
    for(const [j,w] of weights[i%5].entries()){
      if(a[j]==null||b[j]==null)continue;
      sum+=w*(a[j]+b[j]?a[j]/(a[j]+b[j]):.5);used+=w;
    }
    return {score:Math.round(100*sum/used),kp:Math.round(a[4]*100)};
  });
}
