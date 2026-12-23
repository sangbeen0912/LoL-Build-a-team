import {requireDeletedMatch} from './match-management.js';
import {sameReport,validateChampionPicks,mergeChampionPicks,isDeletedMatch,requireActiveMatch} from './match-stats.js';
import {deletionSurvivor} from './preferences.js';
// Only Firebase's public web configuration belongs in the browser. No Admin SDK keys.
export function changeDisplay(before,value,pin){
  const key=pin?before.key:value;
  const pins=new Set(before.pins||[]);
  if(pin){if(pins.has(value))pins.delete(value);else pins.add(value)}
  if(pins.size>3)throw Error('대표 업적은 최대 3개예요. 먼저 하나를 내려주세요.');
  return {...(key?{key}:{}),pins:[...pins]};
}
export class CloudStore {
  constructor(onAuth, onData, onError) { this.onAuth=onAuth; this.onData=onData; this.onError=onError; this.unsub=[]; this.watchVersion=0; }
  async init() {
    const response = await fetch('./firebase.config.json', {cache:'no-store'});
    if (!response.ok) throw new Error('Firebase 설정을 불러오지 못했어요.');
    this.config = await response.json();
    if (!this.config.apiKey || !this.config.projectId) return false;
    const version = '13.4.0';
    const [app, auth, db] = await Promise.all(['app','auth','firestore'].map(name=>import(`https://www.gstatic.com/firebasejs/${version}/firebase-${name}.js`)));
    const {databaseId,...appConfig}=this.config;
    this.a=auth; this.f=db; this.app=app.initializeApp(appConfig); this.auth=auth.getAuth(this.app); this.auth.languageCode='ko'; this.db=databaseId ? db.getFirestore(this.app,databaseId) : db.getFirestore(this.app);
    await auth.setPersistence(this.auth,auth.browserLocalPersistence);
    auth.onAuthStateChanged(this.auth, user=>{this.user=user; if(!user)this.stop(); Promise.resolve(this.onAuth(user)).catch(this.onError);});
    return true;
  }
  async googleLogin() { const provider=new this.a.GoogleAuthProvider(); provider.setCustomParameters({prompt:'select_account'}); return this.a.signInWithPopup(this.auth,provider); }
  async emailLogin(email,password,signup=false,displayName='') {
    const result=signup ? await this.a.createUserWithEmailAndPassword(this.auth,email.trim(),password) : await this.a.signInWithEmailAndPassword(this.auth,email.trim(),password);
    if(signup) {
      await this.a.updateProfile(result.user,{displayName:displayName.trim()});
      try { await this.a.sendEmailVerification(result.user); result.verificationSent=true; }
      catch { result.verificationSent=false; }
    }
    return result;
  }
  async resetPassword(email) { try { await this.a.sendPasswordResetEmail(this.auth,email.trim()); } catch(error) { if(error.code!=='auth/user-not-found')throw error; } }
  async resendVerification() { if(this.auth.currentUser&&!this.auth.currentUser.emailVerified) await this.a.sendEmailVerification(this.auth.currentUser); }
  async renameAccount(name) {
    name=name.trim();if(!name||name.length>20)throw new Error('계정 이름은 1~20자로 입력해주세요.');
    await this.a.updateProfile(this.auth.currentUser,{displayName:name});
  }
  async getPreferences() {
    const doc=await this.f.getDoc(this.ref('users',this.user.uid,'preferences','workspace'));
    return doc.exists()?doc.data():{defaultGroupId:null};
  }
  async pinGroup(id) {
    const uid=this.user.uid;
    await this.f.runTransaction(this.db,async tx=>{
      if(id){const index=await tx.get(this.ref('users',uid,'groups',id));if(!index.exists()||index.data().hidden)throw new Error('먼저 방 탭을 복원해주세요.');}
      tx.set(this.ref('users',uid,'preferences','workspace'),{defaultGroupId:id});
    });
  }
  async deleteTab(id) {
    const uid=this.user.uid,groups=await this.listGroups(),survivor=deletionSurvivor(groups,id);
    await this.f.runTransaction(this.db,async tx=>{
      const targetRef=this.ref('users',uid,'groups',id),survivorRef=this.ref('users',uid,'groups',survivor),prefsRef=this.ref('users',uid,'preferences','workspace');
      const target=await tx.get(targetRef),other=await tx.get(survivorRef),prefs=await tx.get(prefsRef);
      if(!target.exists()||target.data().hidden)throw new Error('이미 삭제한 탭이에요.');
      if(!other.exists()||other.data().hidden)throw new Error('방 목록이 바뀌었어요. 다시 확인해주세요.');
      tx.update(targetRef,{hidden:true,survivorGroupId:survivor});
      if(!prefs.exists()||prefs.data().defaultGroupId===id)tx.set(prefsRef,{defaultGroupId:null});
    });
    return survivor;
  }
  async restoreTab(id) {await this.f.updateDoc(this.ref('users',this.user.uid,'groups',id),{hidden:false});}
  async logout() { return this.a.signOut(this.auth); }
  stop() { this.watchVersion++; this.stopTitles?.();this.stopTitles=null;this.titleScope=null; this.unsub.forEach(fn=>fn()); this.unsub=[]; this.groupId=null; this.role=null; }
  ref(...parts) { return this.f.doc(this.db,...parts); }
  async listGroups() {
    const snapshot = await this.f.getDocs(this.f.collection(this.db,'users',this.user.uid,'groups'));
    return snapshot.docs.map(doc=>({id:doc.id,...doc.data()}));
  }
  async createGroup(name) {
    const id=crypto.randomUUID(), uid=this.user.uid, now=Date.now(), batch=this.f.writeBatch(this.db);
    batch.set(this.ref('groups',id),{name,ownerUid:uid,createdAt:now});
    batch.set(this.ref('groups',id,'members',uid),{uid,role:'admin',profileId:null,displayName:this.user.displayName || this.user.email?.split('@')[0] || '모임장',joinedAt:now,inviteCode:''});
    batch.set(this.ref('users',uid,'groups',id),{name,joinedAt:now});
    await batch.commit(); return id;
  }
  async joinGroup(code) {
    const invite = await this.f.getDoc(this.ref('invites',code));
    if (!invite.exists() || !invite.data().active || invite.data().expiresAt < Date.now()) throw new Error('초대 코드가 없거나 만료됐어요.');
    const {groupId,name}=invite.data(), uid=this.user.uid;
    const existing=await this.f.getDoc(this.ref('groups',groupId,'members',uid));
    if(!existing.exists()) {
      const batch=this.f.writeBatch(this.db), now=Date.now();
      batch.set(this.ref('groups',groupId,'members',uid),{uid,role:'member',profileId:null,displayName:this.user.displayName || this.user.email?.split('@')[0] || '멤버',joinedAt:now,inviteCode:code});
      batch.set(this.ref('users',uid,'groups',groupId),{name,joinedAt:now});
      await batch.commit();
    }
    if(existing.exists()){const index=this.ref('users',uid,'groups',groupId);await this.f.setDoc(index,{name,joinedAt:existing.data().joinedAt,hidden:false},{merge:true});}
    return groupId;
  }
  async watchGroup(id) {
    this.stop(); this.groupId=id;
    const version=this.watchVersion, watchingUid=this.user.uid;
    const member=await this.f.getDoc(this.ref('groups',id,'members',this.user.uid));
    const current=()=>version===this.watchVersion&&this.user?.uid===watchingUid;
    if(!current())return false;
    if(!member.exists()) { this.groupId=null; throw new Error('이 모임에 참여할 권한이 없어요.'); }
    this.role=member.data().role;
    const emit=(kind,data)=>{if(current())this.onData(kind,data);},fail=error=>{if(current())this.onError(error);};
    this.unsub.push(this.f.onSnapshot(this.ref('groups',id),doc=>emit('group',doc.data()),fail));
    for(const kind of ['players','matches','members','claims','activity']) {
      let query=this.f.collection(this.db,'groups',id,kind);
      if(kind==='activity') query=this.f.query(query,this.f.orderBy('createdAt','desc'),this.f.limit(100));
      this.unsub.push(this.f.onSnapshot(query,s=>emit(kind,s.docs.map(doc=>({id:doc.id,...doc.data()}))),fail));
    }
    return true;
  }
  watchHonors(admin,playerId){
    const scope=admin?'admin':'self:'+playerId;
    if(this.titleScope===scope)return;
    this.titleScope=scope;
    this.stopTitles?.();
    const group=this.groupId,uid=this.user.uid,version=this.watchVersion;
    const current=()=>version===this.watchVersion&&group===this.groupId&&uid===this.user?.uid&&scope===this.titleScope;
    const watch=(kind,ref,single=false)=>this.f.onSnapshot(ref,{includeMetadataChanges:true},snap=>{
      if(!current()||snap.metadata.fromCache)return;
      const docs=single?(snap.exists()?[snap]:[]):snap.docs;
      this.onData(kind,docs.map(d=>({...d.data(),id:d.id})));
    },error=>{if(current())this.onError(error)});
    const sub=[watch('badges',this.f.collection(this.db,'groups',group,'badges'))];
    if(admin)sub.push(watch('titleBooks',this.f.collection(this.db,'groups',group,'titleBooks')));
    else if(playerId)sub.push(watch('titleBooks',this.ref('groups',group,'titleBooks',playerId),true));
    this.stopTitles=()=>sub.forEach(f=>f());
  }
  async grantTitles(grants){
    // Only append. Two admins processing the same completed game cannot overwrite each other.
    const writes=grants.map(([id,keys])=>[this.ref('groups',this.groupId,'titleBooks',id),this.f.arrayUnion(...keys)]);
    while(writes.length){
      const batch=this.f.writeBatch(this.db);
      for(const [ref,keys] of writes.splice(0,8))batch.set(ref,{keys},{merge:true});
      await batch.commit();
    }
  }
  async equipTitle(id,key,pin=false){
    const ref=this.ref('groups',this.groupId,'badges',id);
    await this.f.runTransaction(this.db,async tx=>{
      const before=(await tx.get(ref)).data()||{};
      const next=changeDisplay(before,key,pin);
      if(next.pins.length||next.key)tx.set(ref,next);
      else tx.delete(ref);
    });
  }
  activity(batch,text) {
    batch.set(this.ref('groups',this.groupId,'activity',crypto.randomUUID()),{text,actorUid:this.user.uid,createdAt:Date.now()});
  }
  async savePlayer(player,isNew=false) {
    const batch=this.f.writeBatch(this.db), {id,...data}=player;
    batch.set(this.ref('groups',this.groupId,'players',id),{...data,updatedBy:this.user.uid,updatedAt:Date.now()});
    if(isNew && player.ownerUid===this.user.uid) batch.update(this.ref('groups',this.groupId,'members',this.user.uid),{profileId:id});
    this.activity(batch,`${player.name} · ${isNew?'멤버 등록':'라인별 티어 수정'}`);
    await batch.commit();
  }
  async archivePlayer(player) { await this.savePlayer({...player,archived:!player.archived}); }
  async saveMatch(match) {
    const batch=this.f.writeBatch(this.db), {id,...data}=match;
    batch.set(this.ref('groups',this.groupId,'matches',id),{...data,updatedBy:this.user.uid});
    this.activity(batch,`경기 ${match.result ? '결과 기록' : '확정'}`); await batch.commit();
  }
  async setMatchDeleted(id,deleted) {
    if(typeof deleted!=='boolean')throw new Error('경기 삭제 상태를 확인해주세요.');
    const groupId=this.groupId,uid=this.user.uid,ref=this.ref('groups',groupId,'matches',id),activityRef=this.ref('groups',groupId,'activity',crypto.randomUUID());
    await this.f.runTransaction(this.db,async tx=>{
      const snapshot=await tx.get(ref);if(!snapshot.exists())throw new Error('경기 기록을 찾지 못했어요.');
      if(isDeletedMatch(snapshot.data())===deleted)return;
      tx.update(ref,{deleted,updatedBy:uid});
      tx.set(activityRef,{text:deleted?'경기 기록 삭제':'경기 기록 복원',actorUid:uid,createdAt:Date.now()});
    });
  }
  async permanentlyDeleteMatch(id) {
    const groupId=this.groupId,uid=this.user.uid,ref=this.ref('groups',groupId,'matches',id),activityRef=this.ref('groups',groupId,'activity',crypto.randomUUID());
    await this.f.runTransaction(this.db,async tx=>{
      const snapshot=await tx.get(ref);requireDeletedMatch(snapshot.exists()?snapshot.data():null);
      tx.delete(ref);
      tx.set(activityRef,{text:'삭제한 경기 기록 영구 삭제',actorUid:uid,createdAt:Date.now()});
    });
  }
  async setMatchResult(id,result) {
    if(![null,'blue','red'].includes(result))throw new Error('경기 결과를 확인해주세요.');
    const groupId=this.groupId,uid=this.user.uid,ref=this.ref('groups',groupId,'matches',id),activityRef=this.ref('groups',groupId,'activity',crypto.randomUUID());
    await this.f.runTransaction(this.db,async tx=>{
      const snapshot=await tx.get(ref);requireActiveMatch(snapshot.exists()?snapshot.data():null);
      tx.update(ref,{result,updatedBy:uid});
      tx.set(activityRef,{text:result?'경기 결과 기록':'경기 결과 취소',actorUid:uid,createdAt:Date.now()});
    });
  }
  async saveMemo(id,base,memo){
    const uid=this.user.uid,ref=this.ref('groups',this.groupId,'matches',id);
    await this.f.runTransaction(this.db,async tx=>{
      const current=requireActiveMatch((await tx.get(ref)).data());
      if((current.memo||'')!==base)throw Error('다른 운영자가 메모를 수정했어요. 다시 열어 확인해주세요.');
      tx.update(ref,{memo,updatedBy:uid});
    });
  }
  async saveAnalysis(id,base,patch){
    const groupId=this.groupId,uid=this.user.uid,ref=this.ref('groups',groupId,'matches',id);
    const activity=this.ref('groups',groupId,'activity',crypto.randomUUID());
    await this.f.runTransaction(this.db,async tx=>{
      const current=requireActiveMatch((await tx.get(ref)).data());
      if(sameReport(current,patch))return; // Retry after a lost acknowledgement.
      if(!sameReport(current,base))throw Error('경기 기록이 변경됐어요. 다시 열어 확인해주세요.');
      const error=validateChampionPicks(current,patch.championPicks);
      if(error)throw Error(error);
      tx.update(ref,{...patch,updatedBy:uid});
      tx.set(activity,{text:'경기 결과 분석 저장',actorUid:uid,createdAt:Date.now()});
    });
    if(this.groupId!==groupId||this.user?.uid!==uid)throw Error('계정 또는 모임이 변경됐어요.');
    const check=await this.f.getDocFromServer(ref).catch(()=>{
      throw Error('서버 저장 결과를 확인하지 못했어요. 연결을 확인하고 다시 저장해주세요.');
    });
    const saved=requireActiveMatch(check.data());
    if(!sameReport(saved,patch))throw Error('서버의 경기 기록이 달라졌어요. 다시 열어 확인해주세요.');
  }
  async saveMatchChampions(id,draft,base={}) {
    const groupId=this.groupId,uid=this.user.uid,ref=this.ref('groups',groupId,'matches',id),activityRef=this.ref('groups',groupId,'activity',crypto.randomUUID());
    await this.f.runTransaction(this.db,async tx=>{
      const snapshot=await tx.get(ref);if(!snapshot.exists())throw new Error('경기 기록을 찾지 못했어요.');
      const match=requireActiveMatch(snapshot.data()),picks=mergeChampionPicks(match.championPicks||{},base,draft),error=validateChampionPicks(match,picks);
      if(error)throw new Error(error);
      tx.update(ref,{championPicks:picks,updatedBy:uid});
      tx.set(activityRef,{text:'경기 플레이 챔피언 기록',actorUid:uid,createdAt:Date.now()});
    });
  }
  async invite() {
    const code=crypto.randomUUID().replaceAll('-','').slice(0,20);
    const group=await this.f.getDoc(this.ref('groups',this.groupId));
    await this.f.setDoc(this.ref('invites',code),{groupId:this.groupId,name:group.data().name,createdBy:this.user.uid,expiresAt:Date.now()+7*86400000,active:true});
    return code;
  }
  async claim(playerId) {
    await this.f.setDoc(this.ref('groups',this.groupId,'claims',this.user.uid),{uid:this.user.uid,playerId,status:'pending',createdAt:Date.now()});
  }
  async resolveClaim(claim,approve) {
    await this.f.runTransaction(this.db,async tx=>{
      const requestRef=this.ref('groups',this.groupId,'claims',claim.uid), request=await tx.get(requestRef);
      if(!request.exists() || request.data().status!=='pending') throw new Error('이미 처리한 요청이에요.');
      if(approve) {
        const playerRef=this.ref('groups',this.groupId,'players',claim.playerId), memberRef=this.ref('groups',this.groupId,'members',claim.uid);
        const player=await tx.get(playerRef), member=await tx.get(memberRef);
        if(!player.exists() || player.data().ownerUid || member.data()?.profileId) throw new Error('이미 연결된 프로필이 있어요.');
        tx.update(playerRef,{ownerUid:claim.uid,updatedBy:this.user.uid,updatedAt:Date.now()});
        tx.update(memberRef,{profileId:claim.playerId});
      }
      tx.update(requestRef,{status:approve?'approved':'rejected'});
    });
  }
  async appendSeason(event,length) {
    const ref=this.ref('groups',this.groupId);
    await this.f.runTransaction(this.db,async tx=>{
      const events=(await tx.get(ref)).data().seasonEvents||[];
      if(events.length!==length)throw Error('시즌이 변경됐어요. 다시 확인해주세요.');
      tx.update(ref,{seasonEvents:[...events,event]});
    });
  }
  async rename(name) { await this.f.updateDoc(this.ref('groups',this.groupId),{name}); }
  async setRole(uid,role) { await this.f.updateDoc(this.ref('groups',this.groupId,'members',uid),{role}); }
}
