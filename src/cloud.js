// Only Firebase's public web configuration belongs in the browser. No Admin SDK keys.
export class CloudStore {
  constructor(onAuth, onData, onError) { this.onAuth=onAuth; this.onData=onData; this.onError=onError; this.unsub=[]; }
  async init() {
    const response = await fetch('./firebase.config.json', {cache:'no-store'});
    this.config = await response.json();
    if (!this.config.apiKey || !this.config.projectId) return false;
    const version = '13.4.0';
    const [app, auth, db] = await Promise.all(['app','auth','firestore'].map(name=>import(`https://www.gstatic.com/firebasejs/${version}/firebase-${name}.js`)));
    this.a=auth; this.f=db; this.app=app.initializeApp(this.config); this.auth=auth.getAuth(this.app); this.db=db.getFirestore(this.app);
    auth.onAuthStateChanged(this.auth, user=>{this.user=user; if(!user)this.stop(); this.onAuth(user);});
    return true;
  }
  async googleLogin() { return this.a.signInWithPopup(this.auth,new this.a.GoogleAuthProvider()); }
  async emailLogin(email,password,signup=false) {
    return signup ? this.a.createUserWithEmailAndPassword(this.auth,email,password) : this.a.signInWithEmailAndPassword(this.auth,email,password);
  }
  async logout() { return this.a.signOut(this.auth); }
  stop() { this.unsub.forEach(fn=>fn()); this.unsub=[]; this.groupId=null; this.role=null; }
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
    return groupId;
  }
  async watchGroup(id) {
    this.stop(); this.groupId=id;
    const member=await this.f.getDoc(this.ref('groups',id,'members',this.user.uid));
    if(!member.exists()) { this.groupId=null; throw new Error('이 모임에 참여할 권한이 없어요.'); }
    this.role=member.data().role;
    this.unsub.push(this.f.onSnapshot(this.ref('groups',id),doc=>this.onData('group',doc.data()),this.onError));
    for(const kind of ['players','matches','members','claims','activity']) {
      let query=this.f.collection(this.db,'groups',id,kind);
      if(kind==='activity') query=this.f.query(query,this.f.orderBy('createdAt','desc'),this.f.limit(100));
      this.unsub.push(this.f.onSnapshot(query,s=>this.onData(kind,s.docs.map(doc=>({id:doc.id,...doc.data()}))),this.onError));
    }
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
  async rename(name) { await this.f.updateDoc(this.ref('groups',this.groupId),{name}); }
  async setRole(uid,role) { await this.f.updateDoc(this.ref('groups',this.groupId,'members',uid),{role}); }
}
