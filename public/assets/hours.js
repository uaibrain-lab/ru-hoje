import './academic-calendar.js';
const calendar=globalThis.HubAcademicCalendar;
/** Horários regulares publicados pela FUMP. Não indicam funcionamento extraordinário. */
export const REGULAR_HOURS = Object.freeze(calendar.snapshot().regularHours);
const LABELS={cafe:'Café da manhã',almoco:'Almoço',jantar:'Jantar'};
const KEYS=['cafe','almoco','jantar'];
const TIMEZONE='America/Sao_Paulo';
const minute = s => Number(s.slice(0,2))*60+Number(s.slice(3,5));
export const shortHour = s => {const [h,m]=s.split(':').map(Number);return `${h}h${m?String(m).padStart(2,'0'):''}`;};
export function brClock(date=new Date()) {
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{
    timeZone:TIMEZONE, year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',
    minute:'2-digit',hourCycle:'h23'
  }).formatToParts(date).map(part=>[part.type,part.value]));
  return {iso:`${parts.year}-${parts.month}-${parts.day}`,minute:Number(parts.hour)*60+Number(parts.minute)};
}
export function hoursFor(ruId, iso) {
  const rule=calendar.snapshot().regularHours[ruId]; if(!rule) return [];
  const weekday=new Date(`${iso}T12:00:00Z`).getUTCDay();
  const exception=calendar.ruException(ruId,iso);
  const data=exception!==null?exception:weekday===0?null:weekday===6?rule.saturday:rule.weekdays;
  return data ? KEYS.filter(k=>data[k]).map(k=>({id:k,label:LABELS[k],start:data[k][0],end:data[k][1],startMinute:minute(data[k][0]),endMinute:minute(data[k][1])})) : [];
}
const addDay=(iso,days)=> {const d=new Date(`${iso}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);};
/** Fechamento programado do RU na data (férias, recesso): {message, resume:'dd/mm'|''} ou null. */
export function closureInfo(ruId, iso) {
  const period=calendar.ruPeriod(iso),unit=period?.units[ruId];
  if(!unit||hoursFor(ruId,iso).length||!KEYS.every(k=>!unit.weekdays[k]&&!unit.saturday[k]))return null;
  return {message:unit.note||'Fechado durante '+period.label.toLowerCase(),resume:period.resume?period.resume.split('-').reverse().slice(0,2).join('/'):''};
}
export function currentOpening(ruId, time=new Date()) {
  const clock=brClock(time);
  const period=calendar.ruPeriod(clock.iso),unit=period?.units[ruId];
  if(unit&&KEYS.every(k=>!unit.weekdays[k]&&!unit.saturday[k])&&!hoursFor(ruId,clock.iso).length){const resume=period.resume?` · reabertura prevista em ${period.resume.split('-').reverse().slice(0,2).join('/')}`:'';return {state:'closed',message:(unit.note||'Fechado durante '+period.label.toLowerCase())+resume,details:''};}
  const slots=hoursFor(ruId,clock.iso);
  const open=slots.find(s=>clock.minute>=s.startMinute && clock.minute<s.endMinute);
  if(open) return {state:'open',message:`Aberto agora · fecha às ${shortHour(open.end)}`,details:`${open.label} · ${shortHour(open.start)}–${shortHour(open.end)}`,minutesRemaining:open.endMinute-clock.minute};
  for(let i=0;i<8;i++) {
    const iso=addDay(clock.iso,i);
    const upcoming=hoursFor(ruId,iso).find(s=>i>0 || clock.minute<s.startMinute);
    if (upcoming) {
      let when = i===0?'':i===1?'amanhã ':'';
      if (i>1) when=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',weekday:'long'}).format(new Date(`${iso}T12:00:00Z`))+' ';
      return {state:'closed',message:`Fechado · abre ${when}às ${shortHour(upcoming.start)}`,details:`Próxima refeição: ${upcoming.label.toLowerCase()}`};
    }
  }
  return {state:'closed',message:'Sem horário confirmado nos próximos dias',details:''};
}
export function weeklySummary(ruId,iso=null) {
  const rule=calendar.snapshot().regularHours[ruId]; if(!rule) return [];
  const show=slots=>KEYS.flatMap(k=>slots[k]?[`${LABELS[k]} ${shortHour(slots[k][0])}–${shortHour(slots[k][1])}`]:[]);
  const period=iso&&calendar.ruPeriod(iso),unit=period?.units[ruId];
  if(unit){
    return [{day:'Hoje · '+period.label,services:show(calendar.ruException(ruId,iso)||{})},{day:'Seg–sex · '+period.label,services:show(unit.weekdays)},{day:'Sábado',services:show(unit.saturday)},{day:'Domingo',services:[]},...(unit.note?[{day:'Atenção',services:[unit.note]}]:[])];
  }
  if(iso&&calendar.ruException(ruId,iso)!==null)return [{day:'Hoje · horário especial',services:show(calendar.ruException(ruId,iso))},{day:'Seg–sex',services:show(rule.weekdays)},{day:'Sábado',services:show(rule.saturday)},{day:'Domingo',services:[]}];
  return [
    {day:'Seg–sex',services:show(rule.weekdays)},
    {day:'Sábado',services:show(rule.saturday)},
    {day:'Domingo',services:[]}
  ];
}
