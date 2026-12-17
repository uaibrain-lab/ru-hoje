// Utilitários e estado compartilhados entre Festas (público) e o painel administrativo.
// O painel fica em festas-admin.js e só é baixado quando alguém abre a área administrativa.
import {backend} from './festas-backend.js';
// Ligações que o painel usa e que vivem em festas.js (evita importação circular).
export const hooks={refreshEvents:async()=>{},paintPoster:async()=>{}};
export const $=id=>document.getElementById(id);
export const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;};
export const DEMO=['localhost','127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('festas-demo')==='1';
export function initialParticipantSlot(){try{const value=Number(localStorage.getItem('bandeco:festas:participant-slot'));return Number.isInteger(value)&&value>=0&&value<3?value:0;}catch{return 0;}}
export const state={events:[],allEvents:[],selected:null,editingId:'',editorMode:'list',editorGeneration:0,currentEvent:null,admin:false,user:null,service:null,participantSlot:initialParticipantSlot(),participantGeneration:0,participantUid:'',signupHandle:'',demoProfiles:new Map(),demoEntries:new Map(),demoResults:new Map(),posterDataUrl:'',posterCache:new Map(),posterReadGeneration:0,eventsUnsubscribe:null,eventsGeneration:0,adminPrivateKey:null,privateRecords:[],defaultRules:'',tagCatalog:[],demoEvents:[{
  id:'exemplo',name:'Festa parceira (demonstração)',organizer:'Atlética de exemplo',place:'Belo Horizonte',startsAt:'2026-11-06T22:00',
  description:'Evento fictício para testar o layout.',tags:['Open Bar','Open Food'],posterUrl:'',ticketUrl:'https://example.org/ingressos',
  raffleStatus:'disabled',drawAt:'',rulesText:'',winnerCount:0,alternateCount:0,participantCount:0,published:true
}]};
export function note(id,text,error=false){const el=$(id);if(el){el.textContent=text;el.dataset.error=String(error);}}
export function openModal(id){const d=$(id);if(d&&!d.open)d.showModal();}
export function closeModal(id){const d=$(id);if(!d)return;if(d.tagName==='DIALOG'){if(d.open)d.close();}else d.hidden=true;}
export function showSaveResult(success,title,message,retry){const titleEl=$('admin-save-title'),messageEl=$('admin-save-message'),retryEl=$('admin-save-retry'),okEl=$('admin-save-ok'),dialog=$('admin-save-dialog');if(!titleEl)return;titleEl.textContent=title;messageEl.textContent=message;retryEl.hidden=!retry;retryEl.textContent=success?'Tentar novamente':'Confirmar';retryEl.onclick=()=>{closeModal('admin-save-dialog');retry?.();};okEl.onclick=()=>closeModal('admin-save-dialog');dialog.hidden=false;queueMicrotask(()=>retry?retryEl.focus():okEl.focus());}
export function button(label,cls,action){const b=make('button',cls,label);b.type='button';b.addEventListener('click',action);return b;}
export function visibilityIcon(visible){return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"></path><circle cx="12" cy="12" r="2.8"></circle>${visible?'':'<path d="m4 4 16 16"></path>'}</svg>`;}
export function trashIcon(){return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16"></path><path d="M9 7V4h6v3"></path><path d="m7 7 1 13h8l1-13"></path><path d="M10 11v5M14 11v5"></path></svg>';}
export function localizedDate(raw){if(!raw)return '';const [ymd,hm]=String(raw).split('T');const [y,m,d]=(ymd||'').split('-');return `${d||'--'}/${m||'--'} · ${hm||'--:--'}`;}
export function plural(count,singular,pluralForm){return `${count} ${count===1?singular:pluralForm}`;}
export async function service(){if(!state.service)state.service=await backend();return state.service;}
export function safePosterDataUrl(value){return typeof value==='string' && /^data:image\/(?:webp|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value) && value.length<=330000 ? value : '';}
export function tagLabel(tag){
  const emoji={'Open Bar':'🍹','Open Food':'🍔','Festa à fantasia':'🎭'};
  return emoji[tag] ? `${emoji[tag]} ${tag}` : `🏷️ ${tag}`;
}
