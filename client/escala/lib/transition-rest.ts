import {availableForWork,planned,weeklyRestDays,status,days,weeklyStatus,key,type State,type Employee,type Override} from './roster';
import {moveDay,validDay} from './business-date';
import {operationalCoverage,operationalRole,operationalRoles,defaultMinima,savedFixedGroup,type OperationalRole} from './operational-dimension';
import {specialSchedule} from './planning-reference';
const at=(d:string)=>new Date(d+'T12:00:00');
const monday=(date:string)=>moveDay(date,-((at(date).getDay()+6)%7));
/** Repair only insufficient rest caused by a change of two valid recurring rules.
 * Never change an earlier day, an explicit exception, an established group, or a special schedule.
 * Unresolvable cases stay visible for manual review. */
export function repairTransitionRest(state:State,today:string){
 if(!validDay(today))throw Error('Data de referência inválida.');
 let next=state;const added:Override[]=[];const blocked:{id:string;name:string;week:string}[]=[];
 const start=monday(today),limit=moveDay(today,28);
 for(const e of [...state.employees].sort((a,b)=>a.id.localeCompare(b.id))){
  if(!e.active||!e.coordinatorId||!['1º','2º','3º'].includes(e.shift)||specialSchedule(e))continue;
  const role=operationalRole(e);
  if(!operationalRoles.includes(role as OperationalRole))continue;
  const weeks=[...new Set((e.restRules||[]).filter(r=>r.effectiveDate>=start&&r.effectiveDate<=limit).map(r=>monday(r.effectiveDate)))].sort();
  for(const week of weeks){
   const dates=Array.from({length:7},(_,i)=>moveDay(week,i));
   const end=dates[6];
   if(end<today||dates.some(d=>!availableForWork(e,at(d))||!planned(e,d)||weeklyRestDays(e,d).length!==2||days.some(day=>weeklyStatus(e,day,d)==='A')))continue;
   const changes=(e.restRules||[]).filter(r=>r.effectiveDate>week&&r.effectiveDate<=end).sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate));
   if(!changes.length||weeklyRestDays(e,week).join()===weeklyRestDays(e,end).join())continue;
   if(e.shift==='3º'&&!savedFixedGroup(e,end))continue;
   if(next.overrides.some(o=>o.id===e.id&&o.date>=week&&o.date<=end))continue;
   const marks=dates.map(d=>status(e,at(d),next));
   if(marks.filter(x=>x==='F').length!==1||marks.filter(x=>x==='T').length!==6)continue;
   const effective=changes[changes.length-1].effectiveDate;
   const candidates=dates.filter(d=>d>=today&&d>=effective&&status(e,at(d),next)==='T').reverse();
   const team=next.employees.filter(p=>p.shift===e.shift&&p.coordinatorId===e.coordinatorId&&p.active);
   let repaired=false;
   for(const date of candidates){
    const o:Override={id:e.id,date,status:'F',reason:'Folga excepcional de transição — preservação de duas folgas na semana de '+week.split('-').reverse().join('/')+'. Grupo recorrente mantido.'};
    const trial={...next,overrides:[...next.overrides,o]};
    const day=operationalCoverage(trial,team,date,defaultMinima,{},e.shift==='3º','Dom',1)[0];
    // On an operating day, all five functions must still be covered. On a closed day
    // no extra worker may be introduced by a correction (only a rest is added).
    if(!day||(!day.closed&&(!day.adequate||day.shortages.length||day.gaps.length)))continue;
    next=trial;added.push(o);repaired=true;break;
   }
   if(!repaired)blocked.push({id:e.id,name:e.name,week});
  }
 }
 return {state:next,added,blocked};
}
