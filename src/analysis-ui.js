import {ScanSession,stats,damageWarnings} from './scan-session.js';
import {champions} from './champions.js';
import {LANES} from './domain.js';
import {matchEntries} from './match-stats.js';
import {scoreDetail,scoreLabel} from './score-view.js';
import {ranked} from './insights.js';
import {compare} from './record-view.js';
import {fields,keys,mergeStats,prepareReport,reportRows} from './analysis.js';


const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const colors=['블루','레드'];
const option=(value,label,selected)=>`<option value="${esc(value)}" ${selected===value?'selected':''}>${esc(label)}</option>`;
const labels={board:'점수판',kda:'통계 KDA',...fields,gold:'골드 획득'};
const button=(id,label,style='ghost')=>`<button type="button" class="btn compact ${style}" data-scan="${id}">${label}</button>`;
const championOptions=champions.map(c=>option(c.id,c.name)).join('');
export function openAnalysis(modal,showModal,match,players,save,prior,manual=false){
  let scan,suggestPlayers;
  const load=async()=>{({scan,suggestPlayers}=await import('./capture-scan.js'))};
  const entries=matchEntries(match),saved=reportRows(match);
  let session=new ScanSession(),data=session.data,rows=[],stream=null,video=null,timer=null,busy=false,reverse=false,closed=false,revision=0;
  showModal(manual?'경기 기록 수정':'경기 결과 자동 분석',`<div class="scanner">
    <p class="note">한국어 PC 클라이언트 · 점수판 전체를 먼저 보여주세요. 통계 탭에서 천천히 내리면 상세 수치도 읽어요. 이미지는 이 기기에서만 처리해요.</p>
    <div class="scan-tools">${button('share','화면 공유 시작','primary')}${button('files','이미지 추가')}<input type="file" accept="image/png,image/jpeg,image/webp" multiple hidden><span class="note">Ctrl+V 붙여넣기 가능</span>${button('reset','다시 시작')}</div>
    <div class="scan-progress" aria-live="polite"></div>
    <p class="scan-message" role="status"></p>
    <div class="scan-body"></div>
    </div>`,
    `<span id="match-error" role="alert" class="inline-error"></span><span class="note">활약도는 참고용이며 내전 점수에 반영되지 않아요.</span><div>${button('cancel','닫기')}${button('review','결과 검토','primary')}</div>`);
  modal.classList.add('scan-dialog');
  const q=s=>modal.querySelector(s),root=q('.scanner'),body=q('.scan-body'),file=q('input[type=file]');
  const act=s=>q('[data-scan="'+s+'"]'),winner=()=>q('#scan-winner'),time=()=>q('#scan-time');
  const alive=()=>!closed&&modal.open&&root.isConnected;
  const message=text=>{if(alive())q('.scan-message').textContent=text};
  if(manual){
    root.classList.add('manual-stats');
    q('.scanner > .note').textContent='승리 팀, 시간, 챔피언과 스탯을 수정할 수 있어요. 좌우로 밀어 모든 항목을 확인하세요. 필수 항목은 KDA, CS, 골드와 챔피언이에요.';
  }
  function stop(){
    clearTimeout(timer);
    stream?.getTracks().forEach(track=>track.stop());stream=null;
    if(video){video.srcObject=null;video=null}
    if(alive())act('share').textContent='화면 공유 시작';
  }
  const controller=new AbortController(),opts={signal:controller.signal};
  function cleanup(){
    closed=true;stop();controller.abort();observer.disconnect();modal.classList.remove('scan-dialog');
    data={};rows=[];body.replaceChildren();
  }
  const observer=new MutationObserver(()=>{if(!root.isConnected)cleanup()});
  observer.observe(modal,{childList:true});
  modal.addEventListener('close',cleanup,{once:true,signal:controller.signal});
  function progress(){
    body.inert=!!stream||busy;
    act('files').disabled=!!stream||busy;
    act('share').disabled=busy;
    act('review').disabled=!rows.length||!!stream||busy;
    if(manual)return;
    const view=session.view,target=session.target;
    const warnings=damageWarnings(view);
    const chips=stats.map(k=>{
      const count=view[k]?.filter(v=>v!=null).length||0;
      const active=k===target;
      const status=active?'재인식 중':count===10?'✓ 잠금':count?count+'/10':'대기';
      return `<button type="button" data-retry="${k}" class="${active?'active':count===10?'done':''}" ${stream||busy||!data.board?'disabled':''} aria-pressed="${active}">${labels[k]} · ${status}</button>`;
    });
    const verified=view.damage?.filter((v,i)=>v!=null&&['physical','magic','trueDamage'].every(k=>view[k]?.[i]!=null)).length||0;
    const hint=target?labels[target]+'만 다시 읽어요. 같은 항목을 눌러 취소할 수 있어요.':'공유 종료 후 항목을 누르면 해당 수치만 다시 읽어요. 직접 수정한 값은 유지돼요.';
    const html=`<span class="${data.board?'done':''}">점수판 · ${data.board?'✓ 잠금':'대기'}</span>${chips.join('')}
      <small>${hint} 딜량 합산 대조 ${verified}/10</small>
      ${warnings.length?`<strong>통계 화면 왼쪽부터 ${warnings.join(', ')}번째 딜량과 물리·마법·고정 피해 합계가 달라요. 원본을 확인해주세요.</strong>`:''}`;
    const panel=q('.scan-progress');
    if(panel.rendered!==html){panel.innerHTML=html;panel.rendered=html}
  }
  function draw(result='',duration=''){
    progress();act('review').textContent='결과 검토';
    if(!rows.length){
      body.innerHTML='<div class="scan-empty">점수판 1장으로 시작할 수 있어요.<br>상세 통계 이미지는 여러 장을 한꺼번에 추가해도 돼요.</div>';return;
    }
    body.innerHTML=`<div class="scan-tools"><label>승리 팀 <select id="scan-winner">${option('','선택',result)}${option('blue','블루',result)}${option('red','레드',result)}</select></label>
      <label>경기 시간 <input id="scan-time" placeholder="분:초" maxlength="6" value="${esc(duration)}"></label>${button('swap','팀 전환')}<span class="note">닉네임 이미지와 참가자, 챔피언, 숫자를 확인해주세요. 좌우로 밀면 상세 수치가 보여요.</span></div>
      <div class="scan-grid"><table><thead><tr><th>${manual?'참가자':'점수판'}</th><th>참가자 · 라인</th><th>챔피언</th>${keys.map(k=>`<th>${fields[k]}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r,i)=>{
        const side=Math.floor(i/5);
        return `<tr class="${side?'red':'blue'}"><td><span>${colors[side]} ${i%5+1}</span></td>
          <td><select aria-label="${i+1}번 참가자" data-field="id">${option('','멤버 선택',r.id)}${entries.slice(side*5,side*5+5).map(({player},j)=>option(player.id,player.name+' · '+LANES[j].name,r.id)).join('')}</select></td>
          <td><select aria-label="${i+1}번 챔피언" data-field="champ">${option('','선택')}${championOptions}</select></td>
          ${keys.map((k,j)=>`<td><input type="number" min="0" max="${j<3?999:999999}" data-field="${k}" aria-label="${i+1}번 ${fields[k]}" value="${r[k]??''}" placeholder="${j<5?'필수':'—'}"></td>`).join('')}</tr>`;
      }).join('')}</tbody></table></div><div class="scan-preview"></div>`;
    body.querySelectorAll('tbody tr').forEach((tr,i)=>{
      const r=rows[i];
      if(manual){
        tr.cells[0].textContent=colors[Math.floor(i/5)]+' · '+entries[i].player.name;
        tr.querySelector('[data-field=id]').disabled=true;
      }
      if(r.crop)tr.cells[0].append(r.crop);
      tr.querySelector('[data-field=champ]').value=r.champ||'';
    });
  }
  function collect(){
    body.querySelectorAll('.scan-grid tbody tr').forEach((tr,i)=>{
      tr.querySelectorAll('[data-field]').forEach(el=>rows[i][el.dataset.field]=el.value);
    });
  }
  function refresh(){
    if(!data.board){progress();message('상세 통계를 읽었어요. 같은 경기의 점수판 전체를 추가해주세요.');return}
    const target=session.target;
    if(session.needsLink){
      progress();message('수치를 읽었어요. 참가자를 연결하려면 같은 경기 통계의 KDA 또는 골드 획득 행도 보여주세요.');return;
    }
    if(target&&!session.finish()){
      progress();message(labels[target]+'을 확인하지 못했어요. 기존 값은 유지돼요. 해당 행을 다시 보여주세요.');return;
    }
    collect();
    const previous=winner()?.value,duration=time()?.value;
    const draft=rows;
    const merged=mergeStats(data);
    const guesses=draft.length?[]:suggestPlayers(merged,entries.map(({player})=>players.find(p=>p.id===player.id)||player));
    rows=merged.map((r,i)=>({...r,id:r.id||guesses[i]||''}));
    if(reverse)rows=rows.slice(5).concat(rows.slice(0,5));
    let changed=0;
    rows.forEach((r,i)=>{
      const old=draft[i];
      if(!old)return;
      const scannedDamage=r.damage;
      for(const key of ['champ','id',...keys]){
        const replace=key===target&&key!=='gold';
        if(target&&!['gold','kda'].includes(target)&&!replace){r[key]=old[key];continue}
        if(!old.edited?.has(key)&&r[key]!=null&&(replace||old[key]==null||old[key]==='')){
          if(replace)changed++;
        }else r[key]=old[key];
      }
      if(old.edited?.has('damage')||Number(r.damage)!==scannedDamage||target!=='damage'&&old.damageCheck)r.damageCheck=old.damageCheck;
      r.edited=old.edited;
    });
    draw(previous??data.board.winner,duration??data.board.time);
    if(target&&!['gold','kda'].includes(target)){
      message(labels[target]+' 적용 가능 '+changed+'/10명 · 수동 수정값은 유지해요. 연결이 안 되면 같은 경기의 KDA 또는 골드 획득 행을 추가해주세요.');return;
    }
    message('인식 결과는 추정값이에요. 승리 팀과 멤버 연결을 확인한 뒤 검토해주세요.');
  }
  function accept(source,live=false){
    const seen=session.add(scan(source),live);
    progress();return seen;
  }
  async function files(list){
    if(busy||stream||!list.length)return;
    if(list.length>12)throw Error('한 번에 최대 12장까지 추가해주세요.');
    busy=true;progress();
    const version=revision;
    let count=0;
    try{
      await load();
      for(const f of list){
        if(!/^image\/(png|jpeg|webp)$/.test(f.type)||f.size>16*1024*1024)continue;
        message('이미지를 분석하고 있어요…');
        const image=await createImageBitmap(f).catch(()=>null);
        if(!image)continue;
        try{if(!alive()||version!==revision)return;if(accept(image))count++}finally{image.close()}
      }
      if(count)refresh();
      if(count<list.length)message(`${list.length}장 중 ${count}장을 읽었어요. 인식되지 않은 화면은 원본 크기의 PNG로 다시 시도해주세요.`);
    }finally{busy=false;if(alive())progress()}
  }
  async function share(){
    if(stream){stop();refresh();return}
    if(!navigator.mediaDevices?.getDisplayMedia)throw Error('이 브라우저는 화면 공유를 지원하지 않아요. 이미지를 추가해주세요.');
    const v=++revision;
    const capture=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'window'},audio:false});
    if(!alive()||v!==revision||stream){capture.getTracks().forEach(t=>t.stop());return}
    stream=capture;session.previous={};let lastFrame=-1;
    video=document.createElement('video');video.muted=true;
    video.srcObject=stream;act('share').textContent='공유 종료 후 검토';progress();
    const finish=()=>{
      if(!alive()||capture!==stream)return;
      stop();refresh();
      if(!data.board)message('점수판 전체가 필요해요. 원본 이미지를 추가하거나 다시 공유해주세요.');
    };
    capture.getVideoTracks()[0].addEventListener('ended',finish,{once:true});
    try{await Promise.all([load(),video.play()])}catch{finish();return}
    const until=Date.now()+120000;
    function frame(){
      if(!alive()||stream!==capture)return;
      try{
        if(video.readyState>=2&&video.currentTime>lastFrame){lastFrame=video.currentTime;accept(video,true)}
        if(Date.now()>until||session.complete)return finish();
        message(session.needsLink?'통계에서 KDA 또는 골드 획득 행도 보여주세요.':data.board?'점수판 인식 완료 · 통계 탭을 열고 각 구간에서 2초씩 멈춰주세요.':'공유 중 · 점수판 전체를 보여주세요. 최대 2분 후 자동 종료돼요.');
        timer=setTimeout(frame,700);
      }catch{finish();message('화면을 읽을 수 없어 공유를 종료했어요. 이미지를 추가해주세요.')}
    }
    frame();
  }
  function changes(patch){
    const after=reportRows({...match,...patch});
    const format=v=>v==null||v===''?'—':String(v);
    const diff=(name,a,b)=>format(a)===format(b)?'':`<li>${esc(name)} · ${esc(format(a))} → ${esc(format(b))}</li>`;
    const team=v=>({blue:'블루',red:'레드'})[v];
    const champ=id=>champions.find(c=>c.id===id)?.name;
    const lines=[diff('승리 팀',team(match.result),team(patch.result)),diff('경기 시간',saved[0]?.time,after[0].time)];
    after.forEach((row,i)=>{
      const name=entries[i].player.name;
      lines.push(diff(name+' 챔피언',champ(match.championPicks?.[row.id]),champ(row.champ)));
      if(saved.length)for(const key of keys)lines.push(diff(name+' '+fields[key],saved[i][key],row[key]));
    });
    if(!saved.length)lines.push('<li>참가자 10명의 상세 스탯 추가</li>');
    if(!lines.some(Boolean))throw Error('변경된 내용이 없어요.');
    return `<section class="scan-changes"><b>저장 전 변경 사항</b><ul>${lines.join('')}</ul></section>`;
  }
  function resetPreview(){
    if(!alive())return;
    act('review').textContent='결과 검토';q('#match-error').textContent='';
    if(q('.scan-preview'))q('.scan-preview').innerHTML='';
  }
  async function run(fn){
    if(!alive())return;
    q('#match-error').textContent='';
    try{await fn()}catch(e){if(alive())q('#match-error').textContent=e.name==='NotAllowedError'?'화면 공유가 취소되었거나 허용되지 않았어요.':e.message}
  }
  root.addEventListener('input',e=>{
    const field=e.target.dataset.field;
    if(field){
      const row=rows[e.target.closest('tr').sectionRowIndex];
      (row.edited??=new Set()).add(field);
    }
    resetPreview();
  },opts);
  file.addEventListener('change',()=>{const list=[...file.files];file.value='';run(()=>files(list))},opts);
  document.addEventListener('paste',e=>{if(!manual&&alive()&&e.clipboardData?.files.length){e.preventDefault();run(()=>files([...e.clipboardData.files]))}},opts);
  window.addEventListener('pagehide',stop,opts);
  modal.addEventListener('click',e=>{
    const preview=e.target.closest('[data-preview-score]');
    if(preview){
      const el=q('.score-preview');
      el.innerHTML=q('#score-'+preview.dataset.previewScore).innerHTML;
      el.scrollIntoView({block:'nearest'});return;
    }
    const retry=e.target.closest('[data-retry]')?.dataset.retry;
    if(retry&&data.board&&!busy&&!stream){
      session.retry(session.target===retry?'':retry);
      resetPreview();progress();
      message(session.target?labels[retry]+' 행을 화면 공유하거나 이미지로 추가해주세요. 통계의 KDA 또는 골드 획득 행도 필요해요.':'재인식을 취소했어요.');return;
    }
    const action=e.target.closest('[data-scan]')?.dataset.scan;
    if(!action||busy||manual&&!['cancel','review'].includes(action))return;
    if(stream&&!['share','cancel','reset'].includes(action))return;
    run(async()=>{
      if(action==='cancel')return modal.close();
      if(action==='reset'){revision++;stop();session=new ScanSession();data=session.data;rows=[];reverse=false;draw();message('');return}
      if(action==='files'){if(stream)throw Error('먼저 화면 공유를 종료해주세요.');return file.click()}
      if(action==='share')return share();
      collect();
      if(action==='swap'){
        reverse=!reverse;rows=rows.slice(5).concat(rows.slice(0,5));
        draw(({blue:'red',red:'blue'})[winner().value],time().value);return;
      }
      if(action!=='review'||stream)return;
      const patch=prepareReport(match,rows,winner().value,time().value.trim());
      if(!q('.scan-preview').children.length){
        q('.scan-preview').innerHTML=(manual?changes(patch):'')+summary({...match,...patch},true,false,prior);
        act('review').textContent='확인 후 저장';q('.scan-preview').scrollIntoView({block:'nearest'});return;
      }
      if(!confirm(manual?'검토한 변경 사항을 이 경기에 저장할까요?':'승패와 챔피언, 수치를 이 내용으로 저장할까요? 기존 경기 결과가 있으면 교체돼요.'))return;
      busy=true;progress();
      const close=q('[data-action=close-modal]');
      close.disabled=act('cancel').disabled=true;
      act('review').textContent='저장 확인 중…';
      try{await save(patch);if(alive())modal.close()}
      catch(error){
        if(error.code==='permission-denied')throw Error('저장 권한을 확인할 수 없어요. 운영자 계정인지 확인해주세요.');
        if(error.code==='unavailable')throw Error('서버에 연결되지 않았어요. 연결을 확인하고 다시 저장해주세요.');
        throw error;
      }finally{
        busy=false;
        if(alive()){
          close.disabled=act('cancel').disabled=false;
          act('review').textContent='확인 후 저장';progress();
        }
      }
    });
  },opts);
  if(manual){
    rows=saved.length?saved.map(row=>({...row})):entries.map(({player})=>({id:player.id,champ:match.championPicks?.[player.id]}));
    draw(match.result,saved[0]?.time);return;
  }
  if(saved.length)data.board={rows:saved.map(({k,d,assists,cs,gold,id,champ})=>({k,d,assists,cs,gold,id,champ}))};
  rows=saved;draw(match.result,saved[0]?.time);
  if(saved.length)message('저장된 분석이에요. 상세 통계로 빈칸을 채우거나 항목을 눌러 다시 읽을 수 있어요. 점수판을 교체하려면 다시 시작을 눌러주세요.');
}

export function summary(match,open=false,statsOnly=false,prior){
  const rows=ranked(match,prior);if(!rows.length)return '';
  const review=rows.filter(r=>r.warning).map(r=>esc(r.name)).join(' · ');
  const leaders=rows.filter(r=>r.award).map(r=>r.award+(r.provisional?'(잠정) ':' ')+esc(r.name)).join(' · ');
  return `<details class="scan-summary" ${open?'open':''}><summary>개인 활약도 · ${esc(rows[0].time)} ${match.result?(match.result==='blue'?'블루 승리':'레드 승리'):''} ${leaders}</summary>
    ${review?`<p class="score-warning">통계 원본 확인 권장 · ${review}</p>`:''}
    ${statsOnly?'':compare(rows)}
    <p class="note">점수를 누르면 평가 근거가 보여요. 10점 만점 · 승리 팀 1위 MVP · 패배 팀 1위 ACE · 개인 활약도는 내전 티어에 반영되지 않아요.</p>
    <div class="scan-grid"><table><thead><tr><th>순위</th><th>멤버</th><th>활약도</th><th>추정 백분위</th><th>신뢰도</th><th>킬 관여</th>${keys.map(k=>`<th>${fields[k]}</th>`).join('')}</tr></thead><tbody>
    ${[...rows].sort((a,b)=>a.rank-b.rank).map(r=>`<tr class="${r.team}"><td>${r.rank}</td><td>${esc(r.name)}</td><td><button type="button" class="score-btn" ${statsOnly?`data-action="score-detail" data-id="${esc(match.id)}" data-index="${r.i}"`:`data-preview-score="${r.i}"`}>${scoreLabel(r)}</button></td><td>상위 ${r.top}%</td><td>${r.confidence}</td><td>${r.kp}%</td>${keys.map(k=>`<td>${r[k]?.toLocaleString()??'—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${statsOnly?'':`<div class="score-preview"></div>${rows.map(r=>`<template id="score-${r.i}">${scoreDetail(r)}</template>`).join('')}`}</details>`;
}
