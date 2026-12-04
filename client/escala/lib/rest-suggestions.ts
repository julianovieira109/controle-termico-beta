import {days,availableForWork,planned,weeklyRestDays,restRule,withWeeklyFolgas,status,type Employee,type State} from './roster';
import {moveDay,validDay} from './business-date';
import {workIntervals} from './leadership-hours';
import {specialSchedule} from './planning-reference';
import {operationalRole,savedFixedGroup} from './operational-dimension';
const at=(date:string)=>new Date(date+'T12:00:00');
const teamKey=(e:Employee)=>JSON.stringify([e.shift,e.coordinatorId||'']);
const roleKey=(e:Employee)=>{const category=operationalRole(e);return category==='Apoio'||category==='Não classificado'?(e.role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase():category;};
const restPair=(e:Employee,date:string)=>weeklyRestDays(e,date);
const validPair=(e:Employee,date:string)=>planned(e,date)&&restPair(e,date).length===2;
const primary=(e:Employee)=>e.shift==='3º'?'Sab':'Dom';
export type RestSuggestion={id:string;name:string;role:string;coordinator:string;shift:string;off1:string;off2:string;reason:string};
export type SuggestionBatch={state:State;suggestions:RestSuggestion[];blocked:{id:string;name:string;reason:string}[];warnings:string[]};
export function suggestPendingRest(state:State,date:string,selectedIds?:string[]):SuggestionBatch{
 if(!validDay(date))throw Error('Vigência inválida.');
 const selected=selectedIds?new Set(selectedIds):null;
 const active=state.employees.filter(e=>e.active&&availableForWork(e,at(date)));
 const pending=active.filter(e=>(!selected||selected.has(e.id))&&!validPair(e,date));
 const assigned=new Map<string,Employee>(),suggestions:RestSuggestion[]=[],blocked:SuggestionBatch['blocked']=[],warnings=new Set<string>();
 const refuse=(e:Employee,reason:string)=>blocked.push({id:e.id,name:e.name,reason});
 for(const e of [...pending].sort((a,b)=>teamKey(a).localeCompare(teamKey(b))||roleKey(a).localeCompare(roleKey(b))||a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id))){
  if(!['1º','2º','3º'].includes(e.shift)||specialSchedule(e)){refuse(e,'Jornada especial ou área sem regra automática: revisão individual.');continue;}
  if(!e.coordinatorId||!e.role?.trim()||!e.code||!workIntervals(e,date)){refuse(e,'Conferir coordenador, cargo, escala e horários oficiais.');continue;}
  const future=(e.restRules||[]).filter(r=>r.effectiveDate>date);
  if(future.some(r=>r.included!==false||r.off1||r.off2||Object.keys(r.pattern||{}).length)){refuse(e,'Existe programação futura: conferir a vigência antes de sugerir.');continue;}
  if(state.overrides.some(o=>o.id===e.id&&o.date>=date)){refuse(e,'Existem exceções futuras: revisão individual.');continue;}
  const peers=active.filter(p=>p.id!==e.id&&teamKey(p)===teamKey(e)&&!specialSchedule(p)).map(p=>assigned.get(p.id)||p);
  const valid=peers.filter(p=>validPair(p,date)&&restPair(p,date).includes(primary(e))&&(e.shift!=='3º'||savedFixedGroup(p,date)));
  if(e.shift==='3º'&&peers.some(p=>validPair(p,date)&&!savedFixedGroup(p,date)))warnings.add('3º turno: ainda existem grupos fora de Sex/Sáb ou Sáb/Dom. As sugestões não movimentam essas pessoas; revise a composição geral em Dimensionamento operacional.');
  const choices=e.shift==='3º'?['Sex','Dom']:[...new Set(valid.map(p=>restPair(p,date).find(d=>d!==primary(e))!))].sort((a,b)=>days.indexOf(a)-days.indexOf(b));
  if(!choices.length){refuse(e,'Sem grupo de referência confirmado no turno/coordenador. Defina os grupos primeiro.');continue;}
  const candidates=choices.map(second=>{
   const group=valid.filter(p=>restPair(p,date).includes(second));
   const same=group.filter(p=>roleKey(p)===roleKey(e)).length;
   let next=withWeeklyFolgas(e,primary(e),second,date,true);
   for(const rule of future)next=withWeeklyFolgas(next,primary(e),second,rule.effectiveDate,true);
   let consecutive=0,safe=true;
   for(let i=-6;i<14;i++){
    const d=moveDay(date,i);
    consecutive=status(next,at(d),state)==='T'?consecutive+1:0;
    if(i>=0&&consecutive>5){safe=false;break;}
   }
   return {second,same,size:group.length,next,safe};
  }).filter(c=>c.safe).sort((a,b)=>a.same-b.same||a.size-b.size||days.indexOf(a.second)-days.indexOf(b.second));
  const best=candidates[0];
  if(!best){refuse(e,'A transição pode criar mais de cinco dias seguidos. Confira a vigência.');continue;}
  assigned.set(e.id,best.next);
  suggestions.push({id:e.id,name:e.name,role:e.role||'',coordinator:e.coordinatorName||'',shift:e.shift,off1:primary(e),off2:best.second,reason:'Menor concentração da função no grupo; desempate pelo tamanho da equipe.'});
 }
 return {state:{...state,employees:state.employees.map(e=>assigned.get(e.id)||e)},suggestions,blocked,warnings:[...warnings]};
}
