import {employed,key,status,planned,restRule,weeklyRestDays,type Employee,type State} from './roster';
export const formatPlanningDate=(value?:string)=>value?value.split('-').reverse().join('/'):'Não informado';
export function displayPlanningStatus(e:Employee,d:Date,state:State){
 if(!employed(e,d))return 'V';
 if(e.notice&&key(d)>e.notice.workUntil)return 'N';
 return status(e,d,state);
}
export function planningFacts(e:Employee,date:string){
 const notice=e.notice;
 const future=[...(e.restRules||[])].filter(r=>r.effectiveDate>date&&r.included!==false&&weeklyRestDays(e,r.effectiveDate).length===2).sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate))[0];
 const current=restRule(e,date);
 const group=(day:string)=>{if(e.shift!=='3º'||!planned(e,day))return '';const pair=weeklyRestDays(e,day);return pair.length===2&&pair.includes('Sab')?(pair.includes('Sex')?'Grupo A · Sex/Sáb':pair.includes('Dom')?'Grupo B · Sáb/Dom':''):'';};
 const lines:string[]=[];
 if(notice){
  lines.push(date>notice.workUntil?'Aviso · período sem trabalho':'Aviso · período trabalhado');
  lines.push('Último dia de trabalho: '+formatPlanningDate(notice.workUntil),'Término do contrato: '+formatPlanningDate(notice.contractEnd),'Data prevista do acerto: '+formatPlanningDate(notice.settlementDate));
 }
 if(!notice||date<=notice.workUntil){
  if(group(date))lines.push(group(date));
  else if(e.shift==='3º'&&planned(e,date))lines.push('Grupo fora do padrão fixo nesta data');
  if(future&&(!planned(e,date)||future.off1!==current.off1||future.off2!==current.off2))lines.push('Novas folgas a partir de '+formatPlanningDate(future.effectiveDate)+(group(future.effectiveDate)?' · '+group(future.effectiveDate):' · '+future.off1+'/'+future.off2));
  else if(!planned(e,date))lines.push('Folgas a definir');
 }
 return lines;
}
