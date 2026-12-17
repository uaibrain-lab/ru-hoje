// Bandeco QA v2.6.0-RC1: público somente via Rules; exclusões cliente proibidas.
// O sorteio oficial continua exclusivo do executor privado e não é autorizado em produção.
import {$,make,DEMO,state,note,openModal,closeModal,showSaveResult,button,visibilityIcon,trashIcon,localizedDate,plural,service,safePosterDataUrl,tagLabel,hooks} from './festas-shared.js';
import {initOnibus,activateOnibus} from './onibus.js';
import {initNav} from './nav.js';
import {uiState} from './ui-state.js';
import {clean,cleanRules,handle,httpsUrl,normalizeTicketUrl,maskName,normalizeTags,EVENT_TAGS,csvSafe,validateEvent,drawEligible,encryptPrivate,decryptPrivate,drawAtMs} from './festas-core.js';
async function localHandleFingerprint(uid,instagram){
  const buffer=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`${uid}:${instagram}`));
  return Array.from(new Uint8Array(buffer)).map(x=>x.toString(16).padStart(2,'0')).join('');
}
function festaActionIcon(kind){
  const paths={
    ticket:'<path d="M3 7.5C5 7.5 5.5 6 5.5 4.5h13v3c-2.3 0-2.3 4 0 4v3H5.5c0-1.7-.5-3-2.5-3v-4Z"></path><path d="M12 5v8" stroke-dasharray="2 3"></path>',
    gift:'<rect x="3" y="8" width="18" height="13" rx="2"></rect><path d="M12 8v13M3 12h18M12 8H8.5a2.5 2.5 0 1 1 2.5-2.5C11 7 12 8 12 8Zm0 0h3.5A2.5 2.5 0 1 0 13 5.5C13 7 12 8 12 8Z"></path>'
  };
  const span=make('span','festa-action-icon');span.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[kind]||''}</svg>`;return span;
}
function festaActionChevron(){const span=make('span','festa-action-chevron');span.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m9 5 7 7-7 7"></path></svg>';return span;}
function festaAction(label,kind,cls,action){const b=button('',`festa-action ${cls}`,action);b.append(festaActionIcon(kind),make('span','festa-action-label',label),festaActionChevron());return b;}
function festaTicketAction(label,kind,cls){const a=make('a',`festa-action ${cls}`);a.append(festaActionIcon(kind),make('span','festa-action-label',label),festaActionChevron());return a;}
function festaMetaIcon(kind){
  const paths={
    date:'<rect x="3" y="4" width="18" height="17" rx="2"></rect><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"></path>',
    time:'<circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path>',
    place:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"></path><circle cx="12" cy="10" r="2.5"></circle>'
  };
  const span=make('span','festa-meta-icon');span.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths[kind]||''}</svg>`;return span;
}
function festaMetaItem(kind,value,extraClass=''){
  if(!value)return null;const item=make('span',`festa-meta-item${extraClass?' '+extraClass:''}`);item.append(festaMetaIcon(kind),make('span','',value));return item;
}
function festaMeta(startsAt,place){
  const meta=make('div','festa-meta');const [ymd,hm]=String(startsAt||'').split('T');const parts=(ymd||'').split('-');
  const date=parts.length===3&&parts.every(Boolean)?`${parts[2]}/${parts[1]}`:'';const time=hm||'';
  const dateTime=make('div','festa-meta-row');const dateItem=festaMetaItem('date',date);const timeItem=festaMetaItem('time',time);if(dateItem)dateTime.append(dateItem);if(dateItem&&timeItem){const separator=make('span','festa-meta-separator');separator.setAttribute('aria-hidden','true');dateTime.append(separator);}if(timeItem)dateTime.append(timeItem);if(dateTime.childElementCount)meta.append(dateTime);
  const placeItem=festaMetaItem('place',place,'festa-meta-location');if(placeItem)meta.append(placeItem);return meta;
}
function notifyInternoShown(){
  const page=$('interno-page'),iframe=$('interno-frame');
  if(!page||page.hidden||!iframe?.contentWindow)return;
  requestAnimationFrame(()=>iframe.contentWindow?.postMessage({type:'bandeco:interno:shown'},window.location.origin));
}
function publicEventsActive(){return !document.hidden && !$('festas-page').hidden;}
function stopPublicEventsListener(){
  state.eventsGeneration++;
  if(state.eventsUnsubscribe){state.eventsUnsubscribe();state.eventsUnsubscribe=null;}
}
async function refreshEvents(){
  if(DEMO){state.events=state.demoEvents.filter(e=>e.published && !e.archived).sort((a,b)=>String(a.startsAt).localeCompare(String(b.startsAt)));renderEvents();return;}
  if(!publicEventsActive() || state.eventsUnsubscribe)return;
  const generation=++state.eventsGeneration;
  try{
    const {db,dbMod}=await service();
    if(generation!==state.eventsGeneration || !publicEventsActive())return;
    const q=dbMod.query(dbMod.collection(db,'events'),dbMod.where('published','==',true),dbMod.where('archived','==',false),dbMod.limit(40));
    state.eventsUnsubscribe=dbMod.onSnapshot(q,snap=>{
      if(generation!==state.eventsGeneration || !publicEventsActive())return;
      state.events=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(a.startsAt).localeCompare(String(b.startsAt)));
      note('festas-status','');renderEvents();
    },()=>{if(generation!==state.eventsGeneration)return;state.events=[];renderEvents({unavailable:true});});
  }catch(error){if(generation!==state.eventsGeneration)return;state.events=[];renderEvents({unavailable:true});}
}
function setPosterStatus(img,text,error=false){const status=img?.parentElement?.querySelector('.festa-poster-status');if(status){status.textContent='';status.dataset.error=String(error);status.hidden=true;}}
async function paintPoster(event,img){
  const cached=state.posterCache.get(event.id);
  if(cached){img.src=cached;img.hidden=false;setPosterStatus(img,'');return;}
  if(!event.hasUploadedPoster || DEMO)return;
  const readGeneration=state.posterReadGeneration;
  const adminRead=state.admin;
  setPosterStatus(img,'Carregando cartaz…');
  try{const svc=await service();const {db,adminDb,dbMod}=svc;
    // Cartazes ocultos/arquivados só são legíveis pelo admin. Visitantes continuam
    // usando a instância pública e só recebem cartazes de eventos publicados.
    const posterDb=state.admin?adminDb:db;
    const snap=await dbMod.getDoc(dbMod.doc(posterDb,'eventPosters',event.id));
    if(!snap.exists())throw new Error('Cartaz não encontrado.');const src=safePosterDataUrl(snap.data().imageDataUrl);
    if(!src)throw new Error('Cartaz inválido ou fora do limite.');
    if(img.isConnected && readGeneration===state.posterReadGeneration && (!adminRead || state.admin)){state.posterCache.set(event.id,src);img.src=src;img.hidden=false;setPosterStatus(img,'');}
  }catch(error){if(img.isConnected && readGeneration===state.posterReadGeneration && (!adminRead || state.admin)){img.hidden=false;img.classList.add('festa-poster-fallback');setPosterStatus(img,'Não foi possível carregar este cartaz. Tente novamente no painel.',true);if(state.admin)note('admin-status','Não foi possível carregar o cartaz salvo. Selecione o arquivo novamente para tentar outra vez.',true);}}
}
function publicRaffleFingerprint(){
  const now=Date.now();
  return state.events.filter(e=>e.raffleStatus==='open').map(e=>{
    const deadline=DEMO?Date.parse(`${e.drawAt||''}:00-03:00`):drawAtMs(e);
    return `${e.id}:${Number.isFinite(deadline)?Number(now>=deadline):'sem-data'}`;
  }).join('|');
}
function renderEvents({unavailable=false}={}){
  state.publicRaffleFingerprint=publicRaffleFingerprint();
  const root=$('festas-list');root.replaceChildren();
  if(!state.events.length){
    root.append(unavailable
      ?uiState({kind:'error',title:'Não foi possível carregar as festas',text:'Verifique sua conexão e tente de novo.',onRetry:()=>{void refreshEvents();}})
      :uiState({icon:'party',title:'Nenhuma festa disponível',text:'Quando uma nova festa for publicada, ela aparece aqui.'}));
    return;
  }
  for(const e of state.events){
    const card=make('article','festa-card festa-card--compact');
    const hasPoster=(DEMO && e.posterDataUrl) || e.hasUploadedPoster || httpsUrl(e.posterUrl);
    const main=make('div',hasPoster?'festa-card-main festa-card-main--with-poster':'festa-card-main festa-card-main--no-poster');
    const content=make('div','festa-card-content');
    content.append(make('h3','festa-card-title',clean(e.name)),make('p','festa-card-organizer',clean(e.organizer)));
    content.append(festaMeta(e.startsAt,clean(e.place)));
    if(e.description){
      const description=make('details','festa-description-details');
      description.append(make('summary','','Sobre a festa'),make('p','festa-description-full',clean(e.description,700)));
      content.append(description);
    }
    const rawTags=normalizeTags(e.tags);const tags=make('div','festa-card-tags');
    rawTags.slice(0,4).forEach(t=>tags.append(make('span','festa-tag-chip',tagLabel(t))));
    if(rawTags.length>4){
      const more=button(`+${rawTags.length-4}`,'festa-tag-more',()=>{const expanded=more.dataset.expanded==='true';more.dataset.expanded=String(!expanded);more.textContent=expanded?`+${rawTags.length-4}`:'Menos';tags.querySelectorAll('[data-extra-tag]').forEach(el=>{el.hidden=expanded;});});
      more.type='button';more.setAttribute('aria-expanded','false');
      rawTags.slice(4).forEach(t=>{const chip=make('span','festa-tag-chip');chip.dataset.extraTag='true';chip.hidden=true;chip.textContent=tagLabel(t);tags.append(chip);});
      more.addEventListener('click',()=>more.setAttribute('aria-expanded',String(more.dataset.expanded==='true')));tags.append(more);
    }
    if(rawTags.length)content.append(tags);
    const actions=make('div','festa-card-actions--inline');const status=make('p','festa-card-status');
    const ticket=httpsUrl(e.ticketUrl);
    if(ticket){const a=festaTicketAction('Ingressos','ticket','festa-ticket-action festa-action-primary');a.href=ticket;a.target='_blank';a.rel='noopener noreferrer sponsored';actions.append(a);}
    const drawMs=DEMO?Date.parse(`${e.drawAt||''}:00-03:00`):drawAtMs(e);
    if(e.raffleStatus==='open' && Number.isFinite(drawMs) && Date.now()<drawMs){
      actions.append(festaAction('Sorteio','gift','festa-raffle-action festa-action-secondary',()=>openSignup(e)));
      status.textContent='';
    }else if(e.raffleStatus==='drawn')actions.append(festaAction('Resultados','gift','festa-result-action festa-action-secondary',()=>showResult(e)));
    else if(e.raffleStatus==='open')status.textContent=Number.isFinite(drawMs)&&Date.now()>=drawMs?'Aguardando resultado':'Inscrições abertas';
    else if(e.raffleStatus==='closed')status.textContent='Inscrições encerradas';
    main.append(content);
    if(actions.childElementCount)main.append(actions);
    if(status.textContent)main.append(status);
    if(hasPoster){
      const trigger=make('button','festa-poster-trigger');trigger.type='button';trigger.setAttribute('aria-label',`Abrir cartaz completo de ${clean(e.name)}`);
      const img=make('img','festa-art');img.alt=`Cartaz de ${clean(e.name)}`;img.loading='lazy';img.referrerPolicy='no-referrer';
      const inline=safePosterDataUrl(DEMO?e.posterDataUrl:'');
      if(inline)img.src=inline;else if(httpsUrl(e.posterUrl))img.src=httpsUrl(e.posterUrl);else img.hidden=true;
      trigger.append(img);
      const openPoster=()=>{const full=$('poster-full');full.src=img.currentSrc||img.src;full.alt=img.alt;$('poster-title').textContent=clean(e.name);openModal('poster-dialog');};
      trigger.addEventListener('click',openPoster);main.prepend(trigger);
      if(!DEMO && e.hasUploadedPoster)void paintPoster(e,img);
    }
    card.append(main);root.append(card);
  }
}
function setSignupStep(step){for(const name of ['rules','handle'])$('signup-step-'+name).hidden=name!==step;$('signup-form').hidden=step!=='profile';}
function participantDb(svc){return svc.participantDbs?.[state.participantSlot]||svc.db;}
function waitForAuthState(auth,authMod,predicate,timeout=7000){if(predicate(auth.currentUser))return Promise.resolve(auth.currentUser);return new Promise((resolve,reject)=>{let timer;const stop=authMod.onAuthStateChanged(auth,user=>{if(!predicate(user))return;clearTimeout(timer);stop();resolve(user);});timer=setTimeout(()=>{stop();reject(new Error('A nova sessão anônima não respondeu a tempo.'));},timeout);});}
function clearParticipantForm(){state.signupHandle='';state.participantUid='';$('signup-ig').value='';$('signup-name').value='';$('signup-email').value='';$('signup-marketing').checked=false;note('signup-result','');setSignupStep('handle');}
function closeParticipantSwitchPrompt(){const dialog=$('participant-switch-dialog');if(dialog)dialog.hidden=true;}
function openParticipantSwitchPrompt(){const dialog=$('participant-switch-dialog');if(!dialog)return;dialog.hidden=false;queueMicrotask(()=>$('participant-switch-cancel').focus());}
async function switchParticipant(){
  closeParticipantSwitchPrompt();const generation=++state.participantGeneration;
  if(DEMO){state.participantSlot=(state.participantSlot+1)%3;clearParticipantForm();note('signup-result','Você pode inscrever outra pessoa.');return;}
  try{
    const svc=await service();const oldSlot=state.participantSlot;const current=svc.participantAuths[oldSlot];const previousUid=current.currentUser?.uid||state.participantUid||'';
    if(current.currentUser)await svc.authMod.signOut(current);
    await waitForAuthState(current,svc.authMod,user=>!user);
    const nextSlot=(oldSlot+1)%svc.participantAuths.length;const next=svc.participantAuths[nextSlot];
    // A slot usada anteriormente também é encerrada antes de criar uma nova identidade.
    if(next.currentUser)await svc.authMod.signOut(next);
    await waitForAuthState(next,svc.authMod,user=>!user);
    const result=(await svc.authMod.signInAnonymously(next)).user;
    const fresh=await waitForAuthState(next,svc.authMod,user=>Boolean(user?.isAnonymous));
    if(generation!==state.participantGeneration)throw new Error('A troca de participante foi substituída por outra ação.');
    if(!fresh?.uid||fresh.uid===previousUid)throw new Error('Não foi possível criar uma identidade anônima diferente.');
    state.participantSlot=nextSlot;state.participantUid=fresh.uid;
    try{localStorage.setItem('bandeco:festas:participant-slot',String(nextSlot));}catch{}
    clearParticipantForm();note('signup-result','Você pode inscrever outra pessoa.');
  }catch(error){console.warn('Falha na troca de participante',error?.code||error?.name||'ERROR');note('signup-result','Não foi possível trocar de participante. A inscrição anterior foi mantida.',true);}
}
function openSignup(e){state.selected=e;state.signupHandle='';$('signup-event-terms').checked=false;$('signup-marketing').checked=false;$('signup-ig').value='';
  $('signup-title').textContent=`Sorteio · ${clean(e.name)}`;
  const rules=$('signup-rules');rules.replaceChildren(make('p','festa-rules-text',cleanRules(e.rulesText,1800)||'Regras ainda não configuradas.'),make('p','festa-draw-date',`Data do sorteio: ${localizedDate(e.drawAt)}`));
  note('signup-result','');setSignupStep('rules');openModal('signup-dialog');
}
function signupRulesNext(){if(!$('signup-event-terms').checked){note('signup-result','Confirme que leu as regras.',true);return;}
  note('signup-result','');setSignupStep('handle');}
function demoAddEntry(e,ig){let entries=state.demoEntries.get(e.id);if(!entries){entries=new Set();state.demoEntries.set(e.id,entries);}
  if(entries.has(ig)){note('signup-result','Você já está inscrito neste sorteio.');setSignupStep('done');return;}
  entries.add(ig);e.participantCount=entries.size;setSignupStep('done');note('signup-result','Inscrição confirmada! Boa sorte!');refreshEvents();
}
async function signupContinue(){const ig=handle($('signup-ig').value);if(!ig){note('signup-result','Informe um @ válido.',true);return;}state.signupHandle=ig;
  if(!DEMO){
    try{
       const svc=await service();const {participantAuths,authMod,dbMod}=svc;const db=participantDb(svc);const auth=participantAuths[state.participantSlot];
       const user=auth.currentUser?.isAnonymous?auth.currentUser:(await authMod.signInAnonymously(auth)).user;
      const uid=user.uid;
      state.participantUid=uid;
      const entry=await dbMod.getDoc(dbMod.doc(db,'events',state.selected.id,'entries',uid));
      if(entry.exists()){
        const ownHandle=localStorage.getItem('bandeco:festas:own:'+uid);
        const sameHandle=ownHandle===await localHandleFingerprint(uid,ig);
        if(!sameHandle){
          note('signup-result','Já existe uma inscrição. Para cadastrar outro @, escolha “Inscrever outra pessoa”.',true);
          openParticipantSwitchPrompt();return;
        }
        note('signup-result','Você já está inscrito neste sorteio.');setSignupStep('done');return;
      }
      const profile=await dbMod.getDoc(dbMod.doc(db,'eventProfiles',uid));
      // O @ no navegador não é autenticação; só reaproveita a inscrição na MESMA sessão anônima.
      const ownHandle=localStorage.getItem('bandeco:festas:own:'+uid);
      if(profile.exists()&&ownHandle===await localHandleFingerprint(uid,ig)){
        await joinWithOwner(uid);return;
      }
      $('signup-name').value='';$('signup-email').value='';$('signup-marketing').checked=false;
      note('signup-result','');
      setSignupStep('profile');return;
    }catch(err){note('signup-result','Não foi possível confirmar sua inscrição. Tente novamente.',true);return;}
  }
  if(state.demoProfiles.has(ig)){demoAddEntry(state.selected,ig);return;}
  $('signup-name').value='';$('signup-email').value='';$('signup-marketing').checked=false;note('signup-result','');setSignupStep('profile');
}
async function joinWithOwner(uid){
  const e=state.selected;if(!e)throw Error('Evento não encontrado.');
  const svc=await service();const {dbMod}=svc;const db=participantDb(svc);
  const ref=dbMod.doc(db,'events',e.id),entry=dbMod.doc(db,'events',e.id,'entries',uid);
  const profileSnap=await dbMod.getDoc(dbMod.doc(db,'eventProfiles',uid));
  const encryptedProfile=profileSnap.data()?.encrypted;
  if(!encryptedProfile)throw Error('Cadastro protegido não encontrado.');
  const already=await dbMod.runTransaction(db,async tx=>{
    const [eventSnap,entrySnap]=await Promise.all([tx.get(ref),tx.get(entry)]);
    if(entrySnap.exists())return true;
    if(!eventSnap.exists())throw Error('Festa indisponível.');
    const fresh=eventSnap.data();
    if(fresh.raffleStatus!=='open'||!fresh.published||!Number.isFinite(drawAtMs(fresh)))throw Error('Inscrições encerradas.');
    if(fresh.participantCount>=5000)throw Error('Limite de inscrições atingido.');
    tx.update(ref,{participantCount:fresh.participantCount+1});
    tx.set(entry,{createdAt:dbMod.serverTimestamp(),termsAcceptedAt:dbMod.serverTimestamp(),encryptedProfile});
    return false;
  });
  setSignupStep('done');note('signup-result',already?'Você já está inscrito neste sorteio.':'Inscrição confirmada! Boa sorte!');await refreshEvents();
}
async function signupSubmit(ev){ev.preventDefault();
  if(!DEMO){
    const ig=state.signupHandle,name=clean($('signup-name').value,100),email=clean($('signup-email').value,160);
    if(!ig||name.length<3||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){
      note('signup-result','Informe nome e e-mail válidos.',true);return;
    }
    $('signup-submit').disabled=true;
    try{
       const svc=await service();const {participantAuths,authMod,dbMod}=svc;const db=participantDb(svc);const auth=participantAuths[state.participantSlot];
       const uid=(auth.currentUser?.isAnonymous?auth.currentUser:(await authMod.signInAnonymously(auth)).user).uid;
      state.participantUid=uid;
      const response=await fetch('/assets/festas-public-key.json',{cache:'no-store'});
      if(!response.ok)throw Error('Chave pública não disponível.');
      const {key}=await response.json();
      if(!key?.n)throw Error('Chave de proteção ainda não configurada.');
      const encrypted=await encryptPrivate({instagram:ig,name,email,marketingConsent:$('signup-marketing').checked,
        acceptedAt:new Date().toISOString()},key);
      await dbMod.setDoc(dbMod.doc(db,'eventProfiles',uid),{encrypted,updatedAt:dbMod.serverTimestamp(),schemaVersion:1});
      // O texto do @ só fica neste dispositivo; no Firestore o identificador é cifrado.
      try{localStorage.setItem('bandeco:festas:own:'+uid,await localHandleFingerprint(uid,ig));}catch{}
      await joinWithOwner(uid);
    }catch(err){note('signup-result',['Inscrições encerradas.','Limite de inscrições atingido.'].includes(err?.message)?err.message:'Não foi possível concluir a inscrição. Tente novamente.',true);}
    finally{$('signup-submit').disabled=false;}return;
  }
  const name=clean($('signup-name').value,100),email=clean($('signup-email').value,160);
  if(name.length<3 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){note('signup-result','Informe nome e e-mail válidos.',true);return;}
  const ig=state.signupHandle;if(!ig||!state.selected)return;
  state.demoProfiles.set(ig,{instagram:ig,name,email,marketingConsent:$('signup-marketing').checked,createdAt:new Date().toISOString()});
  demoAddEntry(state.selected,ig);
}
function showResult(e){$('result-title').textContent=`Resultados · ${clean(e.name)}`;const root=$('result-body');root.replaceChildren();openModal('result-dialog');
  if(DEMO){const data=state.demoResults.get(e.id);if(!data){root.append(make('p','','Ainda não há resultados nesta demonstração.'));return;}
    root.append(make('p','festa-small',`${plural(data.participantCount,'inscrição','inscrições')} ${data.participantCount===1?'recebida':'recebidas'}.`));
    for(const [key,title] of [['winners','Ganhadores'],['alternates','Suplentes']]){root.append(make('h3','',title));if(!data[key].length)root.append(make('p','festa-small','Nenhum.'));
      data[key].forEach((x,i)=>root.append(make('p','',`${i+1}º · ${maskName(x.name)}`)));}return;}
  service().then(async({db,dbMod})=>{const snap=await dbMod.getDoc(dbMod.doc(db,'events',e.id,'results','official'));
    if(!snap.exists()||snap.data().status!=='published')throw new Error('Resultado ainda não publicado.');
    const data=snap.data();for(const [key,title] of [['winners','Ganhadores'],['alternates','Suplentes']]){root.append(make('h3','',title));(data[key]||[]).forEach((x,i)=>root.append(make('p','',`${i+1}º · ${clean(x.mask,80)}`)));}}
  ).catch(()=>root.append(make('p','','Resultado indisponível.')));
}
function demoScheduler(){if(!DEMO)return;
  for(const e of state.demoEvents){if(e.raffleStatus!=='open'||!e.drawAt||Date.now()<new Date(e.drawAt).getTime()||state.demoResults.has(e.id))continue;
    const people=[...(state.demoEntries.get(e.id)||[])].map(ig=>state.demoProfiles.get(ig)).filter(Boolean);
    if(!people.length)continue;
    const result=drawEligible(people,e.winnerCount,e.alternateCount);
    state.demoResults.set(e.id,{...result,participantCount:people.length,drawnAt:new Date().toISOString()});e.raffleStatus='drawn';refreshEvents();
    note('festas-status','Sorteio SIMULADO realizado nesta aba local. Um site fechado não poderia executá-lo.');
  }
}
// Troca de abas: ver nav.js. Aqui ficam só os efeitos específicos de Festas e Ônibus.
window.addEventListener('hub:tab:switched',event=>{
  const tab=event.detail.tab;
  if(tab==='festas')void refreshEvents();else stopPublicEventsListener();
  if(tab==='interno'){activateOnibus();if(!$('onibus-interno').hidden)notifyInternoShown();}
});
// O painel administrativo (festas-admin.js) só é baixado na primeira abertura.
let adminModule=null;
async function openAdminLazy(){
  try{
    adminModule??=import('./festas-admin.js').then(module=>{module.bindAdmin();return module;});
    await (await adminModule).openAdmin();
  }catch(error){
    adminModule=null;
    console.warn('Painel administrativo indisponível:',error?.name||'ERROR');
    note('festas-status','Não foi possível abrir o painel agora. Tente novamente.',true);
  }
}
hooks.refreshEvents=refreshEvents;
hooks.paintPoster=paintPoster;
function init(){
  // A porta visual não fornece privilégio: o backend checa um UID único.
  const portrait=document.querySelector('.identity img');
  const identity=document.querySelector('.identity');
  let taps=0, lastTap=0;
  portrait?.addEventListener('click',ev=>{
    ev.preventDefault();ev.stopPropagation();
    const now=performance.now();if(now-lastTap>2500)taps=0;lastTap=now;taps++;
    if(taps===5){const lock=$('admin-lock');lock.hidden=false;lock.focus();taps=0;}
  });
  // O texto do logotipo segue funcionando como link para o início.
  identity?.setAttribute('title','Ir para o cardápio');
  const side=$('bandeco-navigation'),collapse=$('sidebar-collapse');
  collapse?.addEventListener('click',()=>{
    const closed=side.classList.toggle('is-collapsed');
    collapse.setAttribute('aria-expanded',String(!closed));
    collapse.setAttribute('aria-label',closed?'Expandir menu lateral':'Recolher menu lateral');
    try{localStorage.setItem('bandeco:sidebar:v1',closed?'1':'0');}catch{}
  });
  try{if(localStorage.getItem('bandeco:sidebar:v1')==='1'){
    side.classList.add('is-collapsed');collapse?.setAttribute('aria-expanded','false');
    collapse?.setAttribute('aria-label','Expandir menu lateral');
  }}catch{}
  initOnibus();
  initNav();
  $('interno-frame')?.addEventListener('load',notifyInternoShown);
  for(const id of ['admin-lock','admin-login'])$(id).addEventListener('click',openAdminLazy);
  $('admin-save-dialog').querySelector('[data-close]').addEventListener('click',()=>closeModal('admin-save-dialog'));
  for(const id of ['signup-dialog','result-dialog','poster-dialog']){$(id).querySelector('[data-close]').addEventListener('click',()=>closeModal(id));}
  $('signup-rules-next').addEventListener('click',signupRulesNext);$('signup-continue').addEventListener('click',signupContinue);$('signup-form').addEventListener('submit',signupSubmit);
  $('signup-switch-participant')?.addEventListener('click',openParticipantSwitchPrompt);$('participant-switch-cancel')?.addEventListener('click',closeParticipantSwitchPrompt);$('participant-switch-cancel-x')?.addEventListener('click',closeParticipantSwitchPrompt);$('participant-switch-continue')?.addEventListener('click',()=>switchParticipant());
  if(DEMO)setInterval(demoScheduler,1000);
  else {setInterval(()=>{
    if(publicEventsActive() && state.publicRaffleFingerprint!==publicRaffleFingerprint())renderEvents();
  },15000);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopPublicEventsListener();else if(publicEventsActive())void refreshEvents();});}
}
init();
