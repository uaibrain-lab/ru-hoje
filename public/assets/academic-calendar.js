/* Calendário CEPE 07/2025 e 06/2026; intervalos inclusivos.
 * Datas acadêmicas não são, por si, confirmação de funcionamento de serviços.
 * Script compartilhado entre a página clássica dos internos e os módulos RU.
 */
(function(root){
  'use strict';
  const sources=Object.freeze({
    academic:'https://www.ufmg.br/a-universidade/calendario-escolar/',
    transport:'https://www.ufmg.br/transporte/',
    ru:'https://www.ufmg.br/comunicacao/noticias/servicos/rus-terao-funcionamento-alterado-durante-as-ferias-escolares-da-ufmg/'
  });
  const breaks=Object.freeze([
    {start:'2026-12-06',end:'2027-02-28',resume:'2027-03-01'},
    {start:'2027-07-04',end:'2027-08-01',resume:'2027-08-02'},
    {start:'2027-12-04',end:'2027-12-31',resume:null}
  ].map(Object.freeze));
  const localDate=(date=new Date())=>{
    const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(date).map(p=>[p.type,p.value]));
    const iso=p.year+'-'+p.month+'-'+p.day;
    return {iso,weekday:new Date(iso+'T12:00:00Z').getUTCDay(),minute:Number(p.hour)*60+Number(p.minute)};
  };
  const between=(iso,start,end)=>iso>=start&&iso<=end;
  const vacation=iso=>breaks.find(p=>between(iso,p.start,p.end))||null;
  const ruVacation=iso=>between(iso,'2026-12-07','2027-02-28');
  // Recesso administrativo de 07/12 e feriado 08/12 em BH: comunicado de 04/12.
  // Fonte: https://vet.ufmg.br/fique-de-olho-avisos/recesso-administrativo-da-ufmg-dia-07-12/
  const ruClosedDates=new Set(['2026-12-24','2026-12-25','2026-12-31','2027-01-01']);
  const ruException=(id,iso)=>{
    if(!ruVacation(iso))return null;
    const day=new Date(iso+'T12:00:00Z').getUTCDay();
    if(day===0||day===6||id==='setorial-i'||id==='direito'||ruClosedDates.has(iso)|| (id!=='ica'&&['2026-12-07','2026-12-08'].includes(iso)))return {};
    if(id==='ica'&&iso<'2026-12-09')return null;
    if(id==='ica')return {almoco:['11:00','13:00']};
    if(id==='saude'||id==='setorial-ii')return {cafe:['07:00','08:00'],almoco:['11:00','13:00'],jantar:['17:00','19:00']};
    return null;
  };
  // Escala estimada pelo calendário, não por comunicado específico de vigência.
  // Sábado tem quadro próprio no portal; não presumir suspensão sem comunicado.
  const transportDay=(date=new Date())=>{
    const d=localDate(date),period=vacation(d.iso);
    const category=d.weekday===6?'sabado':period?'feriasRecessos':'diasUteis';
    return {...d,period,category,operates:d.weekday!==0,estimated:!!period};
  };
  root.HubAcademicCalendar=Object.freeze({sources,breaks,localDate,vacation,ruVacation,ruException,transportDay});
})(globalThis);
