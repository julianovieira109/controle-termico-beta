import {hourlyCoverage} from './leadership-hours';
import {businessToday} from './business-date';
import {officialLeadershipRecord,type LeadershipLevel} from './official-leadership';
import {days,employed,availableForWork,key,status,planned,withWeeklyFolgas,weeklyRestDays,primaryRestDay,type Employee,type State} from './roster';
import {isApprentice} from './areas';
export function isLeader(e:Employee){if(isApprentice(e))return false;if(e.leader!==undefined)return e.leader;if(e.leadershipLevel)return true;return /\b(lider|encarregado|enc|coordenador|coord|supervisor)\b/.test((e.role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());}
export function leadershipLabel(e:Employee):LeadershipLevel|''{if(!isLeader(e))return '';if(e.leadershipLevel)return e.leadershipLevel;const record=officialLeadershipRecord(e);const role=(e.role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();return /\bsupervisor\b/.test(role)?'Supervisor':/\b(coord|coordenador)\b/.test(role)?'Coordenador':/\b(enc|encarregado)\b/.test(role)?'Encarregado':/\blider\b/.test(role)?'Líder':record?.level||'Líder';}
// Operational coverage is independent of administrative/commercial classification.
// A coordinator view spans all planned turns, but coverage still requires working hours.
const operationalTurns=['1º','2º','3º'];
function coordinatorKey(e:Employee){const id=e.planningCoordinator?.id||e.coordinatorId;return id?'coord:'+id:'';}
export function leadershipSections(employees:Employee[]){
 const options:{key:string;label:string}[]=operationalTurns.filter(shift=>employees.some(e=>e.shift===shift)).map(shift=>({key:shift+' turno',label:shift+' turno'}));
 const groups=new Map<string,string>();
 for(const e of employees){
  const id=coordinatorKey(e);
  if(id)groups.set(id,e.planningCoordinator?.name||e.coordinatorName||'Sem nome');
 }
 for(const [key,name] of [...groups].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')||a[0].localeCompare(b[0])))options.push({key,label:'Coordenação: '+name});
 if(employees.some(e=>!operationalTurns.includes(e.shift)&&!coordinatorKey(e)))options.push({key:'Outros horários',label:'Outros horários sem coordenação'});
 return options;
}
export function leadershipTeam(employees:Employee[],section:string){
 if(section.startsWith('coord:'))return employees.filter(e=>coordinatorKey(e)===section);
 if(section==='Outros horários')return employees.filter(e=>!operationalTurns.includes(e.shift)&&!coordinatorKey(e));
 return employees.filter(e=>operationalTurns.includes(e.shift)&&e.shift+' turno'===section);
}
export function leadershipSectionFor(e:Employee){return coordinatorKey(e)||(operationalTurns.includes(e.shift)?e.shift+' turno':'Outros horários');}
export function leaderCoverage(state:State,ds:Date[],section:string,levels:LeadershipLevel[]=['Líder','Encarregado','Supervisor','Coordenador']){const team=leadershipTeam(state.employees,section);const counts=(e:Employee)=>isLeader(e)&&levels.includes(leadershipLabel(e) as LeadershipLevel);return ds.map(date=>{const working=team.filter(e=>status(e,date,state)==='T');const hourly=hourlyCoverage(state,team,key(date),counts);return {date:key(date),workers:working.length,leaders:working.filter(counts).length,required:working.length>0||hourly.hasOperation,...hourly};});}
export function newlyUncovered(before:State,after:State,ds:Date[]){const sections=leadershipSections(before.employees).filter(option=>leadershipTeam(before.employees,option.key).some(isLeader));return sections.flatMap(({key:section,label})=>{const prior=leaderCoverage(before,ds,section);return leaderCoverage(after,ds,section).filter((r,i)=>r.required&&((!r.leaders&&prior[i].leaders>0)||(r.gapMinutes>prior[i].gapMinutes&&r.checked&&prior[i].checked))).map(r=>label+' em '+r.date.split('-').reverse().join('/'));});}
export function staggerLeaders(state:State,ds:Date[],section:string,effectiveDate=businessToday(),levels:LeadershipLevel[]=['Líder','Encarregado','Supervisor','Coordenador']){const leaders=leadershipTeam(state.employees,section).filter(e=>!(e.shift==='3º'&&weeklyRestDays(e,effectiveDate).length===2&&weeklyRestDays(e,effectiveDate).includes('Sab')&&(weeklyRestDays(e,effectiveDate).includes('Sex')||weeklyRestDays(e,effectiveDate).includes('Dom')))&&isLeader(e)&&levels.includes(leadershipLabel(e) as LeadershipLevel)&&planned(e,effectiveDate)&&weeklyRestDays(e,effectiveDate).length===2&&ds.some(d=>availableForWork(e,d))).sort((a,b)=>a.id.localeCompare(b.id));let proposed:State={...state,employees:state.employees.map(e=>({...e}))};const score=(s:State)=>{const c=leaderCoverage(s,ds,section,levels);return c.reduce((n,r)=>n+r.gapMinutes,0)*10000+c.filter(r=>r.required&&!r.leaders).length*10000+c.filter(r=>r.required).reduce((n,r)=>n+(leaders.length-r.leaders)**2,0);};let current=score(proposed);for(let pass=0;pass<4;pass++){let changed=false;for(const leader of leaders){let best=proposed;let bestScore=current;for(const day of days.filter(d=>d!==primaryRestDay(leader,effectiveDate))){const candidate={...proposed,employees:proposed.employees.map(e=>e.id===leader.id?withWeeklyFolgas(e,primaryRestDay(e,effectiveDate),day,effectiveDate):e)};const value=score(candidate);if(value<bestScore){bestScore=value;best=candidate;}}if(best!==proposed){changed=true;proposed=best;current=bestScore;}}if(!changed)break;}const changes=proposed.employees.filter(e=>weeklyRestDays(e,effectiveDate).join()!==weeklyRestDays(state.employees.find(x=>x.id===e.id)!,effectiveDate).join()).map(e=>{const before=state.employees.find(x=>x.id===e.id)!;const off1=primaryRestDay(e,effectiveDate);return {id:e.id,name:e.name,off1,before:weeklyRestDays(before,effectiveDate).find(d=>d!==primaryRestDay(before,effectiveDate))||'',after:weeklyRestDays(e,effectiveDate).find(d=>d!==off1)||''};});return {state:proposed,changes,coverage:leaderCoverage(proposed,ds,section,levels)};}
