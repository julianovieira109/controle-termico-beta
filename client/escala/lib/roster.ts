import {businessToday,validDay} from './business-date';
import {isApprentice,type Area} from './areas';
import {isJourney,type Journey} from './journeys';
export const days=['Seg','Ter','Qua','Qui','Sex','Sab','Dom'];
export type RestRule={effectiveDate:string;off1:string;off2:string;included?:boolean;pattern:Record<string,'T'|'F'|'A'>};
export type WorkNotice={workUntil:string;contractEnd:string;settlementDate:string};
export type PlanningCoordinator={id:string;name:string};
export type Employee={leadershipLevel?:'Líder'|'Encarregado'|'Supervisor'|'Coordenador';planningCoordinator?:PlanningCoordinator|null;notice?:WorkNotice|null;officialShift?:string;coordinatorId?:string;coordinatorName?:string;coordinatorSource?:string;officialEmployeeId?:string;fixedWednesday?:boolean;id:string;name:string;code:string;schedule:string;shift:string;included:boolean;off1:string;off2:string;note:string;active:boolean;admissionDate?:string;dismissalDate?:string;journeys?:Journey[];area?:Area;role?:string;leader?:boolean;restRules?:RestRule[];leadershipReviewedAt?:string;weeklyPattern?:Record<string,'T'|'F'|'A'>};
export type Override={id:string;date:string;status:'T'|'F'|'A';reason:string};
export type State={appliedImports?:string[];employees:Employee[];overrides:Override[];history:{at:string;action:string}[]};
export function normalizeRoster(s:State):State{return {...s,employees:s.employees.map(e=>isApprentice(e)?{...e,area:'Comercial',included:true,off1:'Qua',off2:days.includes(e.off2)&&e.off2!=='Qua'?e.off2:'Dom',note:e.note==='Revisar horario e folgas'?'Aprendiz: quarta-feira fixa; segunda folga editável.':e.note}:e)};}
export function key(d:Date){return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
export function employed(e:Employee,d:Date){return !((!e.active&&!e.dismissalDate)||(e.admissionDate&&key(d)<e.admissionDate)||(e.dismissalDate&&key(d)>e.dismissalDate));}
export function restRule(e:Employee,date=businessToday()):RestRule{return e.restRules?.filter(r=>r.effectiveDate<=date).sort((a,b)=>b.effectiveDate.localeCompare(a.effectiveDate))[0]||{effectiveDate:'0001-01-01',off1:e.off1,off2:e.off2,included:e.included,pattern:e.weeklyPattern||{}};}
export function availableForWork(e:Employee,d:Date){return employed(e,d)&&(!e.notice||key(d)<=e.notice.workUntil);}
export function validWorkNotice(value:unknown):value is WorkNotice{if(!value||typeof value!=='object'||Array.isArray(value))return false;const v=value as WorkNotice;return typeof v.workUntil==='string'&&typeof v.contractEnd==='string'&&typeof v.settlementDate==='string'&&validDay(v.workUntil)&&validDay(v.contractEnd)&&validDay(v.settlementDate)&&v.workUntil<=v.contractEnd&&v.contractEnd<=v.settlementDate;}
export function planned(e:Employee,date=businessToday()){return restRule(e,date).included??e.included;}
export function weeklyStatus(e:Employee,day:string,date=businessToday()):'T'|'F'|'A'{if(isApprentice(e)&&day==='Qua')return 'F';const rule=restRule(e,date);return rule.pattern[day]||(day===rule.off1||day===rule.off2?'F':'T');}
export function weeklyRestDays(e:Employee,date=businessToday()){return days.filter(day=>weeklyStatus(e,day,date)==='F');}
export function primaryRestDay(e:Employee,date=businessToday()){const rest=weeklyRestDays(e,date),rule=restRule(e,date);return rest.includes(rule.off1)?rule.off1:rest[0]||'';}
export function recordRestRule(e:Employee,rule:RestRule):Employee{if(!validDay(rule.effectiveDate))throw Error('Informe uma data de início válida.');if(isApprentice(e)&&((rule.pattern.Qua&&rule.pattern.Qua!=='F')||rule.off1!=='Qua'||rule.included===false))throw Error('A quarta-feira da aprendiz é fixa.');const existing=e.restRules?.length?e.restRules:[{effectiveDate:'0001-01-01',off1:e.off1,off2:e.off2,included:e.included,pattern:{...e.weeklyPattern}}];return {...e,off1:rule.off1,off2:rule.off2,included:rule.included??e.included,restRules:[...existing.filter(r=>r.effectiveDate!==rule.effectiveDate),rule].sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate))};}
export function withWeeklyFolgas(e:Employee,off1:string,off2:string,effectiveDate=businessToday(),included=planned(e,effectiveDate)):Employee{if(included&&(!days.includes(off1)||!days.includes(off2)||off1===off2))throw Error('Escolha duas folgas diferentes.');return recordRestRule(e,{effectiveDate,off1,off2,included,pattern:{}});}
/** Manual weekly choices supersede old future rest patterns, not past rules or dated overrides. */
export function withPersistentWeeklyFolgas(e:Employee,off1:string,off2:string,effectiveDate=businessToday(),included=planned(e,effectiveDate)):Employee{
 const next=withWeeklyFolgas(e,off1,off2,effectiveDate,included);
 const rules=(next.restRules||[]).filter(rule=>rule.effectiveDate<=effectiveDate);
 let currentIncluded=included;
 for(const rule of next.restRules||[]){
  if(rule.effectiveDate<=effectiveDate)continue;
  const futureIncluded=rule.included??currentIncluded;
  if(futureIncluded===currentIncluded)continue;
  // Preserve a deliberately planned inclusion/exclusion without reviving the old days.
  rules.push({...rule,off1,off2,included:futureIncluded,pattern:{}});
  currentIncluded=futureIncluded;
 }
 return {...next,restRules:rules};
}
export function applyWeeklyMark(s:State,o:Override,off1:string,off2:string):State{
 if(!validDay(o.date))throw Error('Informe uma data de início válida.');
 if(o.status==='A')throw Error('Ausência deve ser registrada somente na data.');
 const day=days[(new Date(o.date+'T12:00:00').getDay()+6)%7];
 if(([off1,off2].includes(day)?'F':'T')!==o.status)throw Error('As duas folgas precisam ser compatíveis com a situação do dia selecionado.');
 const employee=s.employees.find(e=>e.id===o.id);
 if(!employee)throw Error('Colaborador não encontrado no planejamento.');
 const updated=withPersistentWeeklyFolgas(employee,off1,off2,o.date,true);
 return {...s,employees:s.employees.map(e=>e.id===o.id?updated:e),overrides:s.overrides.filter(x=>x.id!==o.id||x.date!==o.date)};
}
export function occurrences(e:Employee,ds:Date[],s:State){return ds.filter(d=>status(e,d,s)==='A').length;}
export function status(e:Employee,d:Date,s:State){if(!employed(e,d))return 'REV';if(e.notice&&key(d)>e.notice.workUntil)return 'A';if(!planned(e,key(d)))return 'REV';if(isApprentice(e)&&d.getDay()===3)return 'F';const o=s.overrides.find(x=>x.id===e.id&&x.date===key(d));if(o)return o.status;return weeklyStatus(e,days[(d.getDay()+6)%7],key(d));}
export function dates(month:string){const [y,m]=month.split('-').map(Number);const first=new Date(y,m-1,1);first.setDate(first.getDate()-(first.getDay()+6)%7);return Array.from({length:42},(_,i)=>new Date(first.getFullYear(),first.getMonth(),first.getDate()+i));}
/** Extra rest caused solely by a change between two valid recurring rules.
 * Preserve the historical days; a shortage or an exception is never dismissed. */
export function transitionRestNotices(e:Employee,ds:Date[],s:State){
 const buckets=new Map<string,Date[]>();
 for(const d of ds){const monday=new Date(d);monday.setDate(monday.getDate()-(monday.getDay()+6)%7);const k=key(monday);buckets.set(k,[...(buckets.get(k)||[]),d]);}
 const result:{week:string;effectiveDate:string;rests:number;message:string}[]=[];
 for(const [week,dates] of buckets){
  const ordered=[...dates].sort((a,b)=>key(a).localeCompare(key(b)));
  if(ordered.length!==7||ordered.some(d=>!availableForWork(e,d)||!planned(e,key(d))||weeklyRestDays(e,key(d)).length!==2||days.some(day=>weeklyStatus(e,day,key(d))==='A')))continue;
  const start=key(ordered[0]),end=key(ordered[6]);
  if(s.overrides.some(o=>o.id===e.id&&o.date>=start&&o.date<=end))continue;
  const changes=(e.restRules||[]).filter(r=>r.effectiveDate>start&&r.effectiveDate<=end).sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate));
  if(!changes.length||weeklyRestDays(e,start).join()===weeklyRestDays(e,end).join())continue;
  const marks=ordered.map(d=>status(e,d,s));
  const rests=marks.filter(v=>v==='F').length;
  if(rests<=2||marks.filter(v=>v==='T').length!==7-rests)continue;
  result.push({week,effectiveDate:changes[changes.length-1].effectiveDate,rests,message:'Semana de '+week.split('-').reverse().join('/')+' · '+rests+' folgas na transição; vigência '+changes[changes.length-1].effectiveDate.split('-').reverse().join('/')+'.'});
 }
 return result;
}
export function issues(e:Employee,ds:Date[],s:State){if(!ds.some(d=>employed(e,d)))return [];if(!ds.some(d=>planned(e,key(d))))return ['Definir folgas'];const alerts=new Set<string>();for(const d of ds){if(!employed(e,d)||!planned(e,key(d)))continue;const p=days.map(day=>weeklyStatus(e,day,key(d)));if(p.includes('A'))alerts.add('Ausência recorrente antiga: revisar');if(p.filter(x=>x==='F').length!==2)alerts.add('Padrão semanal sem duas folgas');}
const transitionWeeks=new Set(transitionRestNotices(e,ds,s).map(n=>n.week));
const buckets=new Map<string,Date[]>();for(const d of ds){const start=new Date(d);start.setDate(start.getDate()-(start.getDay()+6)%7);const id=key(start);buckets.set(id,[...(buckets.get(id)||[]),d]);}for(const week of buckets.values()){if(week.length!==7||week.some(d=>!employed(e,d)||!planned(e,key(d))))continue;const plan=week.map(d=>{const value=status(e,d,s);return value==='A'?weeklyStatus(e,days[(d.getDay()+6)%7],key(d)):value;});if((plan.filter(x=>x==='F').length!==2||plan.filter(x=>x==='T').length!==5)&&!transitionWeeks.has(key(week[0])))alerts.add('Revisar folgas na semana de '+key(week[0]).split('-').reverse().join('/'));}
let seq=0;for(const d of ds){seq=status(e,d,s)==='T'?seq+1:0;if(seq>=6){alerts.add('6 dias seguidos no planejamento');break;}}return [...alerts];}
export function validState(s:unknown):s is State {if(!s||typeof s!=='object')return false;const a=s as State;if(!Array.isArray(a.employees)||!Array.isArray(a.overrides)||!Array.isArray(a.history)||a.employees.length>2000||a.overrides.length>20000)return false;if(a.appliedImports!==undefined&&(!Array.isArray(a.appliedImports)||a.appliedImports.length>100||!a.appliedImports.every(x=>typeof x==='string'&&x.length<150)))return false;const ids=new Set();for(const e of a.employees){if(!e||typeof e.id!=='string'||!/^\d{1,12}$/.test(e.id)||ids.has(e.id)||typeof e.name!=='string'||!e.name.trim()||e.name.length>180||!['1º','2º','3º','Outros'].includes(e.shift)||typeof e.active!=='boolean'||typeof e.included!=='boolean'||typeof e.schedule!=='string'||typeof e.code!=='string'||typeof e.note!=='string')return false;if(e.included&&(!days.includes(e.off1)||!days.includes(e.off2)||e.off1===e.off2))return false;for(const date of [e.admissionDate,e.dismissalDate]){if(date!==undefined&&date!==''&&(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date))))return false;}if(e.weeklyPattern!==undefined&&(!e.weeklyPattern||typeof e.weeklyPattern!=='object'||Array.isArray(e.weeklyPattern)||!Object.entries(e.weeklyPattern).every(([day,value])=>days.includes(day)&&['T','F','A'].includes(value))))return false;if(e.restRules!==undefined&&(!Array.isArray(e.restRules)||e.restRules.length>240||!e.restRules.every(r=>r&&validDay(r.effectiveDate)&&typeof r.off1==='string'&&typeof r.off2==='string'&&(r.included===undefined||typeof r.included==='boolean')&&r.pattern&&typeof r.pattern==='object'&&!Array.isArray(r.pattern)&&Object.entries(r.pattern).every(([day,value])=>days.includes(day)&&['T','F','A'].includes(value)))||new Set(e.restRules.map(r=>r.effectiveDate)).size!==e.restRules.length))return false;if(e.leadershipLevel!==undefined&&!['Líder','Encarregado','Supervisor','Coordenador'].includes(e.leadershipLevel))return false;if(e.notice!=null&&!validWorkNotice(e.notice))return false;if(e.planningCoordinator!=null&&(!e.planningCoordinator||typeof e.planningCoordinator!=='object'||Array.isArray(e.planningCoordinator)||typeof e.planningCoordinator.id!=='string'||!e.planningCoordinator.id.trim()||e.planningCoordinator.id.length>100||typeof e.planningCoordinator.name!=='string'||!e.planningCoordinator.name.trim()||e.planningCoordinator.name.length>180))return false;if(e.leadershipReviewedAt!==undefined&&!validDay(e.leadershipReviewedAt))return false;if(e.role!==undefined&&(typeof e.role!=='string'||e.role.length>180))return false;if(e.leader!==undefined&&typeof e.leader!=='boolean')return false;if(e.area!==undefined&&!['ADM','Comercial','Não definida'].includes(e.area))return false;if(e.journeys!==undefined&&(!Array.isArray(e.journeys)||e.journeys.length>120||!e.journeys.every(isJourney)||new Set(e.journeys.map(j=>j.effectiveDate)).size!==e.journeys.length))return false;ids.add(e.id);}const keys=new Set();for(const o of a.overrides){if(!o||!ids.has(o.id)||!/^\d{4}-\d{2}-\d{2}$/.test(o.date)||!['T','F','A'].includes(o.status)||typeof o.reason!=='string'||!o.reason.trim()||keys.has(o.id+o.date))return false;keys.add(o.id+o.date);}return a.history.every(x=>x&&typeof x.at==='string'&&typeof x.action==='string');}
