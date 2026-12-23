export const stats=['kda','damage','cc','heal','taken','blocked','vision','wards','clears','gold','towers'];
const parts=['physical','magic','trueDamage'];
const fingerprint=board=>JSON.stringify(board,(k,v)=>k==='crop'?undefined:v);
export function damageWarnings(data){
  const warnings=[];
  data.damage?.forEach((total,i)=>{
    const values=parts.map(k=>data[k]?.[i]);
    if(total==null||values.some(v=>v==null))return;
    // The client rounds the three damage types separately.
    if(Math.abs(total-values.reduce((a,b)=>a+b,0))>3)warnings.push(i+1);
  });
  return warnings;
}

export class ScanSession{
  data={};
  previous={};
  target='';
  retry(key){
    this.target=key;
    this.previous={};
    this.pending={};
  }
  get view(){return this.target?{...this.data,...this.pending}:this.data}
  add(found,live=false){
    const prior=this.previous;
    this.previous=live?found:{};
    const key=this.target,store=key?this.pending:this.data;
    let seen=false;
    if(!key&&found.board){
      seen=true;
      if(!store.board&&(!live||fingerprint(prior.board)===fingerprint(found.board)))store.board=found.board;
    }
    for(const k of [...stats,...parts]){
      if(key&&k!==key&&!(key==='damage'&&parts.includes(k))&&k!=='kda'&&k!=='gold')continue;
      if(!found[k])continue;
      seen=true;
      found[k].forEach((value,i)=>{
        if(value==null||live&&prior[k]?.[i]!==value)return;
        if(k!==key&&this.data[k]?.[i]!=null&&!(key==='damage'&&parts.includes(k)))return;
        (store[k]??=Array(10).fill(null))[i]??=value;
      });
    }
    return seen;
  }
  get needsLink(){
    return this.target&&this.pending[this.target]&&!this.view.kda&&!this.view.gold;
  }
  finish(){
    if(!this.target||!this.pending[this.target]||this.needsLink)return false;
    for(const [k,values] of Object.entries(this.pending)){
      this.data[k]=values.map((v,i)=>v??this.data[k]?.[i]??null);
    }
    this.retry('');
    return true;
  }
  get complete(){
    const full=a=>a?.length===10&&a.every(v=>v!=null);
    if(this.target)return full(this.pending[this.target])&&
      (full(this.view.kda)||full(this.view.gold));
    return !!this.data.board&&[...stats,...parts].every(k=>full(this.data[k]));
  }
}
