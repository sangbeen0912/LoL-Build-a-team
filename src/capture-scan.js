import {patterns} from './data/result-patterns.js';
import {portraits} from './data/portrait-colors.js';

const banks=patterns.fonts.map(font=>Object.entries(font).flatMap(([char,variants])=>variants.map(value=>{
  const [rows,w]=value.split('-');
  return {char,w:+w,bits:rows.split('.').map(r=>parseInt(r,36).toString(2).padStart(+w,'0')).join('')};
})));
const icons=Object.entries(portraits).map(([id,v])=>[id,Uint8Array.from(atob(v),x=>x.charCodeAt(0))]);
function context(w,h){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  return canvas.getContext('2d',{willReadFrequently:true});
}
function champion(ctx,x,y){
  const small=context(10,10);
  let best=Infinity,id='',second=Infinity;
  for(const size of [36,39,42,45]){
    small.imageSmoothingQuality='high';
    small.drawImage(ctx.canvas,x-size/2,y-size/2,size,size,0,0,10,10);
    const a=small.getImageData(0,0,10,10).data;
    for(const [name,b] of icons){
      let cost=0;
      for(let i=0;i<100;i++){
        if((i%10-4.5)**2+(Math.floor(i/10)-4.5)**2>14)continue;
        for(let j=0;j<3;j++)cost+=Math.abs(a[i*4+j]-b[i*3+j]);
      }
      if(cost<best){if(id!==name)second=best;best=cost;id=name}
      else if(name!==id)second=Math.min(second,cost);
    }
  }
  return best<5900&&best<second*.95?id:'';
}

// Score the complete label, including the suffix and the blank space after it.
// A longer damage subtype must never match the shorter total row.
const marks=Object.entries(patterns.labels).map(([key,[x,dy,rows]])=>{
  const on=[],off=[];
  let end=0;
  rows.forEach((row,j)=>[...row].forEach((v,i)=>{
    if(v==='1'){on.push([i,j]);end=Math.max(end,i+1)}
    else if((i+j)%3===0)off.push([i,j]);
  }));
  return {key,x,dy,on,off,end,height:rows.length};
});
export function locate(a,w,h){
  const hits={},seen=new Set();
  for(let y=0;y<h-8;y++){
    let gap=40;
    for(let x=0;x<w-770;x++){
      if(!a[y*w+x]){gap++;continue}
      const start=gap>19;gap=0;
      if(!start)continue;
      let l=x,t=y;
      for(let j=Math.max(y-13,0);j<Math.min(h,y+13);j++){
        for(let k=Math.max(0,x-12);k<x+16;k++)if(a[j*w+k]){l=Math.min(k,l);t=Math.min(t,j)}
      }
      const index=t*w+l;
      if(seen.has(index))continue;
      seen.add(index);
      let best=null,second=Infinity;
      for(const {key,x:ref,dy,on,off,end,height} of marks){
        if(t+height>h)continue;
        let bad=0;
        for(const [i,j] of on)if(!a[index+j*w+i]&&++bad>on.length*.33)break;
        if(bad>on.length*.33)continue;
        for(const [i,j] of off)if(a[index+j*w+i])bad++;
        const error=bad/on.length;
        if(key!=='board'){
          let tail=0;
          for(let j=0;j<height;j++)for(let k=end+2;k<end+20;k++)tail+=a[index+j*w+k];
          if(tail>10)continue;
        }
        if(!best||error<best.error){
          second=best?.error??Infinity;best={key,dx:l-ref,y:t+dy,error};
        }else second=Math.min(second,error);
      }
      if(!best||best.error>.30||second-best.error<.055)continue;
      // Negative templates are recognisable but not usable player stats.
      if(best.key==='enemy'||best.key==='spent'||best.key.startsWith('taken')&&best.key!=='taken')continue;
      if(!hits[best.key]||hits[best.key].error>best.error)hits[best.key]=best;
    }
  }
  return hits;
}
function read(a,w,x,y,width,font){
  let out='',l=-1;
  const end=x+width;
  for(let k=x;k<=end;k++){
    let used=false;
    if(k<end)for(let j=y-10;j<y+10;j++)if(a[j*w+k]){used=true;break}
    if(used&&l<0)l=k;
    if(used||l<0)continue;
    const split=!font&&k-l>16;
    if(split)k=l+Math.round((k-l)/Math.round((k-l)/10));
    let bits='';
    for(let j=y-10;j<y+10;j++){
      const row=a.subarray(j*w+l,j*w+k);
      if(row.includes(1))bits+=row.join('');
    }
    const width=k-l;l=split?k:-1;
    const height=bits.length/width;
    if(height<7)continue;
    let best=.39,c='?';
    for(const glyph of banks[font]){
      const gh=glyph.bits.length/glyph.w;
      const penalty=(Math.abs(width-glyph.w)+Math.abs(height-gh))*.045;
      if(penalty>=best)continue;
      let diff=0;
      for(let i=0;i<bits.length;i++){
        const gx=Math.floor((i%width+.5)*glyph.w/width),gy=Math.floor((Math.floor(i/width)+.5)*gh/height);
        if(bits[i]!==glyph.bits[gy*glyph.w+gx])diff++;
      }
      const cost=diff/bits.length+penalty;
      if(cost<best){best=cost;c=glyph.char}
    }
    out+=c;
  }
  return out;
}
const number=s=>/^\d{1,6}$/.test(s)?Number(s):null;
function nickname(ctx,x,y){
  const box=context(191,23);
  box.drawImage(ctx.canvas,x,y-11,191,23,0,0,191,23);
  return box.canvas;
}
function scanAt(source,scale){
  const w=Math.round((source.videoWidth||source.width)/scale),h=Math.round((source.videoHeight||source.height)/scale);
  if(w<780||w*h>5500000)return {};
  const ctx=context(w,h);
  ctx.drawImage(source,0,0,w,h);
  const pixels=ctx.getImageData(0,0,w,h).data,a=new Uint8Array(w*h);
  for(let i=0;i<a.length;i++)a[i]=+(pixels[i*4]>82);
  const hits=locate(a,w,h),out={};
  if(hits.board){
    const {dx:x,y}=hits.board,top=y-56;
    if(x+941<=w&&top+704<=h&&top>=-10){
      let diff=0,ink=0;
      patterns.win.forEach((row,j)=>row.forEach((v,i)=>{const b=a[(top+10+j)*w+x+71+i];diff+=v!==b;ink+=b}));
      for(let i=0;i<a.length;i++)a[i]=+(pixels[i*4]>127);
      const rows=[247,290,334,378,422,518,561,605,649,693].map(cy=>{
        const y=cy+top,kda=read(a,w,x+602,y,150,0);
        const [k,d,assists]=/^\d{1,3}\/\d{1,3}\/\d{1,3}$/.test(kda)?kda.split('/').map(Number):[null,null,null];
        return {k,d,assists,cs:number(read(a,w,x+768,y,70,0)),gold:number(read(a,w,x+849,y,100,0)),champ:champion(ctx,x+110,y),crop:nickname(ctx,x+138,y)};
      });
      if(rows.filter(r=>r.k!=null).length>=6){
        for(let i=0;i<a.length;i++)a[i]=+(pixels[i*4]>82);
        const time=read(a,w,x+292,y,56,1);
        const selected=[247,290,334,378,422,518,561,605,649,693].map(cy=>{
          let n=0;for(let j=cy-9;j<=cy+9;j++)for(let i=615;i<742;i++){
            const p=((top+j)*w+x+i)*4;if(pixels[p]>190&&pixels[p+2]<70)n++;
          }return n;
        });
        const focus=selected.findIndex(n=>n>45);
        out.board={rows,time:/^\d{4}$/.test(time)?time.slice(0,2)+':'+time.slice(2):'',winner:focus<0||!ink?'':diff<220?(focus<5?'blue':'red'):''};
      }
    }
  }
  for(let i=0;i<a.length;i++)a[i]=+(pixels[i*4]>105);
  for(const [key,{dx,y}] of Object.entries(hits)){
    if(key==='board'||y<10||y+10>h)continue;
    const first=dx+(['heal','taken','blocked','vision','wards','clears','gold'].includes(key)?371:373);
    if(first<40||first+872>w)continue;
    const cells=Array.from({length:10},(_,i)=>{
      const s=read(a,w,Math.round(first+i*92.4)-40,y,80,1);
      return key==='kda'?(/^\d+\/\d+\/\d+$/.test(s)?s:null):number(s);
    });
    if(cells.filter(v=>v!=null).length>=8)out[key]=cells;
  }
  return out;
}
export function scan(source){
  const width=source.videoWidth||source.width;
  for(const ratio of new Set([1,width/1280,width/1600,.8,1.25,1.5,.9])){
    if(ratio<.68||ratio>2)continue;
    const result=scanAt(source,ratio);
    if(Object.keys(result).length)return result;
  }
  return {};
}

function shape(ctx,threshold){
  const {width:w,height:h}=ctx.canvas,px=ctx.getImageData(0,0,w,h).data;
  let l=w,r=0,t=h,b=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(px[(y*w+x)*4]>threshold){
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  if(r-l<4||b-t<6)return null;
  const dest=context(96,14);
  dest.drawImage(ctx.canvas,l,t,r-l+1,b-t+1,0,0,96,14);
  const data=dest.getImageData(0,0,96,14).data;
  const values=Array.from({length:96*14},(_,i)=>data[i*4]);
  const avg=values.reduce((a,b)=>a+b)/values.length;
  const norm=Math.sqrt(values.reduce((s,v)=>s+(v-avg)**2,0))||1;
  return {width:r-l,values:values.map(v=>(v-avg)/norm)};
}

// Compare only names registered for this match. Uncertain or shared aliases stay unassigned.
export function suggestPlayers(rows,players){
  const templates=players.map(p=>{
    const names=[p.name,...(p.aliases||[])].map(s=>s.split('#')[0].trim()).filter(Boolean);
    const shapes=[];
    for(const name of names)for(const font of ['Malgun Gothic','Arial','Gulim']){
      const ctx=context(380,28);
      ctx.font='16px "'+font+'"';ctx.fillStyle='white';ctx.fillText(name,2,20);
      const value=shape(ctx,100);if(value)shapes.push(value);
    }
    return {id:p.id,shapes};
  });
  const guesses=rows.map(row=>{
    const live=shape(row.crop.getContext('2d'),82);
    if(!live)return '';
    const scores=templates.map(({id,shapes})=>({id,score:Math.max(0,...shapes.map(s=>{
      const ratio=Math.abs(s.width/live.width-1);
      return ratio>.23?0:s.values.reduce((n,v,i)=>n+live.values[i]*v,0)-ratio*.5;
    }))})).sort((a,b)=>b.score-a.score);
    return scores[0]?.score>.31&&scores[0].score-(scores[1]?.score||0)>.07?scores[0].id:'';
  });
  return guesses.map(id=>guesses.filter(x=>x===id).length===1?id:'');
}
