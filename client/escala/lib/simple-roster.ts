import {applyComparisonHours} from './schedule-comparison';
import {operationalDefaults,generateOperational} from './operational-generator';
import {availableForWork,issues,planned,weeklyRestDays,withWeeklyFolgas,type State,type Employee} from './roster';
import {moveDay,validDay} from './business-date';
import {hourlyCoverage} from './leadership-hours';
import {isLeader} from './leadership';
import {savedFixedGroup,operationalRole} from './operational-dimension';
// A weekly suggestion must not mix the legacy third-shift roster with an approved
// fixed-group transition that takes effect during the proposed seven days.
export function suggestionStartDate(state:State,date:string){
 if(!validDay(date))throw Error('Informe uma data válida.');
 const end=moveDay(date,6);
 const changes=state.employees.filter(e=>e.shift==='3º'&&e.active&&availableForWork(e,new Date(date+'T12:00:00'))).flatMap(e=>(e.restRules||[]).filter(r=>r.effectiveDate>=date&&r.effectiveDate<=end&&savedFixedGroup(e,r.effectiveDate)&&!savedFixedGroup(e,moveDay(r.effectiveDate,-1))).map(r=>r.effectiveDate));
 if(!changes.length)return date;
 const effective=changes.sort().at(-1)!;
 const weekday=new Date(effective+'T12:00:00Z').getUTCDay();
 return moveDay(effective,(8-weekday)%7);
}
// Pares de apoio da equipe Reginaldo: manter uma pessoa de cada dupla
// disponível na sexta e no sábado, sem alternar grupos semanalmente.
const supportRestPairs:Record<string,string>={'11297':'Sex','7565':'Sab','9090':'Sex','6012':'Sab'};
export function ciriloRestPair(e:Employee):[string,string]|null{
 if(e.coordinatorName?.trim().toUpperCase()!=='CIRILO CAMPOS'||e.fixedWednesday)return null;
 if(e.id==='9901')return ['Sex','Dom'];
 if(e.id==='2488')return ['Qui','Sab'];
 return ['Sex','Sab']; // Graciano and the remaining eligible team
}
export function simpleRoster(state:State,hours:40|42|44,requestedDate:string){
 const date=suggestionStartDate(state,requestedDate);
 const assigned=applyComparisonHours(state,hours,date);
 const excludedIds=new Set(assigned.excluded.map(e=>e.id));
 const ids=assigned.state.employees.filter(e=>availableForWork(e,new Date(date+'T12:00:00'))&&!excludedIds.has(e.id)).map(e=>e.id);
 const config=operationalDefaults(assigned.state,ids,date,true,true);
 const generated=generateOperational(assigned.state,ids,config);
 // Balance operational leaders per coordinator, keeping already balanced fixed
 // groups unchanged and moving only the surplus. Support leadership is not an
 // operational substitute (estoque, WMS, prevenção, administrativo).
 const leaderGroups=new Map<string,'A'|'B'>();
 const teams=new Map<string,typeof generated.state.employees>();
 for(const e of generated.state.employees){
  if(!ids.includes(e.id)||e.shift!=='3º'||ciriloRestPair(e)||operationalRole(e)!=='Liderança')continue;
  const key=e.coordinatorId||'unassigned';teams.set(key,[...(teams.get(key)||[]),e]);
 }
 for(const team of teams.values()){
  const a=team.filter(e=>savedFixedGroup(e,date)==='A').sort((x,y)=>x.id.localeCompare(y.id,'pt-BR'));
  const b=team.filter(e=>savedFixedGroup(e,date)==='B').sort((x,y)=>x.id.localeCompare(y.id,'pt-BR'));
  const pending=team.filter(e=>!savedFixedGroup(e,date)).sort((x,y)=>x.id.localeCompare(y.id,'pt-BR'));
  for(const e of pending)(a.length<=b.length?a:b).push(e);
  while(a.length>b.length+1)b.push(a.pop()!);
  while(b.length>a.length+1)a.push(b.pop()!);
  for(const e of a)leaderGroups.set(e.id,'A');
  for(const e of b)leaderGroups.set(e.id,'B');
 }
 const employees=generated.state.employees.map(e=>{
  const cirilo=ciriloRestPair(e);
  if(cirilo&&ids.includes(e.id)){
   let next=withWeeklyFolgas(e,cirilo[0],cirilo[1],date,true);
   for(const rule of e.restRules||[])if(rule.effectiveDate>date&&rule.included!==false)next=withWeeklyFolgas(next,cirilo[0],cirilo[1],rule.effectiveDate,true);
   return next;
  }
  if(ids.includes(e.id)&&e.shift==='3º'){
   const role=operationalRole(e);
   const leaderGroup=leaderGroups.get(e.id);
   const nightSecond=role==='Carregador'||role==='Conferente'?'Sex':role==='Separador'||role==='Empilhadeira'?'Dom':leaderGroup?leaderGroup==='A'?'Sex':'Dom':null;
   if(nightSecond){
    let next=leaderGroup&&savedFixedGroup(e,date)===leaderGroup?e:withWeeklyFolgas(e,'Sab',nightSecond,date,true);
    // Only proposal rules are changed; preserve historical dates and individual exceptions.
    for(const rule of e.restRules||[])if(rule.effectiveDate>date&&rule.included!==false)next=withWeeklyFolgas(next,'Sab',nightSecond,rule.effectiveDate,true);
    return next;
   }
  }
  if(ids.includes(e.id)&&e.id==='6216'&&e.shift==='1º'&&e.coordinatorName?.trim().toUpperCase()==='REGINALDO FERREIRA DA SILVA'&&e.name.trim().toUpperCase()==='PATRICK DOS SANTOS DOMICIANO'){
   let next=withWeeklyFolgas(e,'Dom','Sex',date,true);
   for(const rule of e.restRules||[])if(rule.effectiveDate>date&&rule.included!==false)next=withWeeklyFolgas(next,'Dom','Sex',rule.effectiveDate,true);
   return next;
  }
  const second=supportRestPairs[e.id];
  if(!second||!ids.includes(e.id)||e.shift!=='Outros'||e.coordinatorName?.trim().toUpperCase()!=='REGINALDO FERREIRA DA SILVA'||!e.role?.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().includes('SERVICOS GERAIS'))return e;
  let next=withWeeklyFolgas(e,'Dom',second,date,true);
  for(const rule of e.restRules||[])if(rule.effectiveDate>date&&rule.included!==false)next=withWeeklyFolgas(next,'Dom',second,rule.effectiveDate,true);
  return next;
 });
 return {state:{...generated.state,employees},ids,count:assigned.count,excluded:assigned.excluded,effectiveDate:date,requestedDate};
}
export function simpleRosterAlerts(state:State,ids:string[],date:string){
 const alerts=new Set<string>(),dates=Array.from({length:7},(_,i)=>new Date(moveDay(date,i)+'T12:00:00'));
 const team=state.employees.filter(e=>ids.includes(e.id));
 for(const employee of team){
  if(!employee.coordinatorId)alerts.add(`${employee.name}: líder/coordenador não vinculado; conferir a equipe.`);
  if(!employee.role?.trim())alerts.add(`${employee.name}: cargo não informado.`);
  if(employee.shift==='3º'&&!ciriloRestPair(employee)&&!savedFixedGroup(employee,date))alerts.add(`${employee.name}: grupo fixo do 3º turno deve ser Sex/Sáb ou Sáb/Dom.`);
  if(!planned(employee,date)||weeklyRestDays(employee,date).length!==2)alerts.add(`${employee.name}: confira as duas folgas.`);
  for(const issue of issues(employee,dates,state))alerts.add(`${employee.name}: ${issue}`);
 }
 const groups=new Map<string,typeof team>();
 for(const employee of team){const key=JSON.stringify([employee.shift,employee.coordinatorId||'']);groups.set(key,[...(groups.get(key)||[]),employee]);}
 for(const members of groups.values()){
  const first=members[0],label=`${first.officialShift||first.shift} · ${first.coordinatorName||'Sem líder/coordenador vinculado'}`;
  // A cobertura considera toda a equipe do grupo, inclusive pessoas preservadas.
  const fullTeam=state.employees.filter(e=>e.shift===first.shift&&(e.coordinatorId||'')===(first.coordinatorId||''));
  for(let i=0;i<7;i++){
   const day=moveDay(date,i),coverage=hourlyCoverage(state,fullTeam,day,isLeader);
   if(coverage.gapMinutes)alerts.add(`${label}: cobertura de liderança para revisar em ${day.split('-').reverse().join('/')} (${coverage.gapText}).`);
   if(coverage.unknown)alerts.add(`${label}: há horários incompletos para conferir.`);
  }
 }
 return [...alerts];
}
