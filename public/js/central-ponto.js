(function(root){
"use strict";
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const norm=x=>String(x||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toUpperCase();
const fmt=d=>d.split("-").reverse().join("/");
const previous=d=>new Date(Date.parse(d)-86400000).toISOString().slice(0,10);
const status=p=>p.senior_checked===true?"Senior":p.reviewed===true?"Painel":"Pendente";
function build(data,match){
 const team=new Map(data.employees.map(e=>[e.id,e])),rows=[],groups=new Map();
 for(const p of data.days){
  const e=team.get(p.employee_id);
  if(!e||p.work_date<data.start||p.work_date>data.end||p.work_date>=data.today)continue;
  const key=JSON.stringify([e.shift,p.work_date]);
  const g=groups.get(key)||{total:0,marks:0};
  g.total++;
  const marks=Array.isArray(p.markings)&&p.markings.length>0;
  if(marks)g.marks++;
  groups.set(key,g);
  const absent=/^(FALTA|ABSENT)$/i.test(p.point_state)||Number(p.absence_minutes)>0||/\bfalta(s)?\b/i.test(p.occurrence||"");
  if(!absent&&!/^(REVIEW|NO_MARKINGS)$/i.test(p.point_state))continue;
  const night=/^0*56$/.test(p.schedule_code)||/^0*3(?:º|°|\s|$)/.test(e.shift)||/^0*3$/.test(e.shiftCode);
  const start=night?previous(p.work_date):p.work_date;
  rows.push({e,p,start,g,marks,absent,sheet:match(e.name,start),count:0});
 }
 const totals=new Map();
 for(const r of rows){
  r.collection=r.g.total>=3&&!r.g.marks;
  r.kind=r.collection?"Conferir coleta":r.marks?"Batidas parciais ou divergentes":r.absent?"Possível falta":"Conferir jornada";
  if(r.absent&&!r.collection&&!r.marks&&status(r.p)==="Pendente")
   totals.set(r.e.id,(totals.get(r.e.id)||0)+1);
 }
 // Só sinalizar sequência comprovada. Lacunas na importação interrompem a série.
 const history=new Map(data.days.map(p=>[p.employee_id+"|"+p.work_date,p]));
 const pending=new Set(rows.filter(r=>r.absent&&!r.collection&&!r.marks&&status(r.p)==="Pendente").map(r=>r.p));
 for(const r of rows){
  r.count=totals.get(r.e.id)||0;
  if(!pending.has(r.p))continue;
  let streak=1,cursor=r.p.work_date;
  while(streak<3){
   cursor=previous(cursor);
   const before=history.get(r.e.id+"|"+cursor);
   if(!before)break;
   if(pending.has(before))streak++;
   else if(!/^(FOLGA|REST|DSR|DAY_OFF)$/i.test(before.point_state)||before.markings?.length)break;
  }
  if(streak>=3)r.kind="Alerta · 3 ou mais jornadas seguidas";
 }
 return rows.sort((a,b)=>b.count-a.count||a.e.name.localeCompare(b.e.name)||a.start.localeCompare(b.start));
}
function changes(data,card){
 if(!card||!Array.isArray(card.days)||!card.days.length)return [];
 const hits=(data.catalog||data.employees).filter(e=>String(e.registration)===card.registration);
 if(hits.length!==1||!norm(card.name)||norm(hits[0].name)!==norm(card.name))return [];
 const lookup=new Map(card.days.map(d=>[d.date,d.green]));
 if(lookup.size!==card.days.length)return [];
 const e=hits[0];
 return data.days.filter(p=>p.employee_id===e.id&&typeof lookup.get(p.work_date)==="boolean"&&
 p.work_date>=data.start&&p.work_date<=data.end&&p.work_date<data.today&&p.senior_checked!==lookup.get(p.work_date))
 .map(p=>({...key(p),source:"connector",name:e.name,registration:card.registration,green:lookup.get(p.work_date)}));
}
function key(p){return {employee:p.employee_id,date:p.work_date,stamp:p.stamp,rev:p.rev??null};}
function mount(host,data,unit,match,api){
 host.innerHTML='<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><input placeholder="Nome ou matrícula" aria-label="Nome ou matrícula"><select aria-label="Situação"><option>Pendente</option><option>Todos</option><option>Senior</option><option>Painel</option></select><select aria-label="Turno"></select><select aria-label="Coordenador"></select><select aria-label="Ocorrências"><option>Todas as ocorrências</option><option>2 ou mais possíveis faltas</option><option>3 ou mais possíveis faltas</option><option>Conferir coleta</option></select><button type="button" class="secondary">Leitura avulsa do espelho</button><button type="button" class="secondary">Excel (.xml)</button></div><p class="hint">✓ verde = verificado na Senior, sem presumir abono. ✓ azul = revisão no DP360. Sem leitura = indicador desconhecido. Contagem de possíveis faltas em aberto exclui batidas parciais e suspeita de coleta. Os alertas são acumulados na competência.</p><p role="status"></p><strong></strong><div style="overflow:auto"></div>';
 const q=host.querySelector("input"),[state,shift,lead,type]=host.querySelectorAll("select");
 const [sync,excel]=host.querySelectorAll("button"),msg=host.querySelector('[role="status"]'),box=host.lastElementChild;
 const base="/api/dashboard/occurrences/daily-review/checks?";
 const url=base+new URLSearchParams(unit);
 const init=(el,label,k)=>el.innerHTML='<option value="">'+label+'</option>'+[...new Set(data.employees.map(e=>e[k]))].sort().map(v=>'<option>'+esc(v)+'</option>').join("");
 init(shift,"Todos os turnos","shift");init(lead,"Todos os coordenadores","coordinator");
 let list=[],busy=false,closed=false,timer,request;
 function table(){
  return '<table class="occurrences-table"><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join("")+'</tr></thead><tbody>'+list.map((r,i)=>{
   const cells=values(r).map((v,j)=>'<td>'+(j===7?badge(r.p):esc(v))+'</td>').join("");
   return '<tr>'+cells+'<td><button type="button" class="secondary" data-edit="'+i+'">Revisar</button> <button type="button" class="secondary" data-log="'+i+'">Histórico</button></td></tr>';
  }).join("")+'</tbody></table>';
 }
 const head=["Nome e matrícula","Turno / coordenação","Jornada","Senior","Ocorrência","Em aberto¹","Planilhas","Situação","Observação","Ações"];
 const values=({e,p,start,kind,count,sheet})=>[e.name+" · "+e.registration,e.shift+" / "+e.coordinator,fmt(start),fmt(p.work_date),kind,count,sheet,
  status(p)+(p.senior_checked==null?" · sem leitura":p.senior_checked?" · verificado":" · sem ✓")+(p.checked_at?" · "+new Date(p.checked_at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):""),p.note||""];
 function badge(p){
  const color=p.senior_checked===true?"#087845":p.reviewed?"#145fb0":"#895100";
  return '<span style="color:'+color+'"><b style="border:1px solid;border-radius:50%;display:inline-block;text-align:center;width:24px;line-height:24px">'+(status(p)==="Pendente"?"○":"✓")+'</b> '+esc(values({e:{},p,start:p.work_date})[7])+'</span>';
 }
 function render(){
  const rows=build(data,match),idx=type.selectedIndex;
  list=rows.filter(r=>(state.value==="Todos"||state.value===status(r.p))&&(!shift.value||shift.value===r.e.shift)&&(!lead.value||lead.value===r.e.coordinator)&&
   norm(r.e.name+" "+r.e.registration).includes(norm(q.value))&&[true,r.count>=2,r.count>=3,r.collection][idx]);
  host.querySelector("strong").textContent=list.length+" dias · "+new Set(list.map(r=>r.e.id)).size+" pessoas na seleção | "+rows.filter(r=>status(r.p)==="Senior").length+" verificados na Senior · "+rows.filter(r=>status(r.p)==="Painel").length+" revisados no painel";
  box.innerHTML=list.length?table()+'<small>¹ Possíveis faltas por pessoa. Verifique a cobertura dos cartões abaixo.</small>':"Nenhum registro neste filtro. Confira a cobertura antes de concluir.";
 }
 q.oninput=render;for(const el of [state,shift,lead,type])el.onchange=render;
 async function save(items){
  if(busy||closed)return;
  busy=true;
  try{
   const result=await api(url,{method:"POST",body:JSON.stringify({items})});
   for(const row of result.saved){
    const p=data.days.find(p=>p.employee_id===row.employee_id&&p.work_date===row.work_date);
    if(p)Object.assign(p,row);
   }
   if(!closed){render();msg.textContent=result.saved.length+" registros salvos no DP360. Matrícula "+(items[0].registration||data.employees.find(e=>e.id===items[0].employee)?.registration||"")+".";}
  }catch(e){stop();msg.textContent="Falha ao salvar. "+e.message;}
  finally{busy=false;}
 }
 box.onclick=async ev=>{
  const b=ev.target.closest("button");if(!b||busy)return;
  const {p,e}=list[b.dataset.edit??b.dataset.log];
  if(b.dataset.log!=null){
   try{
    const r=await api(url+"&"+new URLSearchParams({employee:p.employee_id,date:p.work_date}));
    if(!closed)root.alert(e.name+" · "+fmt(p.work_date)+"\n"+(r.history.map(h=>new Date(h.created_at).toLocaleString("pt-BR")+" · "+(h.source==="local"?h.reviewed?"Revisado":"Reaberto":h.senior_checked==null?"Revisão preservada":h.senior_checked?"Senior ✓":"Senior sem ✓")+" "+h.note).join("\n")||"Sem histórico."));
   }catch(err){msg.textContent=err.message;}
   return;
  }
  const note=root.prompt(e.name+" · Senior "+fmt(p.work_date)+"\n"+(p.reviewed?"Reabrir revisão local":"Concluir revisão local")+" · observação opcional (400 caracteres)",p.note||"");
  if(note===null)return;
  if(note.length>400){msg.textContent="Use até 400 caracteres.";return;}
  await save([{...key(p),source:"local",reviewed:!p.reviewed,note}]);
 };
 function stop(){clearInterval(timer);timer=null;request=null;sync.textContent="Leitura avulsa do espelho";}
 function poll(){
  if(busy||closed)return;
  request=root.crypto.randomUUID();
  root.postMessage({type:"DP_READ_CHECKS_REQUEST",requestId:request},root.location.origin);
 }
 function receive(event){
  if(closed||!timer||!request||event.source!==root||event.origin!==root.location.origin||event.data?.type!=="DP_READ_CHECKS_RESULT"||event.data.requestId!==request)return;
  request=null;
  const card=event.data.result?.data;
  if(!card){msg.textContent="Abra um único espelho na Senior. Aguardando leitura válida.";return;}
  const items=changes(data,card);
  if(items.length)save(items);
  else {
   const hits=data.employees.filter(e=>String(e.registration)===card.registration&&norm(e.name)===norm(card.name));
   const matched=hits.length===1&&data.days.some(p=>p.employee_id===hits[0].id&&card.days.some(d=>d.date===p.work_date&&p.senior_checked===d.green));
   msg.textContent=matched?"Matrícula "+card.registration+" · sem novas alterações.":"Sem correspondência inequívoca. Confira nome, matrícula e competência.";
  }
 }
 root.addEventListener("message",receive);
 sync.onclick=()=>{
  if(timer){stop();msg.textContent="Leitura encerrada.";return;}
  msg.textContent="Aguardando Conector 1.1.7 no Beta. Percorra os espelhos na única aba da Senior.";
  sync.textContent="Parar leitura";timer=setInterval(poll,3000);poll();
 };
 excel.onclick=()=>{
  const matrix=[head.slice(0,-1),...list.map(values)];
  const xml='<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Conferência"><Table><Column ss:Width="180" ss:Span="8"/>'+matrix.map(row=>'<Row>'+row.map(v=>'<Cell><Data ss:Type="String">'+esc(v).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,"")+'</Data></Cell>').join("")+'</Row>').join("")+'</Table></Worksheet></Workbook>';
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([xml],{type:"application/xml"}));a.download="Conferencia_DP_"+unit.month+".xml";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 };
 render();
 return {destroy(){closed=true;stop();root.removeEventListener("message",receive);host.innerHTML="";},
 print(){return '<h2>Central de Conferência · '+esc(unit.month)+'</h2><p>'+esc(host.querySelector("strong").textContent)+'</p>'+box.innerHTML.replace(/<button[^>]*>.*?<\/button>/g,"");}};
}
const central={mount,build,status,changes};
if(typeof module!=="undefined")module.exports=central;else root.DPCentral=central;
})(typeof window==="undefined"?globalThis:window);
