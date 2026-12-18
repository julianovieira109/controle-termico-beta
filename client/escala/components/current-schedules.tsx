'use client';
import {undoJourneyChange,type JourneyUndo} from '../lib/journey-transactions';
import {commonReference,specialSchedule} from '../lib/planning-reference';
import {businessToday} from '../lib/business-date';
import {useRef,useState} from 'react';
import {Clock3,ChevronDown} from 'lucide-react';
import {scheduleSegments} from '../lib/schedule-display';
import {isApprentice,scheduleCatalog} from '../lib/areas';
import {assignJourney,clock,clockMinutes,duration,isJourney,journeyText,selectedJourney,type Journey} from '../lib/journeys';
import {employed,key,type Employee,type State} from '../lib/roster';
export default function CurrentSchedules({employees,dates,state,busy,save,scope}:{employees:Employee[];dates:Date[];state:State;busy:boolean;save:(s:State,a:string)=>Promise<boolean>;scope:string}){
 const [expanded,setExpanded]=useState(false),[selectedCode,setCode]=useState(''),[effectiveDate,setDate]=useState(businessToday()),[message,setMessage]=useState(''),[saving,setSaving]=useState(false);const lock=useRef(false);const [draftHours,setDraftHours]=useState<44|42|40|undefined>(),[undo,setUndo]=useState<JourneyUndo|null>(null);
 const [manual,setManual]=useState(false);
 const [times,setTimes]=useState(['','','','']);
 const entries=new Map<string,{label:string;time:string}>();
 for(const e of employees)for(const segment of scheduleSegments(e,dates)){const id=segment.label+'|'+segment.time;entries.set(id,{label:segment.label,time:segment.time});}
 const rows=[...entries.values()];const codes=[...new Set(employees.filter(e=>!specialSchedule(e)).map(e=>e.code))].sort();const code=selectedCode||(codes.length===1?codes[0]:'');
 const targets=employees.filter(e=>e.code===code&&!specialSchedule(e)&&employed(e,new Date(effectiveDate+'T12:00:00')));
 const current=targets.map(e=>selectedJourney(e,effectiveDate));const hoursValues=[...new Set(current.map(j=>j?.hours))];const savedHours=hoursValues.length===1?hoursValues[0]:undefined;const hours=draftHours||savedHours;
 const optionsValues=[...new Set(current.map(j=>j?.option))];const selectedOption=draftHours?undefined:optionsValues.length===1?optionsValues[0]:undefined;
 const base=commonReference(targets);
 function makeJourney(h:44|42|40,n:1|2|3):Journey|undefined{return base?{hours:h,option:n,start:clock(clockMinutes(base.start)+(n===2?-30:n===3?30:0)),breakAfter:base.breakAfter,breakMinutes:base.breakMinutes,effectiveDate,nightReduced:base.nightReduced||undefined,nightExtension:base.nightExtension||undefined}:undefined;}
 const option=selectedOption&&current.every(j=>{if(!j)return false;const planned=makeJourney(j.hours,j.option);return planned&&planned.start===j.start&&planned.breakAfter===j.breakAfter&&planned.breakMinutes===j.breakMinutes;})?selectedOption:undefined;
 const disabled=busy||saving||!code||!targets.length||!base||!effectiveDate;
 const manualTargets=targets.filter(e=>!e.notice||effectiveDate<=e.notice.workUntil);
 const manualDisabled=busy||saving||!code||!manualTargets.length||!effectiveDate||!hours;
 const [start,breakStart,breakEnd,end]=times.map(clockMinutes);
 const elapsed=(from:number,to:number)=>(to-from+1440)%1440;
 const firstBlock=elapsed(start,breakStart), interval=elapsed(breakStart,breakEnd), secondBlock=elapsed(breakEnd,end);
 const work=firstBlock+secondBlock;
 const manualJourney:Journey|undefined=hours&&firstBlock>0&&secondBlock>0&&work+interval<1440&&work===hours*12
  ?{hours,option:1,start:times[0],breakAfter:firstBlock,breakMinutes:interval,effectiveDate}
  :undefined;
 const validManual=isJourney(manualJourney);
 async function change(journey:Journey|undefined,mode:string){
  if(busy||saving||lock.current)return;
  const selected=mode==='manual'?manualTargets:targets;
  if(!selected.length)return;
  if(!isJourney(journey)){setMessage('Confira os horários e a data de início.');return;}
  lock.current=true;setSaving(true);setMessage('');
  try{
   const ids=new Set(selected.map(e=>e.id));
   const description=`${journey.hours}h · ${journeyText(journey)}`;
   if(await save({...state,employees:assignJourney(state.employees,ids,journey)},`Troca de jornada (${mode}) — ${scope}, escala ${code}: ${description}, vigência ${effectiveDate}; matrículas: ${[...ids].join(', ')}`)){
    setUndo({date:effectiveDate,journey,previous:selected.map(e=>({id:e.id,journeys:e.journeys?.map(j=>({...j}))}))});
    setDraftHours(undefined);setManual(false);setTimes(['','','','']);
    setMessage(`${description} — atualizado para ${ids.size} colaboradores.`);
   }else setMessage('Não foi possível salvar. A jornada anterior foi mantida.');
  }finally{lock.current=false;setSaving(false);}
 }
 async function undoLast(){if(!undo||busy||saving||lock.current)return;let employees:Employee[];try{employees=undoJourneyChange(state.employees,undo);}catch(error){setMessage((error as Error).message);return;}lock.current=true;setSaving(true);try{if(await save({...state,employees},`Desfeita última troca de jornada, vigência ${undo.date}: ${undo.previous.map(e=>e.id).join(', ')}`)){setUndo(null);setDraftHours(undefined);setMessage('Última troca desfeita. Demais alterações preservadas.');}}finally{lock.current=false;setSaving(false);}}
 return <div className="scheduleWorkspace"><div className="currentSchedules" aria-label="Escalas e horários do planejamento"><Clock3 size={16}/><div className="currentSchedulesBody">{(expanded?rows:rows.slice(0,2)).map(r=><div className="currentSchedule" key={r.label+r.time}><strong>{r.label}</strong><span>{r.time}</span></div>)}{!rows.length&&<span>Nenhuma escala no período.</span>}</div>{rows.length>2&&<button className="scheduleMore" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'Recolher':`+ ${rows.length-2} horários`}<ChevronDown size={13}/></button>}</div><div className="quickScheduleControls"><label>Código da escala original<select aria-label="Escala do turno para alterar" disabled={busy||saving||!codes.length} value={code} onChange={e=>{setCode(e.target.value);setDraftHours(undefined);setMessage('');}}><option value="">Selecione a escala</option>{codes.map(c=><option key={c} value={c}>{c||'Sem código'}{' · '+(employees.find(e=>e.code===c)?.schedule||'Horário não informado')}</option>)}</select></label><label>Jornada planejada<select aria-label="Alterar carga semanal automaticamente" disabled={busy||saving||!code||!targets.length} value={hours||''} onChange={e=>{if(e.target.value){setDraftHours(Number(e.target.value) as 44|42|40);setMessage('Prévia: escolha um modelo ou preencha o horário manual.');}}}><option value="">{hoursValues.length>1?'Cargas diferentes':'Escolha a carga'}</option>{[44,42,40].map(h=><option key={h} value={h}>{h}h · 5x2</option>)}</select></label><label>Horário<select aria-label="Alterar horário automaticamente" disabled={manual||disabled||!hours} value={option||''} onChange={e=>{if(e.target.value&&hours)void change(makeJourney(hours,Number(e.target.value) as 1|2|3),'automática');}}><option value="">{draftHours?'Escolha para salvar a troca':savedHours&&!option?'Personalizado ou múltiplos':'Escolha o horário'}</option>{([1,2,3] as const).map(n=>{const j=makeJourney(hours||44,n);return <option key={n} value={n}>Opção {n} · {j?journeyText(j):'Horário não definido'}</option>;})}</select></label><label>A partir de<input aria-label="Início da alteração automática" type="date" disabled={busy||saving} value={effectiveDate} onChange={e=>{setDate(e.target.value);setDraftHours(undefined);setMessage('');}}/></label><small>{saving?'Salvando alteração…':!code?'Selecione o código da escala.':!targets.length?'Nenhum colaborador com vínculo na data escolhida.':!base?'Defina o horário em Jornadas de trabalho.':`${scope} · ${targets.length} colaboradores · início ${effectiveDate.split('-').reverse().join('/')} · aprendiz preservada`}</small></div>
 <button type="button" disabled={busy||saving||!targets.length} aria-expanded={manual} onClick={()=>{setManual(!manual);setMessage('');}}>Horário manual</button>
 {manual&&<fieldset className="quickScheduleControls">
  <legend>Horário manual em minutos de relógio</legend>
  {['Entrada','Saída para intervalo','Retorno do intervalo','Saída'].map((label,index)=><label key={label}>{label}
   <input type="time" value={times[index]} disabled={busy||saving} onChange={event=>{const value=event.target.value;setTimes(previous=>previous.map((time,i)=>i===index?value:time));}}/>
  </label>)}
  <small role="status">{!hours?'Selecione a jornada semanal.':!times.every(Boolean)?'Preencha os quatro horários.':!validManual?`Confira a sequência dos horários, o intervalo de 15 a 180 minutos e o total de ${hours}h em cinco dias.`:`${duration(work)} por dia · ${hours}h por semana · ${manualTargets.length} colaboradores · vigência ${effectiveDate.split('-').reverse().join('/')}`}</small>
  <button type="button" disabled={manualDisabled||!validManual} onClick={()=>void change(manualJourney,'manual')}>Salvar horário manual</button>
 </fieldset>}
 {message&&<p className="quickScheduleMessage" role="status">{message}</p>}{undo&&<div className="scheduleUndo"><button disabled={busy||saving} onClick={undoLast}>Desfazer última troca de jornada</button><small>Disponível nesta sessão. Conferência de alterações posteriores antes de desfazer.</small></div>}</div>;
}
