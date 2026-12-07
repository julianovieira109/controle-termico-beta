import {selectedJourney,journeyText} from './journeys';
import {displaySchedule} from './planning-reference';
import {planned,days,weeklyRestDays,primaryRestDay,availableForWork,key,type Employee} from './roster';
import {employeeArea} from './areas';
export function sectionOf(e:Employee){const area=employeeArea(e);if(area!=='Não definida')return area;if(['1º','2º','3º'].includes(e.shift))return e.shift+' turno';return area==='Não definida'?'Outros horários':area;}
export function offGroup(e:Employee,date?:string){if(!planned(e,date))return {key:'pending',label:'A definir',off1:'',off2:''};const rest=weeklyRestDays(e,date);if(rest.length!==2)return {key:'pending-'+rest.join('-'),label:rest.length?'Revisar · '+rest.join('/'):'A definir',off1:'',off2:''};const off1=primaryRestDay(e,date),off2=rest.find(d=>d!==off1)!;return {key:off1+'-'+off2,label:'Grupo '+off1+'/'+off2,off1,off2};}
export type RosterSection={key:string;employees:Employee[];groups:{key:string;label:string;off1:string;off2:string;coordinatorId?:string;coordinatorName?:string;employees:Employee[]}[]};
export function groupRoster(employees:Employee[],date?:string):RosterSection[]{const order=['1º turno','2º turno','3º turno','Comercial','ADM','Outros horários'];const result:RosterSection[]=[];for(const title of order){const members=employees.filter(e=>sectionOf(e)===title);if(!members.length)continue;const map=new Map<string,RosterSection['groups'][number]>();for(const e of members){const off=offGroup(e,date);const g={...off,key:(e.coordinatorId||'unassigned')+'|'+off.key,coordinatorId:e.coordinatorId||'',coordinatorName:e.coordinatorName||'Sem coordenador vinculado'};if(!map.has(g.key))map.set(g.key,{...g,employees:[]});map.get(g.key)!.employees.push(e);}const rank=(g:RosterSection['groups'][number])=>!g.off1?999:days.indexOf(g.off1)*7+days.indexOf(g.off2);const groups=[...map.values()].sort((a,b)=>(a.coordinatorName||'').localeCompare(b.coordinatorName||'','pt-BR')||(a.coordinatorId||'').localeCompare(b.coordinatorId||'')||rank(a)-rank(b));for(const g of groups)g.employees.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id));result.push({key:title,employees:members,groups});}return result;}

/** Agrupamento visual: coordenador e jornada, nunca código de escala nem par de folgas. */
export function journeyLabel(e:Employee,date:string){
 const j=selectedJourney(e,date);
 return j?journeyText(j)+' · '+j.hours+'h/semana':displaySchedule(e.schedule)+' · referência Senior';
}
export type JourneyGroup={key:string;label:string;employees:Employee[]};
export type CoordinatorSection={key:string;label:string;employees:Employee[];groups:JourneyGroup[]};
export function groupCoordinatorJourney(employees:Employee[],date:string):CoordinatorSection[]{
 const sections=new Map<string,CoordinatorSection>();
 for(const e of employees){
  const id=e.coordinatorId||'unassigned',label=e.coordinatorId?(e.coordinatorName||'Coordenador sem nome'):'Sem coordenador vinculado';
  if(!sections.has(id))sections.set(id,{key:id,label,employees:[],groups:[]});
  const section=sections.get(id)!;section.employees.push(e);
  const labelJourney=journeyLabel(e,date);
  let group=section.groups.find(g=>g.key===labelJourney);
  if(!group){group={key:labelJourney,label:labelJourney,employees:[]};section.groups.push(group);}
  group.employees.push(e);
 }
 const order=(a:Employee,b:Employee)=>a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id);
 return [...sections.values()].sort((a,b)=>Number(a.key==='unassigned')-Number(b.key==='unassigned')||a.label.localeCompare(b.label,'pt-BR')||a.key.localeCompare(b.key)).map(section=>({...section,groups:section.groups.sort((a,b)=>a.label.localeCompare(b.label,'pt-BR')).map(group=>({...group,employees:group.employees.sort(order)}))}));
}

const restNames:Record<string,string>={Seg:'Segunda',Ter:'Terça',Qua:'Quarta',Qui:'Quinta',Sex:'Sexta',Sab:'Sábado',Dom:'Domingo'};
export function restPairLabel(e:Employee,date:string){
 const pair=weeklyRestDays(e,date),order=['Dom','Seg','Ter','Qua','Qui','Sex','Sab'];
 return planned(e,date)&&pair.length===2?[...pair].sort((a,b)=>order.indexOf(a)-order.indexOf(b)).map(d=>restNames[d]).join(' e '):'A definir';
}
export function restPairRank(shift:string,label:string){
 const order=shift==='3º'?['Sexta e Sábado','Domingo e Sábado']:['Domingo e Sexta','Domingo e Sábado'];
 const index=order.indexOf(label);return index<0?2:index;
}
export function groupCoordinatorRest(employees:Employee[],dates:Date[]):CoordinatorSection[]{
 const sections=groupCoordinatorJourney(employees,key(dates[0]));
 return sections.map(section=>{
  const groups=new Map<string,JourneyGroup & {shift:string;pair:string}>();
  for(const e of section.employees){
   const last=dates.filter(d=>availableForWork(e,d)).at(-1),pair=last?restPairLabel(e,key(last)):'Fora de atividade';
   const id=JSON.stringify([e.shift,pair]);
   if(!groups.has(id))groups.set(id,{key:id,label:(e.shift==='Outros'?'Outros horários':e.shift+' turno')+' · Folgas: '+pair,shift:e.shift,pair,employees:[]});
   groups.get(id)!.employees.push(e);
  }
  return {...section,groups:[...groups.values()].sort((a,b)=>a.shift.localeCompare(b.shift,'pt-BR')||restPairRank(a.shift,a.pair)-restPairRank(b.shift,b.pair)||a.pair.localeCompare(b.pair,'pt-BR')).map(g=>({...g,employees:g.employees.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))}))};
 });
}
