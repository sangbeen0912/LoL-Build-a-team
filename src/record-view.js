import {ranked,esc} from './insights.js';
import {LANES} from './domain.js';
import {matchEntries} from './match-stats.js';
import {championById} from './champions.js';
import {dayKey} from './league.js';
import {fields} from './analysis.js';

const clean=s=>String(s).toLowerCase().replaceAll(' ','');
export function matchesQuery(m,q){
  if(!q)return true;
  const text=[m.memo,...matchEntries(m).flatMap(({player})=>{
    const id=m.championPicks?.[player.id];
    return [player.name,id,championById.get(id)?.name];
  })];
  return text.some(s=>s&&clean(s).includes(clean(q)));
}
export function daily(ms){
  const games=ms.filter(m=>m.result),people=new Map();
  if(!games.length)return '';
  for(const m of games){
    const rows=ranked(m);
    matchEntries(m).forEach(({player,team},i)=>{
      const p=people.get(player.id)||{name:player.name,w:0,n:0,mvp:0,ace:0};
      p.n++;if(team===m.result)p.w++;
      if(rows[i]?.award.includes('MVP'))p.mvp++;
      if(rows[i]?.award.includes('ACE'))p.ace++;
      people.set(player.id,p);
    });
  }
  const blue=games.filter(m=>m.result==='blue').length;
  return `<details class="skill-box"><summary>날짜별 결산 · 목록 내 ${games.length}경기 · 블루 ${blue}승 / 레드 ${games.length-blue}승</summary>
    <div class="daily-grid">${[...people.values()].map(p=>`<span>${esc(p.name)}　${p.w}승 ${p.n-p.w}패 ${p.mvp?' · MVP '+p.mvp:''}${p.ace?' · ACE '+p.ace:''}</span>`).join('')}</div></details>`;
}
export function compare(rows){
  return `<details class="lane-stats"><summary>맞라인 상세 비교 · 통계 그래프</summary>
    ${LANES.map((lane,i)=>{
      const a=rows[i],b=rows[i+5];
      return `<details><summary>${lane.name}　${esc(a.name)} vs ${esc(b.name)}</summary>
        ${['score','share','k','d','assists','kp','damage','gold','cs','vision','cc','blocked','taken','wards','clears','heal','towers'].map(key=>{
          const x=a[key],y=b[key],max=Math.max(x,y,1);
          if(x==null&&y==null)return '';
          const bar=v=>v==null?'—':`<meter min="0" max="${max}" value="${v}"></meter>${v.toLocaleString()}`;
          return `<div class="compare-line"><span>${bar(x)}</span><b>${fields[key]||(key==='kp'?'킬 관여 %':key==='share'?'인분':'활약도')}</b><span>${bar(y)}</span></div>`;
        }).join('')}</details>`;
    }).join('')}</details>`;
}
export function shareCard(m){
  const canvas=document.createElement('canvas'),rows=ranked(m);
  canvas.width=1200;canvas.height=730;canvas.className='share-card';
  const ctx=canvas.getContext('2d');
  const rect=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
  const label=(str,x,y,size,c='#f3f6ff',width=500)=>{
    ctx.fillStyle=c;ctx.font=`bold ${size}px "Malgun Gothic", sans-serif`;ctx.fillText(str,x,y,width);
  };
  rect(0,0,1200,730,'#101420');
  label('내전 경기 결과',45,72,38);
  label(dayKey(m.createdAt)+'   '+(rows[0]?.time||''),850,70,25,'#a2afc7',310);
  ['blue','red'].forEach((side,i)=>{
    const x=35+575*i,c=i?'#ff8897':'#71bcff';
    rect(x,112,555,6,c);
    label((i?'RED':'BLUE')+'   '+(!m.result?'대기':m.result===side?'승리':'패배'),x+14,168,30,c);
    m[side].forEach(({player},j)=>{
      const y=195+j*102,r=rows[5*i+j];
      rect(x,y,555,94,'#1c2435');
      label(LANES[j].name,x+15,y+41,20,c,62);
      label(player.name,x+90,y+41,25,'#fff',275);
      label(championById.get(m.championPicks?.[player.id])?.name||'—',x+90,y+76,19,'#acbada',180);
      if(r){
        label([r.award,r.share.toFixed(2)+'인분',r.provisional?'잠정':''].filter(Boolean).join(' '),x+378,y+40,17,'#ffd76b',165);
        label(`${r.k} / ${r.d} / ${r.assists}     ${r.score.toFixed(1)} ${r.grade}`,x+285,y+76,21,c,255);
      }
    });
  });
  return canvas;
}
