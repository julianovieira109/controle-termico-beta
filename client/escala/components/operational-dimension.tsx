import {useMemo,useState} from 'react';
import {businessToday,validDay} from '../lib/business-date';
import {availableForWork,type State} from '../lib/roster';
import {journeyLabel} from '../lib/roster-groups';
import {unitContext,readOnly} from '../bridge';
import {defaultMinima,operationalRoles,operationalRole,groupSummary,fixedGroup,suggestUnassigned,transferCandidates,operationalCoverage,intervalLabel,applyFixedGroupDraft,type Minima,type GroupDraft,type FixedGroup} from '../lib/operational-dimension';
export default function OperationalDimension({state,busy,save}:{state:State;busy:boolean;save:(next:State,action:string)=>Promise<boolean>}){
 const [date,setDate]=useState(businessToday),[shift,setShift]=useState('3º'),[coordinator,setCoordinator]=useState('Todos'),[minima,setMinima]=useState<Minima>({...defaultMinima}),[draft,setDraft]=useState<GroupDraft>({}),[closedDay,setClosedDay]=useState('Dom'),[pasteA,setPasteA]=useState(''),[pasteB,setPasteB]=useState(''),[message,setMessage]=useState(''),[applying,setApplying]=useState(false);
 const valid=validDay(date);
 const night=shift==='3º';
 const scope=useMemo(()=>state.employees.filter(e=>e.shift===shift&&(coordinator==='Todos'||(e.coordinatorId||'unassigned')===coordinator)),[state,shift,coordinator]);
 const team=valid?scope.filter(e=>availableForWork(e,new Date(date+'T12:00:00'))):[];
 const rows=valid&&night?groupSummary(scope,date,draft,minima):[];
 const coverage=useMemo(()=>valid?operationalCoverage(state,scope,date,minima,draft,night,closedDay):[],[state,scope,date,minima,draft,night,closedDay,valid]);
 const transfers=valid&&night?transferCandidates(scope,date,draft,minima):[];
 const unassigned=team.filter(e=>night&&!fixedGroup(e,date,draft)).length;
 const reset=()=>{setDraft({});setPasteA('');setPasteB('');setMessage('');};
 function readLists(){
  const normalize=(id:string)=>id.replace(/^0+(?=\d)/,'');
  const parse=(value:string)=>[...new Set(value.split(/[\s,;]+/).filter(Boolean).map(normalize))];
  const a=parse(pasteA),b=parse(pasteB),duplicates=a.filter(id=>b.includes(id)),unknown=[...a,...b].filter(id=>!team.some(e=>normalize(e.id)===id));
  if(duplicates.length||unknown.length){setMessage([duplicates.length?'Matrículas nos dois grupos: '+duplicates.join(', '):'',unknown.length?'Não localizadas no recorte ativo: '+[...new Set(unknown)].join(', '):''].filter(Boolean).join(' | '));return;}
  const next={...draft};
  for(const e of team){const id=normalize(e.id);if(a.includes(id))next[e.id]='A';if(b.includes(id))next[e.id]='B';}
  setDraft(next);setMessage('Listas carregadas somente na simulação. Confira as mudanças antes de utilizar.');
 }
 async function apply(){
  if(readOnly()||applying||busy||!night||!valid||date<businessToday()||unassigned||!Object.keys(draft).length)return;
  if(rows.some(r=>r.minimum>0&&(r.a<r.minimum||r.b<r.minimum))){setMessage('Os dois grupos devem atender aos mínimos por função antes de aplicar.');return;}
  try{
   const next=applyFixedGroupDraft(state,scope.map(e=>e.id),date,draft);
   const warning=coverage.some(r=>!r.adequate)?' ATENÇÃO: existem alertas no diagnóstico; salvar não significa homologar a cobertura.':'';
   if(!confirm('Aplicar as folgas fixas de '+next.count+' pessoas a partir de '+date.split('-').reverse().join('/')+'? A programação anterior à vigência, as jornadas e exceções são preservadas. Regras futuras idênticas à regra antiga serão alinhadas aos novos grupos.'+warning))return;
   setApplying(true);
   if(await save(next.state,'Grupos fixos 3º turno: '+next.count+' pessoas a partir de '+date+'; A Sex/Sab, B Sab/Dom.')){reset();setMessage('Folgas fixas salvas no planejamento. Confira a cobertura.');}
  }catch(e){setMessage((e as Error).message);}finally{setApplying(false);}
 }
 async function loadProposal(file:File|undefined){
  if(!file)return;
  try{
   const p=JSON.parse(await file.text());
   if(p.schema!=='ct-fixed-groups-v1'||p.branchId!==unitContext().branchId||p.companyId!==unitContext().companyId||!Array.isArray(p.a)||!Array.isArray(p.b)||!validDay(p.effectiveDate)||p.effectiveDate<businessToday())throw Error('Proposta inválida, vencida ou de outra unidade.');
   const norm=(id:string)=>String(id).replace(/^0+(?=\d)/,'');
   const a=p.a.map(norm),b=p.b.map(norm);
   const members=state.employees.filter(e=>e.shift==='3º'&&availableForWork(e,new Date(p.effectiveDate+'T12:00:00')));
   const all=[...a,...b];
   if(new Set(all).size!==all.length||members.length!==all.length||members.some(e=>!all.includes(norm(e.id))))throw Error('A equipe mudou ou há matrículas repetidas. Confira a proposta antes de aplicar.');
   setShift('3º');setCoordinator('Todos');setDate(p.effectiveDate);setPasteA(a.join(' '));setPasteB(b.join(' '));
   setDraft(Object.fromEntries(members.map(e=>[e.id,a.includes(norm(e.id))?'A':'B'])) as GroupDraft);
   setMessage('Proposta carregada para conferência. Use Aplicar folgas fixas para salvar.');
  }catch(e){setMessage((e as Error).message);}
 }
 function download(){
  const quote=(v:unknown)=>{let s=String(v??'');if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  const data=[['DIMENSIONAMENTO OPERACIONAL — SIMULAÇÃO NÃO GRAVADA'],[unitContext().companyName,unitContext().branchName,date,shift,coordinator==='Todos'?'Todos os coordenadores':team.find(e=>(e.coordinatorId||'unassigned')===coordinator)?.coordinatorName||'Sem vínculo'],[],['Função','Mínimo simultâneo'],...operationalRoles.map(r=>[r,minima[r]]),[],['Matrícula','Colaborador','Cargo','Função','Coordenador','Jornada','Grupo simulado'],...team.map(e=>[e.id,e.name,e.role,operationalRole(e),e.coordinatorName,journeyLabel(e,date),night?fixedGroup(e,date,draft)||'Pendente':'Planejamento existente']),[],['Data de entrada','Situação','Pessoas',...operationalRoles,'Pendências','Intervalos descobertos'],...coverage.map(r=>[r.date,r.adequate?(r.closed?'Fechado':'Mínimos atendidos'):'Revisar',r.present,...operationalRoles.map(role=>r.count[role]),[...r.pending,...r.unknown,...r.unknownRoles].join(' | '),r.gaps.map(g=>g.role+' '+intervalLabel(g.from)+'–'+intervalLabel(g.to)+' '+g.present+'/'+g.minimum).join(' | ')])];
  const url=URL.createObjectURL(new Blob(['\uFEFF'+data.map(row=>row.map(quote).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='Dimensionamento_Operacional_'+date+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="dimension-panel">
  <h2>Dimensionamento operacional</h2><p>Simulação de cobertura simultânea por função, coordenador e turno. Não altera o cadastro ou o ponto. O planejamento somente muda ao confirmar a aplicação das folgas.</p>
  <div className="dimension-controls"><label>Data de entrada<input type="date" value={date} onChange={e=>{setDate(e.target.value);reset();}}/></label><label>Turno<select value={shift} onChange={e=>{setShift(e.target.value);setCoordinator('Todos');reset();}}>{['1º','2º','3º'].map(s=><option key={s}>{s}</option>)}</select></label><label>Coordenador<select value={coordinator} onChange={e=>{setCoordinator(e.target.value);reset();}}><option value="Todos">Todos os coordenadores</option>{[...new Map(state.employees.filter(e=>e.shift===shift).map(e=>[e.coordinatorId||'unassigned',e.coordinatorName||'Sem coordenador vinculado'])).entries()].sort((a,b)=>a[1].localeCompare(b[1],'pt-BR')).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>{!night&&<label>Dia fechado (simulação)<select value={closedDay} onChange={e=>setClosedDay(e.target.value)}>{['Dom','Seg','Ter','Qua','Qui','Sex','Sab','Nenhum'].map(s=><option key={s}>{s}</option>)}</select></label>}</div>
  <p className="hint">{night?'Grupo A: sexta e sábado. Grupo B: sábado e domingo. As folgas são pela data de entrada; o trabalho após meia-noite pertence à jornada iniciada no dia anterior.':'A cobertura usa as folgas e jornadas salvas para o turno selecionado.'} Selecione um coordenador para avaliar sua equipe sem somar pessoas de outros responsáveis.</p>
  <h3>Mínimos por função</h3><div className="dimension-controls">{operationalRoles.map(role=><label key={role}>{role}<input type="number" min={1} max={200} value={minima[role]} onChange={e=>setMinima({...minima,[role]:Math.max(1,Math.min(200,Math.trunc(Number(e.target.value)||1)))})}/></label>)}</div><p className="hint">Mínimos iniciais de 1 por função, somente para simulação. Ajuste segundo o volume e a necessidade real. Liderança de apoio não substitui a supervisão de expedição/armazém/operação. A janela de referência vem dos horários disponíveis; não estima produtividade.</p>
  {!valid?<p role="alert">Informe uma data válida.</p>:!team.length?<p>Nenhum colaborador disponível neste recorte.</p>:<>
  {night&&<><h3>Grupos fixos · {team.length} pessoas disponíveis</h3><p>{unassigned} sem grupo confirmado na simulação. Os grupos salvos compatíveis são recuperados; sugestões não movem quem já tem grupo.</p><div className="dataScroll"><table className="dataTable"><thead><tr><th>Função</th><th>Total</th><th>A · Sex/Sáb</th><th>B · Sáb/Dom</th><th>Pendente</th><th>Falta estrutural*</th></tr></thead><tbody>{rows.map(r=><tr key={r.role}><td><strong>{r.role}</strong></td><td>{r.total}</td><td>{r.a}</td><td>{r.b}</td><td>{r.pending}</td><td>{r.structuralGap||'—'}</td></tr>)}</tbody></table></div><p className="hint">* Limite inferior de pessoas adicionais por função para que ambos os grupos tenham o mínimo; não é uma recomendação definitiva de contratação. Não considera volume, habilitação, férias ou afastamentos não cadastrados.</p>
  <details><summary>Carregar listas por matrícula</summary><div className="dimension-controls"><label>Grupo A<textarea rows={3} value={pasteA} onChange={e=>setPasteA(e.target.value)} placeholder="Matrículas separadas por espaço ou vírgula"/></label><label>Grupo B<textarea rows={3} value={pasteB} onChange={e=>setPasteB(e.target.value)} placeholder="Matrículas separadas por espaço ou vírgula"/></label><button onClick={readLists}>Conferir e carregar prévia</button></div></details><div className="dimension-controls"><label>Carregar proposta de grupos (JSON)<input type="file" accept=".json,application/json" disabled={busy||applying} onChange={e=>{void loadProposal(e.target.files?.[0]);e.target.value='';}}/></label></div>
  <div className="dimension-controls"><button onClick={()=>setDraft(suggestUnassigned(scope,date,draft,minima))}>Sugerir grupos para funções pendentes</button><button onClick={reset}>Restaurar grupos salvos</button></div>
  <details><summary>Composição e ajustes individuais (simulação)</summary><div className="dataScroll"><table className="dataTable"><thead><tr><th>Colaborador</th><th>Função</th><th>Jornada</th><th>Grupo</th></tr></thead><tbody>{[...team].sort((a,b)=>operationalRole(a).localeCompare(operationalRole(b),'pt-BR')||a.name.localeCompare(b.name,'pt-BR')).map(e=><tr key={e.id}><td><strong>{e.name}</strong><small>{e.id} · {e.coordinatorName||'Sem coordenador'}</small></td><td>{operationalRole(e)}<small>{e.role}</small></td><td>{journeyLabel(e,date)}</td><td><select aria-label={'Grupo de '+e.name} value={fixedGroup(e,date,draft)} onChange={event=>setDraft({...draft,[e.id]:event.target.value as FixedGroup})}><option value="">Pendente</option><option value="A">A · Sex/Sáb</option><option value="B">B · Sáb/Dom</option></select></td></tr>)}</tbody></table></div></details>
  <details open><summary>Sugestões de transferência para conferência</summary>{!transfers.length?<p>Nenhuma transferência numérica sugerida. Confira os horários e as pendências abaixo.</p>:transfers.map(t=><article className="dimension-alert" key={t.role}><strong>{t.role}: avaliar {t.quantity} do grupo {t.from} para {t.to}</strong><p>Possíveis nomes: {t.candidates.map(e=>e.name).join(', ')}.</p></article>)}<p className="hint">Sugestões por contagem, não movimentam ninguém. Teste manualmente a proposta acima e confira cobertura e intervalos.</p></details></>}
  <h3>Cobertura dos próximos sete dias de entrada</h3><div className="dataScroll"><table className="dataTable"><thead><tr><th>Data</th><th>Pessoas</th>{operationalRoles.map(role=><th key={role}>{role}</th>)}<th>Diagnóstico</th></tr></thead><tbody>{coverage.map(r=><tr key={r.date}><td>{r.weekday} · {r.date.split('-').reverse().join('/')}</td><td>{r.present}</td>{operationalRoles.map(role=><td key={role} className={!r.closed&&r.count[role]<minima[role]?'dimension-gap':''}>{r.count[role]}{!r.closed?'/'+minima[role]:''}</td>)}<td><strong>{r.adequate?r.closed?'Fechado':'Mínimos atendidos':'Revisar'}</strong>{!r.closed&&<small>{r.gaps.length} intervalos descobertos · {r.pending.length} grupos/folgas pendentes</small>}</td></tr>)}</tbody></table></div>
  <details open><summary>Horários descobertos e pendências</summary>{coverage.filter(r=>!r.adequate).map(r=><article key={r.date} className="dimension-alert"><strong>{r.weekday} · {r.date.split('-').reverse().join('/')}</strong>{r.closed&&r.present>0&&<p>Trabalho registrado no dia fechado: {r.present} pessoas.</p>}{!r.closed&&!r.hasReference&&<p>Sem janela operacional conhecida.</p>}{!r.closed&&r.shortages.length>0&&<p>Déficit diário: {r.shortages.map(s=>s.role+' −'+s.missing).join(' · ')}</p>}{!r.closed&&r.gaps.map((g,i)=><div key={i}>{g.role}: {intervalLabel(g.from)}–{intervalLabel(g.to)} · {g.present}/{g.minimum}</div>)}{!r.closed&&r.pending.length>0&&<p>Folga/grupo a conferir: {r.pending.join(', ')}</p>}{!r.closed&&r.unknown.length>0&&<p>Horário incompleto: {r.unknown.join(', ')}</p>}{!r.closed&&r.unknownRoles.length>0&&<p>Função a classificar: {r.unknownRoles.join(', ')}</p>}</article>)}{coverage.every(r=>r.adequate)&&<p>Sem déficits identificados nos parâmetros simulados.</p>}</details>
  <div className="dimension-controls"><button className="primary" onClick={download}>Exportar diagnóstico (CSV)</button>{night&&!readOnly()&&<button className="primary" disabled={busy||applying||!valid||date<businessToday()||unassigned>0||!Object.keys(draft).length} onClick={apply}>{applying?'Salvando…':'Aplicar folgas fixas'}</button>}</div>{message&&<p role="status" className="dimension-alert">{message}</p>}<p className="hint">A prévia é temporária até salvar. A aplicação altera somente a programação 5x2, não o ponto ou a Senior.</p>
  </>}
 </section>;
}
