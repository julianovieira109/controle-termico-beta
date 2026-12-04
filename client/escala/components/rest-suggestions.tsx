import {useMemo,useState} from 'react';
import {businessToday,moveDay,validDay} from '../lib/business-date';
import {suggestPendingRest} from '../lib/rest-suggestions';
import {readOnly} from '../bridge';
import type {State} from '../lib/roster';
function defaultDate(){const today=businessToday();const day=new Date(today+'T12:00:00').getDay();return moveDay(today,(7-day)%7||7);}
export default function RestSuggestions({state,busy,save}:{state:State;busy:boolean;save:(next:State,action:string)=>Promise<boolean>}){
 const [date,setDate]=useState(defaultDate),[message,setMessage]=useState(''),[expanded,setExpanded]=useState(false);
 const batch=useMemo(()=>validDay(date)&&date>=businessToday()?suggestPendingRest(state,date):null,[state,date]);
 const count=batch?.suggestions.length||0,blocked=batch?.blocked.length||0;
 async function approve(){
  if(!batch||!count||busy||readOnly()||date<businessToday())return;
  if(!confirm('Salvar '+count+' sugestões a partir de '+date.split('-').reverse().join('/')+'? Os grupos existentes, horários e dados oficiais permanecem preservados. Esta aprovação não homologa a capacidade operacional.'))return;
  setMessage('');
  if(await save(batch.state,'Sugestões cadastrais: '+count+' folgas definidas; vigência '+date))setMessage('Folgas salvas. Confira a programação e o dimensionamento.');
 }
 return <section className="dimension-panel rest-suggestion-panel">
 <h3>Sugestões após atualização cadastral</h3><p>Na Transzilog, o sistema aplica automaticamente as folgas elegíveis ao carregar o planejamento. Esta tela permite conferir as exceções e simular outras vigências. Os grupos já definidos são preservados.</p>
 <div className="dimension-controls"><label>Vigência da sugestão<input type="date" min={businessToday()} value={date} onChange={e=>{setDate(e.target.value);setMessage('');}}/></label><strong>{count} sugeridas · {blocked} para revisão individual</strong><button type="button" onClick={()=>setExpanded(!expanded)}>{expanded?'Ocultar':'Conferir sugestões'}</button><button type="button" className="primary" disabled={!count||busy||readOnly()} onClick={approve}>Aprovar {count} folgas em lote</button></div>
 {batch?.warnings.map(w=><p key={w} className="dimension-alert">{w}</p>)}
 {!batch&&<p>Informe uma vigência válida, igual ou posterior a hoje.</p>}
 {expanded&&batch&&<><div className="dataScroll"><table className="dataTable"><thead><tr><th>Colaborador</th><th>Coordenador / turno</th><th>Função</th><th>Folgas sugeridas</th></tr></thead><tbody>{batch.suggestions.map(s=><tr key={s.id}><td><strong>{s.name}</strong><small>{s.id}</small></td><td>{s.coordinator} · {s.shift}</td><td>{s.role}</td><td>{s.off1} / {s.off2}</td></tr>)}</tbody></table></div>{batch.blocked.map(b=><p key={b.id} className="dimension-alert"><strong>{b.name}:</strong> {b.reason}</p>)}</>}
 {message&&<p role="status">{message}</p>}<p className="hint">A atribuição automática usa a data atual da operação; propostas manuais podem usar outra vigência. Pessoas indisponíveis na vigência não entram. A sugestão equilibra contagens por função e equipe; confira horários e mínimos no Dimensionamento operacional.</p>
 </section>;
}
