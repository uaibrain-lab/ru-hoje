// Painel administrativo de Festas. Carregado sob demanda por festas.js (import dinâmico),
// então visitantes comuns não baixam nem executam este código.
import {$,make,DEMO,state,note,openModal,closeModal,showSaveResult,button,visibilityIcon,trashIcon,localizedDate,plural,service,safePosterDataUrl,tagLabel,hooks} from './festas-shared.js';
import {clean,cleanRules,httpsUrl,normalizeTicketUrl,normalizeTags,EVENT_TAGS,csvSafe,validateEvent,drawEligible,decryptPrivate,drawAtMs} from './festas-core.js';
async function optimizePoster(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>3_000_000)throw new Error('Use PNG, JPG ou WebP com até 3 MB.');
  const image=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d',{alpha:false});
    if(!ctx)throw new Error('Este navegador não permite otimizar imagens.');
    for(const maxSide of [1100,950,800,650,500]){
      const scale=Math.min(1,maxSide/Math.max(image.width,image.height));
      canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
      ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for(const quality of [.82,.7,.58,.45]){
        const out=canvas.toDataURL('image/webp',quality);
        if(safePosterDataUrl(out) && Math.ceil(out.length*3/4)<240000)return out;
      }
    }
    throw new Error('Imagem muito grande. Escolha uma menor.');
  }finally{image.close?.();}
}
// A grade só precisa ser reconstruída quando o estado visual das inscrições muda.
export async function clearAdminSession(){
  state.posterReadGeneration++;
  state.admin=false;state.user=null;state.allEvents=[];state.privateRecords=[];state.adminPrivateKey=null;state.posterCache.clear();
  if($('admin-private-key'))$('admin-private-key').value='';
  const preview=$('admin-poster-preview');if(preview){preview.removeAttribute('src');preview.hidden=true;preview.classList.remove('festa-poster-fallback');}
  $('admin-forms-list')?.replaceChildren();
  $('admin-panel').hidden=true;$('admin-login').hidden=false;closeModal('admin-dialog');
}
export async function logoutAdmin(){const {adminAuth,authMod}=await service();await authMod.signOut(adminAuth);await clearAdminSession();}
// Diagnóstico estritamente técnico: somente fase e código normalizado, jamais erro bruto ou identidade.
function ocupaAdminDiag(stage,error){
  const raw=typeof error?.code==='string'?error.code:'';
  const code=/^(?:auth\/[a-z0-9-]+|permission-denied|unavailable|failed-precondition|unauthenticated|owner-mismatch|provider-missing)$/.test(raw)?raw:'unknown';
  console.warn('OCUPA_P2_AUTH_DIAG',stage,code);
  return code;
}
async function authorized(){const {adminAuth,authMod,adminDb,dbMod}=await service();let user=adminAuth.currentUser;
  if(!user || user.isAnonymous){
    try{const res=await authMod.signInWithPopup(adminAuth,new authMod.GoogleAuthProvider());user=res.user;}
    catch(error){ocupaAdminDiag('google-popup',error);throw error;}
  }
  if(!user || user.isAnonymous || !user.providerData?.some(item=>item.providerId==='google.com')){
    ocupaAdminDiag('google-provider-check',{code:'provider-missing'});
    await authMod.signOut(adminAuth);state.user=null;return false;
  }
  try{
    const snap=await dbMod.getDoc(dbMod.doc(adminDb,'eventAdminAccess','owner'));
    const data=snap.exists()?snap.data():null;
    if(data?.enabled===true&&data.uid===user.uid){state.user=user;return true;}
    ocupaAdminDiag('owner-check',{code:'owner-mismatch'});
    await authMod.signOut(adminAuth);state.user=null;return false;
  }catch(error){
    ocupaAdminDiag('owner-document-read',error);
    await authMod.signOut(adminAuth).catch(()=>{});state.user=null;
    if(error?.code==='permission-denied')throw new Error('As regras publicadas ainda bloqueiam a verificação administrativa.');
    throw error;
  }
}
let adminWatcherPromise=null;
function ensureAdminWatcher(){
  if(DEMO || adminWatcherPromise)return adminWatcherPromise;
  adminWatcherPromise=service().then(({adminAuth,authMod})=>
    authMod.onAuthStateChanged(adminAuth,user=>{
      if(!state.admin)return;
      const googleUser=user&&!user.isAnonymous&&user.providerData?.some(item=>item.providerId==='google.com');
      // Troca de conta ou logout revoga imediatamente o painel local.
      if(!googleUser || user.uid!==state.user?.uid)void clearAdminSession();
    })
  ).catch(error=>{adminWatcherPromise=null;console.warn('Observação administrativa indisponível:',error?.name||'ERROR');});
  return adminWatcherPromise;
}
export async function openAdmin(){openModal('admin-dialog');note('admin-status','');if(DEMO){state.admin=true;$('admin-login').hidden=true;$('admin-panel').hidden=false;
    note('admin-status','Laboratório: acesso administrativo fictício. Não conectado à produção.');await loadDefaultRules();await loadTagCatalog();await renderAdminEvents();adminTab('events');return;}
  let ocupaAdminStage='authentication-and-owner';
  try{if(!await authorized()){note('admin-status','Acesso não autorizado.',true);return;}state.admin=true;$('admin-login').hidden=true;$('admin-panel').hidden=false;
    void ensureAdminWatcher();
    ocupaAdminStage='load-default-rules';await loadDefaultRules();
    ocupaAdminStage='load-tag-catalog';await loadTagCatalog();
    ocupaAdminStage='load-admin-events';await renderAdminEvents();adminTab('events');}
  catch(err){const code=ocupaAdminDiag(ocupaAdminStage,err);await clearAdminSession();openModal('admin-dialog');
    const base=err.message==='As regras publicadas ainda bloqueiam a verificação administrativa.'?err.message:'Falha ao autenticar conta administrativa.';
    const detail=new URLSearchParams(location.search).get('authdiag')==='1'?` [P2.1: ${ocupaAdminStage} / ${code}]`:'';
    note('admin-status',base+detail,true);}
}
function adminTab(tab){const f=tab==='forms';$('admin-events-panel').hidden=f;$('admin-forms-panel').hidden=!f;$('admin-tab-events').setAttribute('aria-current',f?'false':'page');
  $('admin-tab-forms').setAttribute('aria-current',f?'page':'false');if(f)renderForms();}
async function renderAdminEvents(){let events=[];
  if(DEMO)events=state.demoEvents;
  else {const {adminDb,dbMod}=await service();events=(await dbMod.getDocs(dbMod.collection(adminDb,'events'))).docs.map(d=>({id:d.id,...d.data()}));}
  state.allEvents=events.sort((a,b)=>String(a.startsAt||'').localeCompare(String(b.startsAt||'')));
  const list=$('admin-events-list'),hiddenList=$('admin-hidden-list'),hiddenWrap=$('admin-hidden-wrap'),archivedList=$('admin-archived-list'),archivedWrap=$('admin-archived-wrap');if(!list)return;list.replaceChildren();hiddenList?.replaceChildren();archivedList?.replaceChildren();
  const active=events.filter(e=>e.archived!==true&&e.published===true),hidden=events.filter(e=>e.archived!==true&&e.published!==true),archived=events.filter(e=>e.archived===true);
  if(!active.length)list.append(make('p','festa-empty','Nenhuma festa publicada. Use “＋ Criar festa” ou abra a seção “Ocultas”.'));
  const renderRow=(e,isArchived=false,target=list)=>{
    const row=make('article','festa-admin-event-row');
    const info=make('div','festa-admin-event-info');
    const dueMs=DEMO?Date.parse(`${e.drawAt||''}:00-03:00`):drawAtMs(e);const raffleLabel=e.raffleStatus==='drawn'?'Resultado publicado':e.raffleStatus==='open'&&Number.isFinite(dueMs)&&Date.now()>=dueMs?'Aguardando apuração':e.raffleStatus==='open'?'Inscrições abertas':'Sem sorteio ativo';
    const participantCount=Number.isInteger(e.participantCount)&&e.participantCount>=0?e.participantCount:0;
    info.append(make('strong','',clean(e.name||'Sem nome')),make('span','festa-small',`${localizedDate(e.startsAt)} · ${isArchived?'Arquivada':e.published?'Publicada':'Oculta'} · ${raffleLabel} · ${plural(participantCount,'inscrito','inscritos')}`));
    const actions=make('div','festa-admin-event-actions');
    const edit=button('✎','icon-btn',()=>openEditor(e.id));edit.setAttribute('aria-label',`Editar ${clean(e.name)}`);edit.title='Editar festa';
    const toggle=button('','icon-btn',()=>isArchived?restoreEvent(e):askTogglePublished(e));toggle.innerHTML=isArchived?'↺':visibilityIcon(e.published===true);toggle.setAttribute('aria-label',isArchived?'Restaurar festa':e.published?'Ocultar festa':'Exibir festa');toggle.title=isArchived?'Restaurar festa':e.published?'Ocultar festa':'Exibir festa';
    const del=button('','icon-btn danger',()=>askDeleteEvent(e));del.innerHTML=trashIcon();del.setAttribute('aria-label',`Arquivar ${clean(e.name||'festa')} (não exclui definitivamente)`);del.title=e.raffleStatus==='drawn'?'Histórico protegido':'Arquivar festa (reversível); remover definitivamente apenas em manutenção QA';
    actions.append(edit,toggle);if(!isArchived)actions.append(del);row.append(info,actions);target.append(row);
    return row;
  };
  active.forEach(e=>renderRow(e,false,list));
  if(hiddenWrap){hiddenWrap.hidden=!hidden.length;hidden.forEach(e=>renderRow(e,false,hiddenList));}
  if(archivedWrap){archivedWrap.hidden=!archived.length;archived.forEach(e=>renderRow(e,true,archivedList));}
}
function setEditorVisible(visible){$('admin-events-list-wrap').hidden=visible;$('admin-editor').hidden=!visible;$('admin-editor-title').textContent=state.editorMode==='create'?'Criar festa':'Editar festa';$('admin-duplicate-event').hidden=state.editorMode!=='edit';}
function resetEditor(){for(const k of ['name','place','organizer','description','startsAt','ticketUrl','rulesText','drawAt'])$('admin-'+k).value='';$('admin-winnerCount').value=0;$('admin-alternateCount').value=0;$('admin-published').checked=false;$('admin-raffleStatus').value='disabled';$('admin-tags').replaceChildren();$('admin-poster-file').value='';const img=$('admin-poster-preview');img.hidden=true;img.removeAttribute('src');toggleTagComposer(false);$('admin-save-default-rules').checked=false;for(const key of ['raffleStatus','winnerCount','alternateCount','drawAt','rulesText','published'])$('admin-'+key).disabled=false;state.posterDataUrl='';}
function openCreate(){state.editorGeneration++;state.editorMode='create';state.editingId='';state.currentEvent=null;resetEditor();for(const tag of [...EVENT_TAGS,...state.tagCatalog])tagOption(tag,false);if(state.defaultRules)$('admin-rulesText').value=state.defaultRules;setEditorVisible(true);$('admin-name').focus();}
function openEditor(id){const generation=++state.editorGeneration;state.editorMode='edit';state.editingId=id;state.currentEvent=state.allEvents.find(x=>x.id===id)||null;setEditorVisible(true);loadEditor(id,generation);}
function backToList(){state.editorGeneration++;state.editorMode='list';state.editingId='';state.currentEvent=null;setEditorVisible(false);note('admin-status','');renderAdminEvents();}
async function askTogglePublished(event){
  if(event.published===true && event.raffleStatus==='open' && Number(event.participantCount)>0){
    showSaveResult(false,'Sorteio com participantes','Esta festa já recebeu inscrições. Para preservar a apuração, não é possível ocultá-la diretamente; procure o procedimento administrativo de cancelamento.');
    return;
  }
  const hiding=event.published;const suffix=event.raffleStatus==='drawn'?' Os resultados concluídos e o histórico serão preservados.':'';showSaveResult(false,hiding?'Ocultar festa?':'Exibir festa?',hiding?`A festa deixará de aparecer na área pública.${suffix}`:'A festa voltará a aparecer na área pública.',async()=>{await togglePublished(event);});}
async function togglePublished(event){
  try{
    if(!state.admin)throw Error('Faça login como administrador.');
    if(DEMO){event.published=!event.published;await renderAdminEvents();await hooks.refreshEvents();note('admin-status',event.published?'Festa exibida.':'Festa ocultada.');return;}
    const {adminDb,dbMod}=await service();
    const ref=dbMod.doc(adminDb,'events',event.id);
    const visible=await dbMod.runTransaction(adminDb,async tx=>{
      const snapshot=await tx.get(ref);
      if(!snapshot.exists())throw Error('Festa não encontrada. Atualize a lista.');
      const fresh=snapshot.data();
      if(!Object.hasOwn(fresh,'archived'))throw Error('Esta festa precisa ser atualizada antes de ser publicada.');
      if(fresh.archived===true)throw Error('Restaure a festa arquivada antes de mudar sua visibilidade.');
      if(fresh.published===true&&fresh.raffleStatus==='open'&&Number(fresh.participantCount)>0)
        throw Error('Esta festa tem inscrições em aberto. É necessário um procedimento de cancelamento, não apenas ocultar.');
      if(!Number.isInteger(fresh.participantCount))
        throw Error('Não foi possível confirmar o número de inscritos.');
      const next=fresh.published!==true;
      tx.update(ref,{published:next,updatedAt:dbMod.serverTimestamp()});
      return next;
    });
    // O commit já foi confirmado: erro de atualização de tela não é erro de gravação.
    try{await renderAdminEvents();await hooks.refreshEvents();note('admin-status',visible?'Festa exibida na área pública.':'Festa ocultada da área pública.');}
    catch{note('admin-status',`Visibilidade ${visible?'publicada':'ocultada'} no Firestore, mas a lista não pôde ser atualizada. Reabra o painel.`,true);}
  }catch(error){
    const permission=error?.code==='permission-denied';
    const message=permission
      ? 'Firestore recusou a alteração. Verifique se as Rules deste pacote já foram homologadas/publicadas no QA, se o administrador está autorizado e se o evento é legado.'
      : (error?.message||'Não foi possível alterar a visibilidade desta festa.');
    note('admin-status',message,true);
    showSaveResult(false,'Visibilidade não alterada',message);
  }
}
async function askDeleteEvent(event){
  if(event.raffleStatus==='drawn'||Number(event.participantCount)>0){
    showSaveResult(false,'Histórico protegido','Esta festa possui inscrições ou resultados. Não é permitido apagar ou arquivar esses dados pelo navegador. A administração pode consultar o histórico e, quando permitido, ocultar a publicação.');
    return;
  }
  showSaveResult(false,'Arquivar festa?','A festa ficará oculta, mas poderá ser restaurada.',()=>deleteEvent(event));
}
async function deleteEvent(event){
  try{
    if(DEMO){if(event.raffleStatus==='drawn'||Number(event.participantCount)>0)throw Error('Festa com histórico não pode ser arquivada.');event.archived=true;event.published=false;await renderAdminEvents();await hooks.refreshEvents();note('admin-status','Festa arquivada sem excluir dados.');return;}
    const {adminDb,dbMod}=await service();const ref=dbMod.doc(adminDb,'events',event.id);
    await dbMod.runTransaction(adminDb,async tx=>{
      const [snap,pub,priv]=await Promise.all([
        tx.get(ref),tx.get(dbMod.doc(adminDb,'events',event.id,'results','official')),
        tx.get(dbMod.doc(adminDb,'events',event.id,'resultPrivate','official'))
      ]);
      if(!snap.exists())throw Error('Esta festa não está mais disponível.');
      const fresh=snap.data();
      if(pub.exists()||priv.exists()||fresh.raffleStatus==='drawn'||fresh.participantCount!==0)
        throw Error('Festa com inscrições ou resultado: histórico protegido; nenhuma informação foi excluída.');
      if(!fresh.archived)tx.update(ref,{archived:true,published:false,updatedAt:dbMod.serverTimestamp()});
    });
    // Não tentar repetir um arquivamento já confirmado apenas porque o refresh falhou.
    try{await renderAdminEvents();await hooks.refreshEvents();note('admin-status','Festa arquivada. Nenhum cadastro foi apagado.');}
    catch{note('admin-status','Festa arquivada. Reabra o painel para atualizar a lista.',true);}
  }catch(error){note('admin-status',error?.message||'Não foi possível arquivar a festa.',true);}
}
async function restoreEvent(event){try{
  if(DEMO){event.archived=false;await renderAdminEvents();note('admin-status','Festa restaurada em Ocultas. Use o ícone de olho para publicar.');return;}
  const {adminDb,dbMod}=await service();
  await dbMod.updateDoc(dbMod.doc(adminDb,'events',event.id),{archived:false,updatedAt:dbMod.serverTimestamp()});
  try{await renderAdminEvents();note('admin-status','Festa restaurada em Ocultas. Use o ícone de olho para publicar.');}
  catch{note('admin-status','Festa restaurada no Firestore, mas a lista não pôde ser atualizada. Reabra o painel.',true);}
}catch(error){note('admin-status',error?.message||'Não foi possível restaurar a festa.',true);}}
function duplicateForTest(){const source=state.currentEvent;if(!source)return;state.editorGeneration++;state.editorMode='create';state.editingId='';state.currentEvent=null;resetEditor();for(const k of ['place','organizer','description','startsAt','ticketUrl'])$('admin-'+k).value=source[k]||'';$('admin-name').value=`${source.name||'Festa'} (novo teste)`;$('admin-published').checked=false;for(const tag of normalizeTags(source.tags||[]))tagOption(tag,true);setEditorVisible(true);$('admin-name').focus();note('admin-status','Cópia de teste criada sem inscrições, resultados ou dados pessoais.');}
async function loadDefaultRules(){
  if(DEMO){try{state.defaultRules=cleanRules(localStorage.getItem('bandeco:festas:regras-demo')||'',1800);}catch{state.defaultRules='';}return;}
  const {adminDb,dbMod}=await service();
  try{const snap=await dbMod.getDoc(dbMod.doc(adminDb,'eventSettings','raffleDefaults'));
    state.defaultRules=snap.exists()?cleanRules(snap.data().rulesText||'',1800):'';
  }catch{state.defaultRules='';}
}
async function loadTagCatalog(){
  if(DEMO){try{state.tagCatalog=normalizeTags(JSON.parse(localStorage.getItem('bandeco:festas:tags-demo')||'[]'),30);}catch{state.tagCatalog=[];}return;}
  try{const {adminDb,dbMod}=await service();const snap=await dbMod.getDoc(dbMod.doc(adminDb,'eventSettings','tagCatalog'));
    state.tagCatalog=snap.exists()?normalizeTags(snap.data().tags||[],30):[];
  }catch{state.tagCatalog=[];}
}
async function saveTagCatalog(){
  if(DEMO){try{localStorage.setItem('bandeco:festas:tags-demo',JSON.stringify(state.tagCatalog));}catch{}return;}
  const {adminDb,dbMod}=await service();
  await dbMod.setDoc(dbMod.doc(adminDb,'eventSettings','tagCatalog'),{tags:state.tagCatalog,updatedAt:dbMod.serverTimestamp()});
}
function tagOption(tag,checked=false){
  const old=[...$('admin-tags').querySelectorAll('input')].find(x=>x.value.toLocaleLowerCase('pt-BR')===tag.toLocaleLowerCase('pt-BR'));
  if(old){old.checked=old.checked||checked;return;}
  const label=make('label','festa-check');const input=make('input');input.type='checkbox';input.value=tag;input.checked=checked;
  label.append(input,document.createTextNode(tagLabel(tag)));$('admin-tags').append(label);
}
function toggleTagComposer(open){
  $('admin-tag-composer').hidden=!open;
  $('admin-show-tag').setAttribute('aria-expanded',String(open));
  if(open)$('admin-new-tag').focus();
  else $('admin-new-tag').value='';
}
async function customTag(){
  const text=$('admin-new-tag').value;const normalized=normalizeTags([text]);
  if(!normalized.length){note('admin-status','Tag inválida. Use entre 2 e 28 caracteres, sem símbolos de código.',true);return;}
  const selected=$('admin-tags').querySelectorAll('input:checked').length;
  if(selected>=8){note('admin-status','Selecione no máximo 8 tags.',true);return;}
  tagOption(normalized[0],true);$('admin-new-tag').value='';toggleTagComposer(false);
  if(!EVENT_TAGS.includes(normalized[0]) && !state.tagCatalog.some(x=>x.toLocaleLowerCase('pt-BR')===normalized[0].toLocaleLowerCase('pt-BR'))){
    state.tagCatalog=normalizeTags([...state.tagCatalog,normalized[0]],30);
    try{await saveTagCatalog();}catch{note('admin-status','Tag selecionada nesta festa, mas não foi possível salvar no catálogo global.',true);return;}
  }
  note('admin-status','Tag adicionada e disponível nas próximas festas. Salve este evento para associá-la.');
}
function loadEditor(id,generation=state.editorGeneration){const e=state.allEvents.find(x=>x.id===id)||{};if(generation!==state.editorGeneration||state.editorMode!=='edit'||state.editingId!==id)return;state.currentEvent=e;state.posterDataUrl='';
  toggleTagComposer(false);
  $('admin-save-default-rules').checked=false;
  $('admin-poster-file').value='';
  $('admin-tags').replaceChildren();
  for(const tag of [...EVENT_TAGS,...state.tagCatalog])tagOption(tag,(e.tags||[]).includes(tag));
  for(const tag of normalizeTags(e.tags||[]))tagOption(tag,true);
  for(const k of ['name','place','organizer','description','startsAt','ticketUrl','rulesText','drawAt'])$('admin-'+k).value=e[k]||'';
  $('admin-winnerCount').value=e.winnerCount??0;$('admin-alternateCount').value=e.alternateCount??0;$('admin-published').checked=e.published===true;
  $('admin-raffleStatus').value=e.raffleStatus||'disabled';
  if(!id && !e.rulesText && state.defaultRules)$('admin-rulesText').value=state.defaultRules;
  const img=$('admin-poster-preview');const preview=safePosterDataUrl(DEMO?e.posterDataUrl:'')||state.posterCache.get(id)||httpsUrl(e.posterUrl);
  img.hidden=!preview;if(preview)img.src=preview;else img.removeAttribute('src');
  if(id && e.hasUploadedPoster && !DEMO && !state.posterCache.has(id))void hooks.paintPoster(e,img);
  const immutable=e.raffleStatus==='drawn';$('admin-raffleStatus').disabled=immutable;$('admin-winnerCount').disabled=immutable;$('admin-alternateCount').disabled=immutable;$('admin-drawAt').disabled=immutable;$('admin-rulesText').disabled=immutable;$('admin-published').disabled=immutable;
  note('admin-editor-hint',immutable?'Sorteio concluído: use o ícone de olho na lista para ocultar ou exibir, sem modificar os resultados. Use uma cópia para um novo teste.':'');
}
async function saveEvent(ev){ev.preventDefault();if(!state.admin)return;const saveButton=$('admin-editor')?.querySelector('button[type="submit"]');const wasEditing=Boolean(state.editingId);if(wasEditing&&state.currentEvent?.raffleStatus==='drawn'){note('admin-status','Sorteio concluído: crie uma cópia para alterar os parâmetros.',true);return;}if(saveButton){saveButton.disabled=true;saveButton.dataset.originalLabel=saveButton.textContent;saveButton.textContent='Salvando…';}
  try{const raw={};for(const k of ['name','place','organizer','description','startsAt','ticketUrl','rulesText','drawAt'])raw[k]=$('admin-'+k).value;
    if(raw.ticketUrl.trim()){
      const normalized=normalizeTicketUrl(raw.ticketUrl);
      if(!normalized)throw Error('Link inválido: informe um domínio válido, como sympla.com.br/evento. Apenas HTTPS é permitido.');
      raw.ticketUrl=normalized;
      $('admin-ticketUrl').value=normalized;
    }
    // Manter URLs legadas que já estejam no Firestore sem expor um novo campo;
    // se uma imagem for enviada, ela substitui a origem legada.
    const previous=state.allEvents.find(x=>x.id===state.editingId);
    raw.posterUrl=state.posterDataUrl?'':(previous?.posterUrl||'');
    raw.tags=[...$('admin-tags').querySelectorAll('input:checked')].map(x=>x.value);
    raw.winnerCount=Number($('admin-winnerCount').value);raw.alternateCount=Number($('admin-alternateCount').value);
    raw.raffleStatus=$('admin-raffleStatus').value;raw.published=$('admin-published').checked;raw.archived=previous?.archived===true;
    const payload=validateEvent(raw);payload.archived=raw.archived===true;
    if(payload.raffleStatus!=='disabled'){
      const localTimestamp=Date.parse(payload.drawAt+':00-03:00'); // horário de Brasília
      if(!Number.isFinite(localTimestamp))throw new Error('Data de apuração inválida.');
      payload.drawAtTimestamp=new Date(localTimestamp);
    }
    const saveDefaults=$('admin-save-default-rules').checked && payload.rulesText.trim().length>0;
    if(DEMO){const id=state.editingId||`demo-${Date.now()}`;const prev=state.demoEvents.find(e=>e.id===id);
      state.demoEvents=state.demoEvents.filter(e=>e.id!==id);
      const image=state.posterDataUrl||prev?.posterDataUrl||'';
      state.demoEvents.push({...payload,id,posterDataUrl:image,hasUploadedPoster:!!image,participantCount:state.demoEntries.get(id)?.size||0});
      if(saveDefaults){state.defaultRules=payload.rulesText;try{localStorage.setItem('bandeco:festas:regras-demo',state.defaultRules);}catch{}}
      state.posterDataUrl='';note('admin-status','Festa salva no laboratório, sem deploy nem gravação remota.');await renderAdminEvents();await hooks.refreshEvents();backToList();showSaveResult(true,wasEditing?'Alterações salvas!':'Festa criada com sucesso!',wasEditing?'As informações da festa foram atualizadas.':'A festa foi salva. Você já pode consultá-la na lista de eventos.');return;}
    if(raw.raffleStatus==='drawn')throw new Error('Resultados são publicados somente pelo executor privado.');
     if(payload.raffleStatus==='open'&&(!payload.drawAtTimestamp||payload.drawAtTimestamp.getTime()<=Date.now())){
      const unchangedExpiredEvent=wasEditing && previous?.raffleStatus==='open'
        && drawAtMs(previous)===payload.drawAtTimestamp?.getTime();
      if(!unchangedExpiredEvent)throw new Error('Escolha um horário futuro para abrir inscrições.');
    }
    const {adminDb,dbMod}=await service();const id=state.editingId;const ref=id?dbMod.doc(adminDb,'events',id):dbMod.doc(dbMod.collection(adminDb,'events'));
    const prev=state.allEvents.find(x=>x.id===id);
    const batch=dbMod.writeBatch(adminDb);
     if(payload.drawAtTimestamp)payload.drawAtTimestamp=dbMod.Timestamp.fromDate(payload.drawAtTimestamp);
     delete payload.drawAtUtc;
     const eventData={...payload,hasUploadedPoster:!!state.posterDataUrl||prev?.hasUploadedPoster===true,updatedAt:dbMod.serverTimestamp()};
     if(id)eventData.participantCount=prev?.participantCount||0;
     else eventData.participantCount=0;
     batch.set(ref,eventData,{merge:true});
    const posterToSave=state.posterDataUrl;
    if(posterToSave){batch.set(dbMod.doc(adminDb,'eventPosters',ref.id),{imageDataUrl:posterToSave,updatedAt:dbMod.serverTimestamp()});}
    if(saveDefaults){batch.set(dbMod.doc(adminDb,'eventSettings','raffleDefaults'),{rulesText:payload.rulesText,updatedAt:dbMod.serverTimestamp()});state.defaultRules=payload.rulesText;}
     await batch.commit();
     if(posterToSave)state.posterCache.set(ref.id,posterToSave);
     state.posterDataUrl='';
     // Commit confirmado: falha posterior de refresh não pode produzir duplicação em retry.
     if(!id){state.editingId=ref.id;state.editorMode='edit';}
     try{await renderAdminEvents();await hooks.refreshEvents();backToList();}
     catch{note('admin-status','Festa salva, mas a lista não pôde ser atualizada. Reabra o painel para conferir.',true);}
     showSaveResult(true,wasEditing?'Alterações salvas!':'Festa criada com sucesso!',wasEditing?'As informações da festa foram atualizadas.':'A festa foi salva. Você já pode consultá-la na lista de eventos.');
  }catch(err){const message=err?.message||'Verifique os campos e tente novamente.';note('admin-status',message,true);showSaveResult(false,'Não foi possível salvar a festa',message,()=>saveEvent(ev));}
  finally{if(saveButton){saveButton.disabled=false;saveButton.textContent=saveButton.dataset.originalLabel||'Salvar festa';}}
}
function forms(){return [...state.demoProfiles.values()].sort((a,b)=>a.instagram.localeCompare(b.instagram)).map(p=>{
  const eventIds=[...state.demoEntries].filter(([,set])=>set.has(p.instagram)).map(([id])=>id);
  const outcomes=[];for(const [eventId,result] of state.demoResults){
    if(result.winners.some(x=>x.instagram===p.instagram))outcomes.push(`${state.demoEvents.find(e=>e.id===eventId)?.name||eventId}: ganhador(a)`);
    else if(result.alternates.some(x=>x.instagram===p.instagram))outcomes.push(`${state.demoEvents.find(e=>e.id===eventId)?.name||eventId}: suplente`);
  }
  return {...p,eventIds,participations:eventIds.length,outcomes};});}
async function renderForms(){const root=$('admin-forms-list');root.replaceChildren();if(!DEMO){
    $('admin-private-key-panel').hidden=false;
    if(!state.adminPrivateKey){$('admin-forms-counter').textContent='Desbloqueie os cadastros para consultá-los.';return;}
    try{
      const {adminDb,dbMod}=await service();const profiles=await dbMod.getDocs(dbMod.collection(adminDb,'eventProfiles'));
      const records=[];
      for(const p of profiles.docs){
        try{const data=await decryptPrivate(p.data().encrypted,state.adminPrivateKey);
          records.push({uid:p.id,...data});}catch{/* perfil ilegível não vaza */}
      }
      const byUid=new Map(records.map(r=>[r.uid,{...r,participations:0,outcomes:[]} ]));
      // Todas as relações de participação são privadas e só podem ser listadas pelo dono.
      for(const e of state.allEvents){
        const rows=await dbMod.getDocs(dbMod.collection(adminDb,'events',e.id,'entries'));
        for(const row of rows.docs){const profile=byUid.get(row.id);if(profile)profile.participations++;}
        const winners=await dbMod.getDoc(dbMod.doc(adminDb,'events',e.id,'resultPrivate','official'));
        if(winners.exists()){
          const report=winners.data();for(const uid of report.winnerUids||[]){const profile=byUid.get(uid);if(profile)profile.outcomes.push(`${e.name}: ganhador(a)`);}
          for(const uid of report.alternateUids||[]){const profile=byUid.get(uid);if(profile)profile.outcomes.push(`${e.name}: suplente`);}
        }
      }
      state.privateRecords=[...byUid.values()];
      $('admin-forms-counter').textContent=`${plural(records.length,'cadastro protegido','cadastros protegidos')}`;
      for(const r of state.privateRecords){const row=make('div','festa-form-record');
        row.append(make('strong','',`${r.name} · @${r.instagram}`),make('p','',
          `${r.email} · ${plural(r.participations,'inscrição','inscrições')} · Publicidade: ${r.marketingConsent?'sim':'não'}${r.outcomes.length?' · '+r.outcomes.join('; '):''}`));
        root.append(row);
      }
    }catch{note('admin-status','Falha na leitura protegida.',true);}return;
  }
  const people=forms();const total=[...state.demoEntries.values()].reduce((n,set)=>n+set.size,0);$('admin-forms-counter').textContent=`${plural(people.length,'cadastro','cadastros')} · ${plural(total,'inscrição','inscrições')}`;
  people.forEach(p=>{const row=make('div','festa-form-record');const info=make('div');info.append(make('strong','',`@${p.instagram} · ${p.name}`),make('p','',`${p.email} · ${plural(p.participations,'participação','participações')} · Marketing: ${p.marketingConsent?'sim':'não'}${p.outcomes.length?' · '+p.outcomes.join('; '):''}`));
    row.append(info,button('Apagar','festa-secondary',()=>showSaveResult(false,'Apagar cadastro fictício?',`Isso remove @${p.instagram} e suas inscrições apenas da demonstração local.`,()=>{
      state.demoProfiles.delete(p.instagram);for(const [eventId,set] of state.demoEntries){set.delete(p.instagram);const event=state.demoEvents.find(e=>e.id===eventId);if(event)event.participantCount=set.size;}state.demoResults.clear();renderForms();hooks.refreshEvents();})));root.append(row);});
}
function exportCSV(){if(!state.admin){return;}
  if(!DEMO&&!state.adminPrivateKey){note('admin-status','Desbloqueie sua chave privada antes de exportar.',true);return;}
  const rows=[['Instagram','Nome','Email','Aceita publicidade','Participacoes'],...(DEMO?forms():state.privateRecords).map(p=>['@'+p.instagram,p.name,p.email,p.marketingConsent?'sim':'não',p.participations??0])];
  const csv='\uFEFF'+rows.map(r=>r.map(csvSafe).join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=make('a');a.href=url;a.download=DEMO?'bandeco-festas-demonstracao.csv':'bandeco-festas-privado.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function deleteAll(){if(!DEMO||!state.admin)return;showSaveResult(false,'Apagar cadastros fictícios?', 'Todos os cadastros, inscrições e resultados da demonstração local serão removidos.',()=>{state.demoProfiles.clear();state.demoEntries.clear();state.demoResults.clear();for(const e of state.demoEvents){e.participantCount=0;if(e.raffleStatus==='drawn')e.raffleStatus='closed';}renderForms();hooks.refreshEvents();});}
let bound=false;
// Liga os controles do painel uma única vez, logo depois do módulo ser baixado.
export function bindAdmin(){
  if(bound)return;bound=true;
  const adminClose=$('admin-dialog').querySelector('[data-close]');
  adminClose.addEventListener('click',()=>{clearAdminSession();logoutAdmin().catch(()=>clearAdminSession());});
  $('admin-tab-events').addEventListener('click',()=>adminTab('events'));$('admin-tab-forms').addEventListener('click',()=>adminTab('forms'));
  $('admin-create-event').addEventListener('click',openCreate);$('admin-back-list').addEventListener('click',backToList);$('admin-duplicate-event').addEventListener('click',duplicateForTest);$('admin-editor').addEventListener('submit',saveEvent);
  $('admin-ticketUrl').addEventListener('blur',event=>{
    const value=event.target.value.trim();if(!value)return;
    const normalized=normalizeTicketUrl(value);if(normalized)event.target.value=normalized;
  });
  $('admin-show-tag').addEventListener('click',()=>toggleTagComposer(true));
  $('admin-cancel-tag').addEventListener('click',()=>toggleTagComposer(false));
  $('admin-add-tag').addEventListener('click',customTag);
  $('admin-new-tag').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();customTag();}});
  $('admin-use-default-rules').addEventListener('click',()=>{
    if(state.defaultRules){$('admin-rulesText').value=state.defaultRules;note('admin-status','Regras padrão carregadas.');}
    else note('admin-status','Não há regras padrão cadastradas. Salve uma festa marcando a opção de padrão.',true);
  });
  $('admin-unlock-private')?.addEventListener('click',async()=>{
    if(!state.admin)return;
    try{const file=$('admin-private-key').files?.[0];if(!file||file.size>15000)throw Error('Arquivo inválido.');
      const key=JSON.parse(await file.text());if(key.kty!=='RSA'||!key.d)throw Error('Chave privada inválida.');
      state.adminPrivateKey=key;await renderForms();note('admin-status','Cadastros descriptografados nesta sessão.');
    }catch{note('admin-status','Não foi possível abrir a chave privada.',true);}
  });
  $('admin-export-csv').addEventListener('click',exportCSV);$('admin-delete-all').hidden=!DEMO;$('admin-delete-all').addEventListener('click',deleteAll);
  $('admin-poster-file').addEventListener('change',async ev=>{const file=ev.target.files?.[0];if(!file)return;
    try{
      const output=await optimizePoster(file);state.posterDataUrl=output;
      $('admin-poster-preview').src=output;$('admin-poster-preview').hidden=false;
      note('admin-status','Imagem pronta para salvar.');
    }catch(error){state.posterDataUrl='';note('admin-status',error.message,true);}
  });
  setEditorVisible(false);
}
