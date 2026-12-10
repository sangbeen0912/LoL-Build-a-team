import {validateMost3,validateSignature} from './champions.js';
export const LANES = [
  { id:'top', name:'탑', short:'TOP', icon:'top' },
  { id:'jungle', name:'정글', short:'JGL', icon:'jungle' },
  { id:'mid', name:'미드', short:'MID', icon:'mid' },
  { id:'adc', name:'원딜', short:'BOT', icon:'adc' },
  { id:'support', name:'서포터', short:'SUP', icon:'support' }
];
export const TIERS = ['아이언','브론즈','실버','골드','플래티넘','에메랄드','다이아몬드','마스터','그랜드마스터','챌린저'];
export const tierKey = tier => ['iron','bronze','silver','gold','platinum','emerald','diamond','master','grandmaster','challenger'][TIERS.indexOf(tier)] || 'silver';
export const laneName = id => LANES.find(l => l.id === id)?.name || id;
export function tierLabel(stat) { return `${stat.tier} ${TIERS.indexOf(stat.tier) >= 7 ? `${Number(stat.lp || 0)} LP` : stat.division}`; }
export function points(stat) {
  const rank = TIERS.indexOf(stat.tier);
  return rank < 7 ? rank * 400 + (5 - Number(stat.division)) * 100 : 3000 + (rank - 7) * 300 + Number(stat.lp || 0) * .5;
}
export function validatePlayer(player) {
  const mostError=validateMost3(player.most3)||validateSignature(player.signature);if(mostError)return mostError;
  if (!player.name?.trim() || player.name.trim().length > 30) return '이름은 1~30자로 입력해주세요.';
  if (!Array.isArray(player.stats) || !player.stats.length || player.stats.length > 5) return '라인을 1개 이상 등록해주세요.';
  if (new Set(player.stats.map(s => s.lane)).size !== player.stats.length) return '같은 라인은 한 번만 등록할 수 있어요.';
  for (const stat of player.stats) {
    if (!LANES.some(l => l.id === stat.lane) || !TIERS.includes(stat.tier)) return '라인과 티어를 확인해주세요.';
    if (TIERS.indexOf(stat.tier) < 7 && ![1,2,3,4].includes(Number(stat.division))) return '세부 티어는 1~4로 입력해주세요.';
    if (TIERS.indexOf(stat.tier) >= 7 && (!Number.isFinite(Number(stat.lp)) || Number(stat.lp) < 0 || Number(stat.lp) > 3000)) return 'LP는 0~3000으로 입력해주세요.';
  }
  return null;
}
export function summarize(blue, red, mode = 'balance') {
  const blueTotal = blue.reduce((sum, p) => sum + points(p.stat), 0);
  const redTotal = red.reduce((sum, p) => sum + points(p.stat), 0);
  const gaps = blue.map((p, i) => Math.abs(points(p.stat) - points(red[i].stat)));
  const preferencePenalty = [...blue,...red].filter(p => !p.stat.preferred).length;
  return { blueTotal, redTotal, totalGap:Math.abs(blueTotal-redTotal), laneGap:gaps.reduce((a,b)=>a+b,0)/5, maxGap:Math.max(...gaps), preferenceCount:10-preferencePenalty,
    score:Math.abs(blueTotal-redTotal)*3 + gaps.reduce((a,b)=>a+b,0)*.45 + Math.max(...gaps)*.25 + preferencePenalty*(mode === 'preference' ? 600 : 50) };
}
export function buildTeams(players, options = {}) {
  if (players.length !== 10) return { error:'팀 편성에는 정확히 10명이 필요해요.', results:[] };
  if (new Set(players.map(p=>p.id)).size !== 10 || players.some(p => validatePlayer(p))) return { error:'멤버 정보를 확인해주세요.', results:[] };
  const locks = options.locks || {};
  const candidates = LANES.map(lane => players.flatMap((player, index) => {
    const stat = player.stats.find(s=>s.lane === lane.id);
    return stat && (!locks[player.id] || locks[player.id] === lane.id) ? [{ index, player, stat, lane:lane.id }] : [];
  }));
  const shortage = LANES.filter((_, i)=>candidates[i].length < 2);
  if (shortage.length) return { error:`${shortage.map(l=>l.name).join(', ')} 가능한 멤버가 부족해요. 각 라인에 2명 이상 필요해요.`, results:[] };
  const order = [0,1,2,3,4].sort((a,b)=>candidates[a].length-candidates[b].length);
  const blue = Array(5), red = Array(5), best = [];
  const different = options.different || [];
  const same = options.same || [];
  let visited = 0;
  function recurse(depth, used, blueMask, redMask) {
    if (depth === 5) {
      for (const [first, second] of different) {
        const a = players.findIndex(p=>p.id === first), b = players.findIndex(p=>p.id === second);
        if (a >= 0 && b >= 0 && Boolean(blueMask & (1<<a)) === Boolean(blueMask & (1<<b))) return;
      }
      for (const [first, second] of same) {
        const a = players.findIndex(p=>p.id === first), b = players.findIndex(p=>p.id === second);
        if (a >= 0 && b >= 0 && Boolean(blueMask & (1<<a)) !== Boolean(blueMask & (1<<b))) return;
      }
      visited++;
      const metrics = summarize(blue, red, options.mode);
      if (best.length === 3 && metrics.score >= best[2].metrics.score) return;
      const key = Math.min(blueMask,redMask);
      const existing = best.findIndex(r=>r.key === key);
      if (existing >= 0) { if (best[existing].metrics.score <= metrics.score) return; best.splice(existing,1); }
      best.push({ key, blue:blue.map(p=>({...p})), red:red.map(p=>({...p})), metrics });
      best.sort((a,b)=>a.metrics.score-b.metrics.score); best.splice(3);
      return;
    }
    const lane = order[depth];
    for (const a of candidates[lane]) {
      if (used & (1<<a.index)) continue;
      for (const b of candidates[lane]) {
        if (a.index === b.index || used & (1<<b.index) || (depth === 0 && a.index > b.index)) continue;
        blue[lane] = a; red[lane] = b;
        recurse(depth+1,used | (1<<a.index) | (1<<b.index),blueMask | (1<<a.index),redMask | (1<<b.index));
      }
    }
  }
  recurse(0,0,0,0);
  return { results:best, visited, error:best.length ? null : '등록한 라인과 고정 조건으로는 팀을 만들 수 없어요. 라인을 추가하거나 조건을 풀어주세요.' };
}
export function demoState() {
  const specs = [
    ['탑은묵직하게','top', '에메랄드',2,'jungle','플래티넘',1],
    ['정글의온도','jungle','다이아몬드',4,'top','에메랄드',3],
    ['미드산책','mid','에메랄드',1,'adc','플래티넘',2],
    ['카이팅연습중','adc','플래티넘',1,'support','골드',1],
    ['와드의요정','support','에메랄드',3,'mid','골드',2],
    ['오늘도탑','top','에메랄드',3,'support','플래티넘',3],
    ['바위게친구','jungle','에메랄드',1,'mid','플래티넘',1],
    ['미드한잔','mid','다이아몬드',4,'top','플래티넘',1],
    ['막타장인','adc','에메랄드',4,'jungle','골드',1],
    ['서폿의품격','support','플래티넘',1,'adc','플래티넘',3],
    ['협곡의밤','top','골드',1,'mid','플래티넘',4],
    ['포탑아래휴식','support','골드',2,'jungle','골드',3]
  ];
  return { name:'우리들의 협곡', players:specs.map((s,i)=>({id:`demo-${i+1}`,name:s[0],ownerUid:null,updatedAt:Date.now(),stats:[{lane:s[1],tier:s[2],division:s[3],lp:0,preferred:true},{lane:s[4],tier:s[5],division:s[6],lp:0,preferred:false}]})), matches:[], activity:[], selected:specs.slice(0,10).map((_,i)=>`demo-${i+1}`) };
}
