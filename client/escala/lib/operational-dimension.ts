import {days,availableForWork,planned,status,weeklyRestDays,restRule,withWeeklyFolgas,type Employee,type State} from './roster';
import {isLeader} from './leadership';
import {workIntervals} from './leadership-hours';
import {moveDay,validDay} from './business-date';
import {clock} from './journeys';
export const operationalRoles=['Carregador','Conferente','Separador','Empilhadeira','Liderança'] as const;
export type OperationalRole=typeof operationalRoles[number];
export type Minima=Record<OperationalRole,number>;
export type FixedGroup='A'|'B'|'';
export type GroupDraft=Record<string,FixedGroup>;
export const defaultMinima:Minima={Carregador:1,Conferente:1,Separador:1,Empilhadeira:1,Liderança:1};
const at=(date:string)=>new Date(date+'T12:00:00');
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
export function operationalRole(e:Employee):OperationalRole|'Apoio'|'Não classificado'{
 const role=norm(e.role||'');
 if(!role.trim())return 'Não classificado';
 // Prevenção de perdas, estoque e administração não substituem supervisão operacional.
 if(/PREVENCAO|ESTOQUE|ADMINISTRATIV|WMS/.test(role))return 'Apoio';
 if(isLeader(e)&&/EXPEDICAO|ARMAZEM|OPERAC/.test(role))return 'Liderança';
 if(/\bCARREGADOR\b/.test(role))return 'Carregador';
 if(/\bCONFERENTE\b/.test(role))return 'Conferente';
 if(/\bSEPARADOR\b/.test(role))return 'Separador';
 if(/EMPILHADEIRA/.test(role))return 'Empilhadeira';
 return 'Não classificado';
}
export function savedFixedGroup(e:Employee,date:string):FixedGroup{
 if(e.shift!=='3º'||!planned(e,date))return '';
 const off=weeklyRestDays(e,date);
 return off.length===2&&off.includes('Sab')?(off.includes('Sex')?'A':off.includes('Dom')?'B':''):'';
}
export function fixedGroup(e:Employee,date:string,draft:GroupDraft):FixedGroup{
 return Object.prototype.hasOwnProperty.call(draft,e.id)?draft[e.id]:savedFixedGroup(e,date);
}
export function groupSummary(team:Employee[],date:string,draft:GroupDraft,minima:Minima){
 return [...operationalRoles,'Apoio','Não classificado'].map(role=>{
  const members=team.filter(e=>availableForWork(e,at(date))&&operationalRole(e)===role);
  const a=members.filter(e=>fixedGroup(e,date,draft)==='A').length,b=members.filter(e=>fixedGroup(e,date,draft)==='B').length;
  const minimum=operationalRoles.includes(role as OperationalRole)?minima[role as OperationalRole]:0;
  return {role,total:members.length,a,b,pending:members.length-a-b,minimum,structuralGap:Math.max(0,minimum*2-members.length)};
 });
}
// Suggest only unassigned people. Existing saved or manually chosen groups are immutable here.
export function suggestUnassigned(team:Employee[],date:string,draft:GroupDraft,minima:Minima):GroupDraft{
 const next={...draft};
 const active=team.filter(e=>availableForWork(e,at(date))&&e.shift==='3º');
 const ordered=active.filter(e=>!fixedGroup(e,date,next)&&operationalRoles.includes(operationalRole(e) as OperationalRole)).sort((a,b)=>String(operationalRole(a)).localeCompare(String(operationalRole(b)))||a.name.localeCompare(b.name,'pt-BR')||a.id.localeCompare(b.id));
 for(const e of ordered){
  const role=operationalRole(e) as OperationalRole;
  const members=active.filter(p=>operationalRole(p)===role);
  const a=members.filter(p=>fixedGroup(p,date,next)==='A').length,b=members.filter(p=>fixedGroup(p,date,next)==='B').length;
  const allA=active.filter(p=>fixedGroup(p,date,next)==='A').length,allB=active.filter(p=>fixedGroup(p,date,next)==='B').length;
  next[e.id]=a!==b?(a<b?'A':'B'):allA<=allB?'A':'B';
 }
 return next;
}
export function transferCandidates(team:Employee[],date:string,draft:GroupDraft,minima:Minima){
 const rows=groupSummary(team,date,draft,minima);
 return rows.flatMap(row=>{
  if(!row.minimum)return [];
  const from=row.a>row.b?'A':'B',to=from==='A'?'B':'A';
  const donor=from==='A'?row.a:row.b,receiver=from==='A'?row.b:row.a;
  const quantity=Math.min(Math.max(0,donor-row.minimum),Math.max(Math.floor((donor-receiver)/2),row.minimum-receiver,0));
  if(!quantity)return [];
  return [{role:row.role,from,to,quantity,candidates:team.filter(e=>availableForWork(e,at(date))&&operationalRole(e)===row.role&&fixedGroup(e,date,draft)===from).map(e=>({id:e.id,name:e.name}))}];
 });
}
function works(e:Employee,state:State,date:string,draft:GroupDraft,night:boolean){
 if(!availableForWork(e,at(date)))return false;
 if(!night||!Object.prototype.hasOwnProperty.call(draft,e.id))return status(e,at(date),state)==='T';
 const group=fixedGroup(e,date,draft);
 if(!group)return false;
 const override=state.overrides.find(o=>o.id===e.id&&o.date===date);
 if(override)return override.status==='T';
 const day=days[(at(date).getDay()+6)%7];
 return day!=='Sab'&&day!==(group==='A'?'Sex':'Dom');
}
export function operationalCoverage(state:State,team:Employee[],start:string,minima:Minima,draft:GroupDraft={},night=false,closedDay='Dom',length=7){
 const dates=Array.from({length},(_,i)=>moveDay(start,i));
 return dates.map(date=>{
  const weekday=days[(at(date).getDay()+6)%7],closed=weekday===(night?'Sab':closedDay);
  const active=team.filter(e=>availableForWork(e,at(date)));
  const essential=active.filter(e=>operationalRoles.includes(operationalRole(e) as OperationalRole));
  const present=active.filter(e=>works(e,state,date,draft,night));
  const count=Object.fromEntries(operationalRoles.map(role=>[role,present.filter(e=>operationalRole(e)===role).length])) as Minima;
  const pending=active.filter(e=>night?!fixedGroup(e,date,draft):status(e,at(date),state)==='REV');
  const unknown=essential.filter(e=>!workIntervals(e,date));
  const reference=essential.flatMap(e=>(workIntervals(e,date)||[]).map(([from,to])=>({from,to,e})));
  const intervals=present.flatMap(e=>(workIntervals(e,date)||[]).map(([from,to])=>({from,to,e})));
  const bounds=[...new Set([...reference,...intervals].flatMap(p=>[p.from,p.to]))].sort((a,b)=>a-b);
  const gaps:{role:OperationalRole;from:number;to:number;present:number;minimum:number}[]=[];
  if(!closed)for(let i=0;i<bounds.length-1;i++){
   const from=bounds[i],to=bounds[i+1];if(!reference.some(p=>p.from<to&&p.to>from))continue;
   const people=intervals.filter(p=>p.from<to&&p.to>from);
   for(const role of operationalRoles){
    const n=new Set(people.filter(p=>operationalRole(p.e)===role).map(p=>p.e.id)).size;
    if(n<minima[role]){const last=gaps.find(g=>g.role===role&&g.to===from&&g.present===n);if(last)last.to=to;else gaps.push({role,from,to,present:n,minimum:minima[role]});}
   }
  }
  const shortages=closed?[]:operationalRoles.filter(role=>count[role]<minima[role]).map(role=>({role,missing:minima[role]-count[role]}));
  const unknownRoles=active.filter(e=>operationalRole(e)==='Não classificado');
  const adequate=closed?present.length===0:essential.length>0&&reference.length>0&&!pending.length&&!unknown.length&&!unknownRoles.length&&!shortages.length&&!gaps.length;
  return {date,weekday,closed,present:present.length,count,pending:pending.map(e=>e.name),unknown:unknown.map(e=>e.name),unknownRoles:unknownRoles.map(e=>e.name),shortages,gaps,adequate,hasReference:reference.length>0};
 });
}
export function intervalLabel(minutes:number){return clock(minutes)+(minutes>=1440?' (+1)':'');}

/** Grava somente as folgas da equipe selecionada. Regras anteriores, jornadas e exceções são preservadas. */
export function applyFixedGroupDraft(state:State,scopeIds:string[],date:string,draft:GroupDraft){
 if(!validDay(date))throw Error('Informe uma vigência válida.');
 const ids=new Set(scopeIds);
 const team=state.employees.filter(e=>ids.has(e.id)&&e.shift==='3º'&&availableForWork(e,at(date)));
 if(!team.length)throw Error('Nenhum colaborador disponível para aplicação.');
 if(team.some(e=>!fixedGroup(e,date,draft)))throw Error('Defina os grupos de todos os colaboradores disponíveis no recorte antes de salvar.');
 const changes=new Map<string,Employee>();
 for(const e of team){
  const group=fixedGroup(e,date,draft);
  const second=group==='A'?'Sex':'Dom';
  const current=restRule(e,date);
  const future=(e.restRules||[]).filter(r=>r.effectiveDate>date);
  const samePattern=(a:Record<string,string>,b:Record<string,string>)=>days.every(day=>a[day]===b[day]);
  // Uma regra futura realmente diferente pode representar outra decisão de gestão.
  if(future.some(r=>r.off1!==current.off1||r.off2!==current.off2||(r.included??e.included)!==(current.included??e.included)||!samePattern(r.pattern||{},current.pattern||{})))throw Error(e.name+': existe regra futura diferente do padrão atual. Confira-a antes de aplicar o grupo fixo.');
  let next=withWeeklyFolgas(e,'Sab',second,date,true);
  for(const r of future)next=withWeeklyFolgas(next,'Sab',second,r.effectiveDate,true);
  changes.set(e.id,next);
 }
 const next={...state,employees:state.employees.map(e=>changes.get(e.id)||e)};
 // Evita criar seis dias seguidos durante a transição da regra antiga.
 for(const e of team){
  const updated=changes.get(e.id)!;
  let consecutive=0;
  for(let i=-6;i<14;i++){
   const d=moveDay(date,i);
   consecutive=status(updated,at(d),next)==='T'?consecutive+1:0;
   if(i>=0&&consecutive>5)throw Error(e.name+': a transição cria mais de cinco dias seguidos em '+d+'. Ajuste a vigência ou a exceção individual.');
  }
 }
 return {state:next,count:team.length};
}

/** Explain a scheduled fixed-group change without treating historical dates as current errors. */
export function nightGroupTransition(employees:Employee[],reference:string){
 const night=employees.filter(e=>e.shift==='3º'&&e.active&&availableForWork(e,at(reference)));
 const outside=night.filter(e=>!savedFixedGroup(e,reference));
 if(!outside.length)return null;
 const futureDates=[...new Set(outside.flatMap(e=>(e.restRules||[]).filter(r=>r.effectiveDate>reference&&savedFixedGroup(e,r.effectiveDate)).map(r=>r.effectiveDate)))].sort();
 if(!futureDates.length)return null;
 const date=futureDates[0];
 const next=employees.filter(e=>e.shift==='3º'&&e.active&&availableForWork(e,at(date)));
 return {date,outside:outside.length,scheduled:outside.filter(e=>availableForWork(e,at(date))&&savedFixedGroup(e,date)).length,total:next.length,a:next.filter(e=>savedFixedGroup(e,date)==='A').length,b:next.filter(e=>savedFixedGroup(e,date)==='B').length,pending:next.filter(e=>!savedFixedGroup(e,date)).length};
}
