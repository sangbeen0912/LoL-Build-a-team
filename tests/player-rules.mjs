// Synthetic cases for Firebase Rules projects.test. No live document writes.
import {setChoices} from '../src/lane-queue.js';

export function playerCases(){
  const cases=[];
  function check(name,role,expectation='ALLOW',change=()=>{},method='update'){
    const uid=role==='owner'?'o':role==='admin'?'a':'p';
    const data={name:'테스트',archived:false,ownerUid:'p',updatedBy:'p',updatedAt:100,
      signature:['Ahri','Zed','Teemo'],aliases:['a','b','c','d','e'],
      stats:['top','mid','jungle','adc','support'].map(lane=>({
        lane,tier:'골드',preferred:false,lp:0,division:4,disabled:false
      }))};
    const next=structuredClone(data);
    next.updatedBy=uid;
    setChoices(next,'mid','top');
    const t={expectation,request:{path:'/databases/default/documents/groups/g/players/p',
      method,auth:{uid,token:{}},resource:{data:next}},
      functionMocks:['exists','get','getAfter'].map(f=>({function:f,args:[{anyValue:{}}],
        result:{value:f==='exists'?true:{data:{ownerUid:'o',role,profileId:'p'}}}}))};
    if(method==='update')t.resource={data};
    change(next,t);
    cases.push({name,t});
  }
  for(const role of ['owner','admin','member']){
    check(role+' max update',role);
    check(role+' max create',role,'ALLOW',()=>{},'create');
    check(role+' legacy',role,'ALLOW',p=>{p.most3=p.signature;delete p.signature});
  }
  for(let n=1;n<=5;n++)check('lanes '+n,'member','ALLOW',p=>{
    p.stats.length=n;
    for(const s of p.stats)delete s.disabled;
  });
  check('other profile','member','DENY',(p,t)=>{p.ownerUid=t.resource.data.ownerUid='other'});
  check('ownership change','member','DENY',p=>p.ownerUid='other');
  check('archive','member','DENY',p=>p.archived=true);
  check('outside group','admin','DENY',(p,t)=>t.functionMocks[0].result.value=false);
  check('wrong author','admin','DENY',p=>p.updatedBy='other');
  check('extra field','admin','DENY',p=>p.extra=true);
  check('duplicate alias','admin','DENY',p=>p.aliases[4]='a');
  check('signature limit','admin','DENY',p=>p.signature.push('Zac'));
  for(const [k,v] of Object.entries({tier:'골드X',lane:'top',division:0,lp:3001,disabled:1,preferred:1,extra:true})){
    check('invalid '+k,'admin','DENY',p=>p.stats[4][k]=v);
  }
  check('missing tier','admin','DENY',p=>delete p.stats[4].tier);
  check('unregistered lane','admin','DENY',p=>p.stats[4].lane='bot','create');
  check('empty','admin','DENY',p=>p.stats=[]);
  return cases;
}
