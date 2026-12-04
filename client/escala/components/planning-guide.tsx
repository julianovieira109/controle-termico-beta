import {unitContext} from '../bridge';
import {groupCoordinatorJourney,journeyLabel} from '../lib/roster-groups';
import {CoordinatorJourneyRows} from './roster-groups';
import {useMemo,useState} from 'react';
import {compareSchedules,comparisonHours,legalWeeklyLimit,legalNote} from '../lib/schedule-comparison';
import {simpleRoster,simpleRosterAlerts} from '../lib/simple-roster';
import {duration,journeyText,selectedJourney,isJourney} from '../lib/journeys';
import {businessToday,moveDay,validDay} from '../lib/business-date';
import {displaySchedule} from '../lib/planning-reference';
import {exportComparisonExcel,exportSuggestionExcel} from '../lib/simulator-excel';
import {days,restRule,status,withWeeklyFolgas,type State} from '../lib/roster';
type Simulation=ReturnType<typeof simpleRoster>&{source:State;hours:40|42|44;date:string};
export default function PlanningGuide({state,busy,reloadOfficial}:{state:State;busy:boolean;reloadOfficial:()=>Promise<State|null>}){
 const [hours,setHours]=useState<40|42|44>(40),[date,setDate]=useState(businessToday);
 const [draft,setDraft]=useState<Simulation|null>(null),[generating,setGenerating]=useState(false),[error,setError]=useState(''),[query,setQuery]=useState(''),[turn,setTurn]=useState(''),[coordinator,setCoordinator]=useState('');
 const [pdfBusy,setPdfBusy]=useState(false);
 const [edit,setEdit]=useState<{id:string;off1:string;off2:string;start:string}|null>(null);
 const preview=draft&&draft.source===state&&draft.hours===hours&&draft.date===date?draft:null;
 const weeklyLimit=validDay(date)?legalWeeklyLimit(date):44;
 const selectedLegalNote=validDay(date)?legalNote(hours,date):'';
 const week=useMemo(()=>validDay(date)?Array.from({length:7},(_,i)=>moveDay(date,i)):[],[date]);
 const alerts=useMemo(()=>preview?simpleRosterAlerts(preview.state,preview.ids,date):[],[preview,date]);
 const rows=preview?.state.employees.filter(e=>preview.ids.includes(e.id)&&(!turn||e.shift===turn)&&(!coordinator||(e.coordinatorId||'unassigned')===coordinator)&&`${e.name} ${e.id} ${e.officialShift||e.shift} ${e.coordinatorName||''}`.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')))||[];
 const comparison=useMemo(()=>validDay(date)?compareSchedules(state.employees,date):[],[state,date]);
 function reset(){setEdit(null);setError('');}
 async function generate(){if(generating||busy)return;reset();setGenerating(true);setDraft(null);await new Promise(resolve=>setTimeout(resolve,0));try{const latest=await reloadOfficial();if(!latest)throw Error('Não foi possível atualizar a referência oficial da Senior. Recarregue os dados e tente novamente.');const source={...latest,employees:latest.employees.map(employee=>({...employee,journeys:[]}))};setDraft({...simpleRoster(source,hours,date),source:latest,hours,date});}catch(e){setError((e as Error).message);}finally{setGenerating(false);}}
 function adjust(event:React.FormEvent){event.preventDefault();if(!edit||!preview)return;try{
  const employees=preview.state.employees.map(employee=>{if(employee.id!==edit.id)return employee;const journey=selectedJourney(employee,date);if(!journey)throw Error('Confira a jornada desta pessoa.');const changed={...journey,start:edit.start,effectiveDate:date};if(!isJourney(changed))throw Error('Informe uma entrada válida.');return withWeeklyFolgas({...employee,journeys:[...(employee.journeys||[]).filter(j=>j.effectiveDate!==date),changed]},edit.off1,edit.off2,date,true);});
  setDraft({...preview,state:{...preview.state,employees}});setEdit(null);setError('');
 }catch(e){setError((e as Error).message);}}
 async function download(all=false){if(!preview&&!all)return;setError('');try{if(all)await exportComparisonExcel(comparison,date);else if(preview)await exportSuggestionExcel(preview.state,rows,date,hours,week,alerts);}catch(e){setError((e as Error).message||'Não foi possível gerar o Excel.');}}
 async function insertSuggestionPdf(){
  if(!preview||!rows.length||edit||pdfBusy||generating)return;
  setPdfBusy(true);setError('');
  try{
   const {downloadFolgaReport}=await import('../lib/folga-report');
   const context=unitContext();
   downloadFolgaReport(preview.state,rows,week.map(day=>new Date(day+'T12:00:00')),{
    periodLabel:week[0].split('-').reverse().join('/')+' a '+week[week.length-1].split('-').reverse().join('/'),
    filterLabel:[context.companyName,context.branchName,turn?turn+' turno':'Todos os turnos',coordinator?'Coordenador: '+(rows[0]?.coordinatorName||'Sem vínculo'):'Todos os coordenadores',query?'Busca: '+query:''].filter(Boolean).join(' · '),
    referenceDate:date,suggestion:{hours,excluded:preview.excluded.length,alerts:alerts.length}
   });
  }catch(e){setError((e as Error).message||'Não foi possível gerar o PDF da sugestão.');}
  finally{setPdfBusy(false);}
 }
 return <section className="planning-guide simple-roster" aria-label="Simulador simples 5x2">
  <h2>Simular escala 5x2</h2><p>Escolha a jornada e gere a simulação. Nenhum resultado é gravado no sistema.</p>
  <div className="simple-roster-controls"><fieldset><legend>Jornada semanal</legend><div className="simple-roster-hours">{comparisonHours.map(value=><button key={value} type="button" aria-pressed={hours===value} disabled={busy||generating||value>weeklyLimit} title={value>weeklyLimit?`Indisponível nesta vigência: limite de ${weeklyLimit}h semanais.`:undefined} onClick={()=>{setHours(value);reset();}}><strong>{value}h</strong><small>{value>weeklyLimit?'Indisponível nesta vigência':`5 dias de ${duration(value*12)} legais`}</small></button>)}</div></fieldset>
   <label>A partir de<input aria-label="Início da sugestão" type="date" disabled={busy||generating} value={date} onChange={e=>{const next=e.target.value;setDate(next);if(validDay(next)){const limit=legalWeeklyLimit(next);if(hours>limit)setHours(limit);}reset();}}/></label>
   <button type="button" className="primary" disabled={busy||generating||!validDay(date)} onClick={generate}>{generating?'Gerando…':'Gerar sugestão'}</button>
  </div>
  <p className="simple-roster-note"><strong>Somente simulação.</strong> Antes de cada geração, o sistema recarrega a escala e o horário oficiais da Senior. Se a Senior mudar, a próxima simulação usa automaticamente a nova referência. Nada é salvo no planejamento, ponto, BH, controle térmico ou cadastro oficial.</p>
  {validDay(date)&&<p className="simple-roster-note"><strong>Vigência:</strong> limite normal de {weeklyLimit}h semanais.{selectedLegalNote?' '+selectedLegalNote:''}</p>}
  {!validDay(date)&&<p role="alert">Informe uma data válida.</p>}
  {error&&<p role="alert" className="error">{error}</p>}
  {preview&&<>
   <div className="simple-roster-result"><strong>{preview.count} colaboradores · {hours}h por semana</strong><span>{preview.excluded.length} para revisão individual · {alerts.length} {alerts.length===1?'aviso':'avisos'}</span></div>
   <label className="simple-roster-turn">Ver turno<select aria-label="Turno da prévia" value={turn} onChange={e=>setTurn(e.target.value)}><option value="">Todos os turnos</option>{[...new Set(preview.state.employees.filter(e=>preview.ids.includes(e.id)).map(e=>e.shift))].sort().map(value=><option key={value} value={value}>{value==='Outros'?'Outros horários':value+' turno'}</option>)}</select></label><label className="simple-roster-turn">Ver coordenador<select aria-label="Coordenador da prévia" value={coordinator} onChange={e=>setCoordinator(e.target.value)}><option value="">Todos os coordenadores</option>{[...new Map(preview.state.employees.filter(e=>preview.ids.includes(e.id)).map(e=>[e.coordinatorId||'unassigned',e.coordinatorId?e.coordinatorName||'Coordenador sem nome':'Sem coordenador vinculado'])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
   <p>A simulação parte do horário oficial recebido da Senior e calcula apenas uma proposta 5x2 para conferência. Os ajustes feitos nesta tela existem somente nesta prévia.</p>
   <details className="simple-roster-details"><summary>Revisões e filtros</summary><label>Buscar na sugestão<input aria-label="Buscar na sugestão" placeholder="Nome, turno ou líder" value={query} onChange={e=>setQuery(e.target.value)}/></label>{preview.excluded.map(person=><p key={person.id}>{person.name}: {person.reason}</p>)}{alerts.map((alert,i)=><p key={i}>{alert}</p>)}<p>Os avisos servem somente para conferência. A busca filtra a visualização, o Excel e o PDF; nada desta prévia é gravado.</p></details>
   {edit&&<form className="simple-roster-edit" aria-label="Ajustar sugestão individual" onSubmit={adjust}><strong>{preview.state.employees.find(e=>e.id===edit.id)?.name}</strong><label>Entrada<input type="time" required value={edit.start} onChange={e=>setEdit({...edit,start:e.target.value})}/></label><label>Primeira folga<select required value={edit.off1} onChange={e=>setEdit({...edit,off1:e.target.value})}><option value="">Escolha</option>{days.map(day=><option key={day} disabled={edit.off2===day}>{day}</option>)}</select></label><label>Segunda folga<select required value={edit.off2} onChange={e=>setEdit({...edit,off2:e.target.value})}><option value="">Escolha</option>{days.map(day=><option key={day} disabled={edit.off1===day}>{day}</option>)}</select></label><button type="submit">Concluir ajuste</button><button type="button" onClick={()=>setEdit(null)}>Cancelar</button></form>}
   <p className="simple-roster-swipe">Deslize a tabela para ver os outros dias e ajustar a sugestão.</p>
   <div className="dataScroll"><table className="dataTable simple-roster-table"><thead><tr><th>Colaborador / turno / líder</th><th>Jornada sugerida</th>{week.map(day=><th key={day}>{days[(new Date(day+'T12:00:00').getDay()+6)%7]}<small>{day.slice(8)}/{day.slice(5,7)}</small></th>)}<th/></tr></thead><tbody><CoordinatorJourneyRows sections={groupCoordinatorJourney(rows,date)} columns={week.length+3}>{employee=>{const original=state.employees.find(e=>e.id===employee.id)!;return <tr key={employee.id}><td><strong>{employee.name}</strong><small>{employee.officialShift||employee.shift} · {employee.coordinatorName||'Sem vínculo informado'}</small><small>Atual: {displaySchedule(original.schedule)}</small></td><td className="simple-roster-new-time">{journeyLabel(employee,date)}</td>{week.map(day=>{const mark=status(employee,new Date(day+'T12:00:00'),preview.state),journey=selectedJourney(employee,day);return <td key={day} title={mark==='T'&&journey?journeyText(journey):undefined} className={mark==='F'?'simple-roster-off':''}>{mark==='F'?'Folga':mark==='A'?'Ausência':mark==='T'&&journey?'Trabalho':'Revisar'}{mark==='T'&&journey&&selectedJourney(employee,date)&&journeyText(journey)!==journeyText(selectedJourney(employee,date)!)&&<small>{journeyText(journey)}</small>}</td>})}<td><button type="button" disabled={busy||generating||Boolean(edit)} onClick={()=>{const rule=restRule(employee,date);setEdit({id:employee.id,off1:rule.off1,off2:rule.off2,start:selectedJourney(employee,date)?.start||''});setError('');}}>Ajustar</button></td></tr>}}</CoordinatorJourneyRows></tbody></table></div>
   {!rows.length&&<p>Nenhum colaborador nesta visualização.</p>}
   <div className="operational-actions"><button type="button" className="primary" disabled={!rows.length||Boolean(edit)||pdfBusy||generating} onClick={insertSuggestionPdf}>{pdfBusy?'Gerando PDF…':'Inserir sugestão no relatório PDF'}</button><button type="button" disabled={!rows.length||Boolean(edit)} onClick={()=>download()}>Baixar sugestão (Excel)</button><span>Simulação temporária: fechar ou gerar novamente descarta a prévia.</span></div>
  </>}
  <details className="simple-roster-details"><summary>Comparar as três jornadas</summary><p>Mesma entrada e intervalo atuais, com a saída calculada para cada carga.</p><div className="dataScroll"><table className="dataTable"><thead><tr><th>Colaborador</th>{comparisonHours.map(value=><th key={value}>{value}h</th>)}</tr></thead><tbody>{comparison.map(row=><tr key={row.employee.id}><td>{row.employee.name}</td>{row.options.map(option=><td key={option.hours}>{option.text}</td>)}</tr>)}</tbody></table></div><button type="button" disabled={!comparison.length} onClick={()=>download(true)}>Baixar comparação (Excel)</button></details>
 </section>;
}
