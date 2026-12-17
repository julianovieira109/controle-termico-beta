/* Conferência diária DP — módulo Beta, somente leitura e revisão humana. */
(function(root){
"use strict";
const types=["Falta","Intervalo","Atraso","Saída antecipada","BH","Incidente","Revisão"];
const statuses=["Justificada","Não justificada","Pendente","Não consultado"];
const sheets=["Sim","Não","Não consultada","Divergente"];
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const day=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const text=v=>typeof v==="string"&&v.length<=500;
function validate(input){
 if(!input||input.version!==1||!day(input.date)||!/^\d{4}-\d{2}$/.test(input.competence)||!Array.isArray(input.employees)||!Array.isArray(input.occurrences)||input.employees.length>5000||input.occurrences.length>30000)throw Error("Arquivo de conferência inválido.");
 const ids=new Set(), seen=new Set();
 for(const e of input.employees){
 if(!e||![e.id,e.name,e.coordinator,e.shift].every(v=>text(v)&&v.trim())||ids.has(e.id)||typeof e.novice!=="boolean"||typeof e.checked!=="boolean"||typeof e.active!=="boolean"||(e.admission&&!day(e.admission))||(e.contractEnd&&!day(e.contractEnd)))throw Error("Cadastro inválido ou duplicado.");
 ids.add(e.id);
 }
 for(const o of input.occurrences){
 if(!o||!ids.has(o.id)||!day(o.date)||o.date>input.date||!types.includes(o.type)||!statuses.includes(o.senior)||!sheets.includes(o.sheet)||typeof o.treated!=="boolean"||!Number.isInteger(o.minutes)||o.minutes<0||o.minutes>1440||!text(o.detail||"")||!Number.isInteger(o.expected??0)||!Number.isInteger(o.actual??0)||(o.expected??0)<0||(o.actual??0)<0||(o.expected??0)>1440||(o.actual??0)>1440)throw Error("Ocorrência inválida.");
 const k=JSON.stringify([o.id,o.date,o.type]);if(seen.has(k))throw Error("Ocorrência duplicada: matrícula, data e tipo.");seen.add(k);
 }
 if(!Array.isArray(input.sources)||input.sources.length!==2||input.sources.some(v=>typeof v!=="boolean"))throw Error("Informe a consulta das duas fontes de justificativas.");
 return input;
}
function scope(data,novice,team=""){
 const employees=data.employees.filter(e=>e.active&&(!novice||e.novice)&&(!team||e.coordinator===team)), ids=new Set(employees.map(e=>e.id));
 return {employees,occurrences:data.occurrences.filter(o=>ids.has(o.id)),checked:employees.filter(e=>e.checked).length,total:employees.length};
}
function canCollect(o,e,data){return !!e?.checked&&data.sources.every(Boolean)&&o.type==="Falta"&&!o.treated&&o.senior==="Não justificada"&&o.sheet==="Não";}
const demo={version:1,demo:true,date:"2026-12-09",competence:"2026-12",sources:[true,true],employees:[
 {id:"DEMO01",name:"Pessoa Exemplo A",coordinator:"Coordenação A",shift:"1º turno",novice:true,active:true,checked:true,admission:"2026-11-01",contractEnd:"2026-12-16"},
 {id:"DEMO02",name:"Pessoa Exemplo B",coordinator:"Coordenação B",shift:"3º turno",novice:false,active:true,checked:true},
 {id:"DEMO03",name:"Pessoa Exemplo C",coordinator:"Coordenação B",shift:"3º turno",novice:false,active:true,checked:false}],occurrences:[
 {id:"DEMO01",date:"2026-12-08",type:"Falta",minutes:480,senior:"Não justificada",sheet:"Não",treated:false,detail:"Exemplo fictício"},
 {id:"DEMO02",date:"2026-12-07",type:"Intervalo",minutes:15,senior:"Pendente",sheet:"Não consultada",treated:false,expected:60,actual:45,detail:"Exemplo fictício"},
 {id:"DEMO02",date:"2026-12-08",type:"Falta",minutes:480,senior:"Justificada",sheet:"Sim",treated:true,detail:"Exemplo tratado"}]};

function normalizeName(v){return String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toUpperCase();}
function csvRows(input){
 const s=String(input).replace(/^\uFEFF/,""),out=[];let row=[],v="",quoted=false;
 const sep=(s.split(/\r?\n/,1)[0].match(/;/g)||[]).length>(s.split(/\r?\n/,1)[0].match(/,/g)||[]).length?";":",";
 for(let i=0;i<s.length;i++){const ch=s[i];if(ch==='"'){if(quoted&&s[i+1]==='"'){v+='"';i++;}else quoted=!quoted;}else if(!quoted&&ch===sep){row.push(v);v="";}else if(!quoted&&(ch==="\n"||ch==="\r")){if(ch==="\r"&&s[i+1]==="\n")i++;row.push(v);if(row.some(x=>x.trim()))out.push(row);row=[];v="";}else v+=ch;}
 if(quoted)throw Error("CSV com aspas incompletas.");row.push(v);if(row.some(x=>x.trim()))out.push(row);return out;
}
function dateCSV(v){const x=String(v||"").trim(),m=x.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);const y=m?m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0"):x;return day(y)?y:null;}
function matchSheet(name,date,employees,sources){
 const n=normalizeName(name);if(!n||employees.filter(e=>normalizeName(e.name)===n).length!==1)return "Identidade ambígua — revisar";
 const candidates=sources.flatMap((s,i)=>(s||[]).filter(r=>normalizeName(r.name)===n).map(r=>({...r,source:i+1})));
 if(candidates.some(r=>r.date===date))return "Lançamento na data — validar motivo";
 if(candidates.some(r=>Math.abs(Date.parse(r.date)-Date.parse(date))===86400000))return "Data vizinha — revisar jornada";
 return sources.every(x=>x!==null)?"Não localizado nas fontes consultadas — revisar":"Fontes pendentes — revisar";
}
function renderLive(payload,novice,cutoff,sources){
 const em=payload.employees.filter(e=>!novice||(e.admission&&e.admission>=cutoff&&e.admission<=payload.today));
 const ids=new Set(em.map(e=>e.id));const days=payload.days.filter(p=>ids.has(p.employee_id));
 const groups=[...new Set(em.map(e=>e.coordinator))].sort();const withRecords=new Set(days.map(p=>p.employee_id)).size;
 const head='<h3>'+ (novice?'Novatos — seleção provisória por admissão':'Conferência geral — ativos cadastrados')+'</h3><p>Competência '+esc(payload.month)+' · '+esc(payload.start)+' a '+esc(payload.end)+' · PARCIAL / NÃO VALIDADA · '+withRecords+'/'+em.length+' com registros importados (não equivale a cartão conferido) · '+sources.filter(x=>x!==null).length+'/2 fontes de justificativas disponíveis.</p>';
 return head+groups.map(g=>'<section style="margin:16px 0;break-inside:avoid"><h3>'+esc(g)+'</h3><div class="table-wrap"><table class="occurrences-table"><thead><tr><th>Colaborador / turno</th><th>Data</th><th>Ocorrência importada</th><th>Marcações / escala</th><th>Falta / BH (min)</th><th>Planilhas</th><th>Tratamento DP</th></tr></thead><tbody>'+em.filter(e=>e.coordinator===g).map(e=>{
 const all=days.filter(p=>p.employee_id===e.id);const relevant=all.filter(p=>["FALTA","ABSENT","REVIEW","NO_MARKINGS"].includes(String(p.point_state||"").toUpperCase())||Number(p.absence_minutes)>0||Number(p.bh_positive_minutes)>0||Number(p.bh_negative_minutes)>0||/atraso|antecipada/i.test(String(p.occurrence||""))||String(p.point_state||"").toUpperCase()==="WORKED");
 const name=esc(e.name)+'<br><small>'+esc(e.registration||"Matrícula ausente")+' · '+esc(e.shift)+' · Admissão '+esc(e.admission||"não cadastrada")+'</small>';
 return relevant.length?relevant.map(p=>'<tr><td>'+name+'</td><td>'+esc(p.work_date)+'</td><td>'+esc(p.point_state||"Não identificado")+' · '+esc(String(p.occurrence||"").slice(0,500))+'</td><td>'+esc(Array.isArray(p.markings)?p.markings.map(v=>typeof v==="string"?v:JSON.stringify(v)).join(" / "):"Não informado")+' · Escala '+esc(p.schedule_code||"não informada")+'</td><td>Falta '+esc(p.absence_minutes??"não informado")+' · '+(p.bh_validated===true?'BH+ '+esc(p.bh_positive_minutes??"—")+' / BH− '+esc(p.bh_negative_minutes??"—"):'BH não validado')+'</td><td>'+esc(matchSheet(e.name,p.work_date,payload.employees,sources))+'</td><td>'+esc(p.senior_checked===true?"✓ Verificado na Senior":p.reviewed?"Revisado no painel":p.senior_checked===false?"Sem ✓":"Sem leitura")+'</td></tr>').join(""):'<tr><td>'+name+'</td><td colspan="6">'+(all.length?'Sem ocorrência selecionada nos registros importados; validar cartão':'Sem registros importados — NÃO CONFERIDO')+'</td></tr>';
 }).join("")+'</tbody></table></div></section>').join("")+(em.length?'':'<p>Nenhum colaborador no recorte.</p>');
}
if(typeof module!=="undefined"&&module.exports){module.exports={validate,scope,canCollect,demo,csvRows,dateCSV,matchSheet,renderLive};return;}
if(!root.document)return;
const d=root.document;
function init(){
 const anchor=d.getElementById("occ-analysis-tabs");if(!anchor||d.getElementById("daily-dp-beta"))return;
 const box=d.createElement("section");box.id="daily-dp-beta";box.className="panel";box.style.margin="16px 0";
 box.innerHTML='<details><summary><strong>Conferência diária DP · Beta</strong> <small>Controle de novatos e geral</small></summary><div style="padding:16px 0"><p class="hint">Protótipo de revisão. Dados fictícios por padrão; não conectado à automação nem ao Senior. Nenhuma alteração ou envio. Nesta fase, utilize exclusivamente dados fictícios. A integração com dados reais depende de homologação de permissões e fontes; dados permanecem em memória até fechar ou recarregar.</p><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:end"><label>Visão<select id="daily-dp-view"><option value="general">Conferência geral</option><option value="novice">Controle de novatos</option></select></label><label>Coordenador<select id="daily-dp-team"></select></label><label>Importar conferência JSON<input id="daily-dp-import" type="file" accept=".json,application/json"></label><button class="secondary" type="button" id="daily-dp-template">Modelo JSON</button><button class="secondary" type="button" id="daily-dp-clear">Limpar / demonstração</button><button class="primary" type="button" id="daily-dp-print">Imprimir / salvar PDF</button><button class="secondary" type="button" id="daily-dp-draft">Preparar cobrança</button></div><p role="status" id="daily-dp-status"></p><div id="daily-dp-results"></div><label id="daily-dp-email-label" hidden>Rascunho (não enviado)<textarea id="daily-dp-email" rows="8" readonly style="font-family:Verdana,sans-serif;width:100%"></textarea></label></div></details>';
 anchor.closest("section").after(box);
 const live=d.createElement("section");live.className="panel";live.style.margin="16px 0";live.innerHTML='<details><summary><strong>Central de Conferência de Ponto · Beta</strong></summary><div style="padding:16px"><p>A Central usa os cartões coletados da Senior para esta filial. O monitor atualiza os dados a cada duas horas quando ativo e conectado. Os formulários são complementares. Nenhuma alteração é enviada à Senior.</p><p data-live="monitor" role="status"></p><div style="display:flex;flex-wrap:wrap;gap:12px"><button class="primary" type="button" data-live="load">Atualizar consulta</button><label>Visão<select data-live="view"><option value="general">Geral</option><option value="novice">Novatos (provisório)</option></select></label><label>Admitidos desde<input type="date" data-live="cutoff"></label><button type="button" class="secondary" data-live="clear">Limpar</button><button type="button" class="secondary" data-live="print" disabled>Imprimir seleção / PDF</button><button type="button" class="secondary" data-live="save-history" disabled>Registro extra de cobertura</button><button type="button" class="secondary" data-live="history" disabled>Ver histórico</button></div><details><summary>Opcional · conferir formulários externos ou importar CSV</summary><p class="hint">Exportações CSV das duas planilhas: selecione a coluna de nome e a coluna de data. O cruzamento usa nome exato normalizado e sinaliza datas vizinhas; não presume matrícula ou justificativa aprovada.</p><div style="display:flex;flex-wrap:wrap;gap:16px">'+[1,2].map(i=>'<fieldset><legend>Fonte '+i+'</legend><input type="file" accept=".csv,text/csv" data-live="file'+i+'"><label>Coluna de nome<select data-live="name'+i+'"></select></label><label>Coluna de data<select data-live="date'+i+'"></select></label><button type="button" class="secondary" data-live="apply'+i+'">Aplicar arquivo</button></fieldset>').join("")+'</div><p data-live="sheet-status"></p></details><p role="status" data-live="status">Selecione empresa e filial acima.</p><div data-live="history-results"></div><div data-live="central"></div><details><summary>Cartões importados e cobertura</summary><div data-live="results"></div></details></div></details>';box.after(live);
 const L=k=>live.querySelector('[data-live="'+k+'"]');let payload=null,seq=0,raw=[null,null],sources=[null,null],unit=null,sourceKinds=["pendente","pendente"];
 let central=null;
 function clearLive(){central?.destroy();central=null;seq++;payload=null;unit=null;raw=[null,null];sources=[null,null];sourceKinds=["pendente","pendente"];L("history-results").innerHTML="";L("sheet-status").textContent="";L("monitor").textContent="";L("save-history").disabled=true;L("history").disabled=true;L("results").innerHTML="";L("status").textContent="Selecione empresa e filial acima.";L("print").disabled=true;for(let i=1;i<=2;i++){L("file"+i).value="";L("name"+i).innerHTML="";L("date"+i).innerHTML="";}}
 function showLive(){central?.destroy();central=null;if(!payload)return;const novice=L("view").value==="novice",cutoff=L("cutoff").value;if(novice&&!day(cutoff)){L("results").innerHTML="";L("print").disabled=true;L("status").textContent="Informe a data inicial de admissão e valide a lista oficial.";return;}L("results").innerHTML=renderLive(payload,novice,cutoff,sources);
 const employees=payload.employees.filter(e=>!novice||(e.admission&&e.admission>=cutoff&&e.admission<=payload.today));
 const ids=new Set(employees.map(e=>e.id));
 central=root.DPCentral.mount(L("central"),{...payload,catalog:payload.employees,employees,days:payload.days.filter(p=>ids.has(p.employee_id))},unit,
 (name,date)=>matchSheet(name,date,payload.employees,sources),api);
 L("print").disabled=false;const m=payload.monitor;
 const last=payload.days.map(p=>p.imported_at).filter(Boolean).sort().at(-1);
 const time=t=>t?new Date(t).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}):"sem registro";
 const scan={complete:"percurso concluído",partial:"leitura parcial",unavailable:"sem leitura automática"}[m?.scan]||"sem leitura automática";
 const delayed=m?.active&&(!m.last_success_at||Date.now()-Date.parse(m.last_success_at)>135*60000);
 L("monitor").style.color=delayed?"#b45309":"";
 L("monitor").textContent=(m?.active?(delayed?"Atenção • coleta atrasada ou ainda não realizada":"Monitor ativo")+(m.last_status==="ERROR"?" · falha na última coleta":""):"Monitor não ativado para este usuário e filial")+" · Último sucesso do monitor: "+time(m?.last_success_at)+" · ✓ da última coleta: "+scan;
 L("monitor").textContent+=" · Cadastro semanal: "+(!payload.weeklyReady?"aguardando conexão com o Drive":payload.weekly?time(payload.weekly.created_at)+" · "+payload.weekly.total_not_found+" divergências"+(Date.now()-Date.parse(payload.weekly.created_at)>604800000?" · atualização atrasada":""):"aguardando primeira importação");
 L("status").textContent="Cartões da competência: "+new Set(payload.days.map(p=>p.employee_id)).size+"/"+payload.employees.length+" colaboradores com dados. Última importação: "+time(last)+(payload.sheetState==="READ_OK"?"":" · Cruzamento externo incompleto. Nenhum abono presumido.");
 L("sheet-status").textContent="Google Sheets: "+({READ_OK:"duas fontes lidas",PARTIAL:"leitura parcial",NOT_CONFIGURED:"credencial ainda não configurada",CONFIG_INVALID:"configuração inválida",UNIT_NOT_CONFIGURED:"filial não configurada",AUTH_FAILED:"autenticação indisponível"}[payload.sheetState]||"não consultado")+" · Fonte 1: "+sourceKinds[0]+" · Fonte 2: "+sourceKinds[1];}
 L("load").onclick=async()=>{clearLive();const company=d.getElementById("occurrences-company").value,branch=d.getElementById("occurrences-branch").value,month=d.getElementById("occurrences-month").value;if(!company||!branch||!month){L("status").textContent="Selecione uma empresa, filial e competência específicas.";return;}const ticket=seq;L("status").textContent="Consultando registros importados...";try{const result=await api("/api/dashboard/occurrences/daily-review?"+new URLSearchParams({companyId:company,branchId:branch,month}));if(ticket!==seq)return;if(!Array.isArray(result.employees)||!Array.isArray(result.days))throw Error("Resposta incompleta.");payload=result;unit={companyId:company,branchId:branch,month};sources=Array.isArray(result.sheetSources)&&result.sheetSources.length===2?result.sheetSources.map(s=>Array.isArray(s)?s:null):[null,null];sourceKinds=sources.map(s=>s===null?"pendente":"Google Sheets");L("save-history").disabled=false;L("history").disabled=false;showLive();}catch(e){if(ticket===seq)L("status").textContent="Consulta indisponível: "+e.message;}};
 async function displayHistory(){if(!unit)return;const ticket=seq;try{const r=await api("/api/dashboard/occurrences/daily-review/history?"+new URLSearchParams(unit));if(ticket!==seq)return;const rows=Array.isArray(r.history)?r.history:[];L("history-results").innerHTML='<h3>Histórico de cobertura (não confirma cartões conferidos)</h3><table class="occurrences-table"><thead><tr><th>Registro</th><th>Competência</th><th>Ativos</th><th>Com ponto importado</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(new Date(r.created_at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"}))+'</td><td>'+esc(r.competence)+'</td><td>'+esc(r.active_count)+'</td><td>'+esc(r.imported_count)+'</td></tr>').join("")+'</tbody></table>'+(rows.length?'':'<p>Nenhum registro de cobertura.</p>');}catch(e){if(ticket===seq)L("status").textContent="Histórico indisponível: "+e.message;}}
 L("history").onclick=displayHistory;
 L("save-history").onclick=async()=>{if(!unit)return;const ticket=seq;L("save-history").disabled=true;try{await api("/api/dashboard/occurrences/daily-review/history?"+new URLSearchParams(unit),{method:"POST",body:"{}"});if(ticket!==seq)return;await displayHistory();L("status").textContent="Cobertura registrada; não confirma revisão individual.";}catch(e){if(ticket===seq)L("status").textContent="Não foi possível registrar: "+e.message;}finally{if(ticket===seq)L("save-history").disabled=false;}};
 L("clear").onclick=clearLive;L("view").onchange=showLive;L("cutoff").onchange=showLive;
 for(let i=1;i<=2;i++){L("file"+i).onchange=async()=>{sources[i-1]=null;sourceKinds[i-1]="pendente";raw[i-1]=null;showLive();const file=L("file"+i).files[0],ticket=seq;if(!file)return;try{if(!payload)throw Error("Consulte a filial primeiro.");if(file.size>5e6)throw Error("Arquivo maior que 5 MB.");const arr=csvRows(await file.text());if(ticket!==seq)return;if(arr.length<1)throw Error("Arquivo vazio.");raw[i-1]=arr;const options='<option value="">Selecione</option>'+arr[0].map((h,j)=>'<option value="'+j+'">'+esc(h||"Coluna "+(j+1))+'</option>').join("");L("name"+i).innerHTML=options;L("date"+i).innerHTML=options;L("status").textContent="Selecione as colunas e aplique a fonte "+i+".";}catch(e){L("status").textContent=e.message;}};
 L("apply"+i).onclick=()=>{const a=raw[i-1],n=L("name"+i).value,t=L("date"+i).value;if(!a||n===""||t===""||n===t){L("status").textContent="Escolha colunas distintas de nome e data.";return;}const data=a.slice(1).map(r=>({name:r[Number(n)],date:dateCSV(r[Number(t)])}));if(data.some(r=>!r.name||!r.date)){L("status").textContent="Há linhas sem nome/data válida. Corrija ou exporte novamente; fonte não aplicada.";sources[i-1]=null;showLive();return;}sources[i-1]=data;sourceKinds[i-1]="CSV local";showLive();};}
 L("print").onclick=()=>{if(!payload)return;const w=root.open("","_blank");if(!w)return;w.document.write('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Revisão DP parcial</title><style>@page{size:A4 landscape;margin:10mm}body{font:11px Verdana,sans-serif;color:#163551}table{border-collapse:collapse;width:100%}th,td{border:1px solid #aaa;padding:5px;overflow-wrap:anywhere}th{background:#173b5b;color:white}thead{display:table-header-group}tr{break-inside:avoid}</style><body>'+(central?.print()||L("results").innerHTML)+'<p>Relatório parcial de revisão, não autoriza desconto ou cobrança.</p></body></html>');w.document.close();w.print();};
 const panel=live.querySelector("details");
 let pending;
 function schedule(){
  clearTimeout(pending);
  if(panel.open)pending=setTimeout(()=>{if(panel.open&&live.getClientRects().length)L("load").click();},400);
 }
 root.addEventListener("dp360:import",()=>{if(panel.open)schedule();});
 panel.addEventListener("toggle",()=>{if(panel.open)schedule();else clearLive();});
 for(const id of ["occurrences-company","occurrences-branch","occurrences-month"])d.getElementById(id)?.addEventListener("change",()=>{clearLive();schedule();});
 d.querySelectorAll("[data-view],#logout-btn,#logout").forEach(el=>el.addEventListener("click",()=>{panel.open=false;clearTimeout(pending);}));
 d.querySelectorAll("[data-view],#logout-btn,#logout").forEach(el=>el.addEventListener("click",clearLive));

 const $=id=>box.querySelector("#daily-dp-"+id);let data=demo;
 function teamOptions(){ $("team").innerHTML='<option value="">Todas as equipes</option>'+[...new Set(data.employees.filter(e=>e.active).map(e=>e.coordinator))].sort().map(t=>'<option>'+esc(t)+'</option>').join("");}
 const formatDate=v=>v?v.split("-").reverse().join("/"):"—";
 function render(){
 $("email-label").hidden=true;$("email").value="";
 const a=scope(data,$("view").value==="novice",$("team").value);
 const partial=a.checked!==a.total||!data.sources.every(Boolean);
 $("status").textContent=(data.demo?"DEMONSTRAÇÃO · ":"IMPORTADO · ")+(partial?"PARCIAL · ":"Cobertura declarada pelo arquivo · ")+a.checked+"/"+a.total+" cartões conferidos · fontes: "+data.sources.filter(Boolean).length+"/2";
 const groups=[...new Set(a.employees.map(e=>e.coordinator))].sort();
 $("results").innerHTML='<h3>'+esc($("view").selectedOptions[0].textContent)+' · '+esc(formatDate(data.date))+'</h3><p>Competência '+esc(data.competence)+' · '+esc($("status").textContent)+'</p>'+groups.map(team=>{
 const em=a.employees.filter(e=>e.coordinator===team);
 return '<section style="break-inside:avoid;margin:16px 0"><h3>'+esc(team)+'</h3><div class="table-wrap"><table class="occurrences-table"><thead><tr><th>Colaborador / turno</th><th>Data / tipo</th><th>Minutos</th><th>Senior</th><th>Planilha</th><th>Tratamento</th><th>Detalhe</th></tr></thead><tbody>'+em.map(e=>{
 const os=a.occurrences.filter(o=>o.id===e.id);
 const title=esc(e.name)+'<br><small>'+esc(e.id)+' · '+esc(e.shift)+(e.novice?' · Novato':'')+(e.admission?' · Admissão '+esc(formatDate(e.admission)):'')+(e.contractEnd?' · Contrato '+esc(formatDate(e.contractEnd)):'')+'</small>';
 return os.length?os.map(o=>'<tr><td>'+title+'</td><td>'+esc(formatDate(o.date))+' · '+esc(o.type)+'</td><td>'+o.minutes+(o.type==="Intervalo"&&o.expected!=null&&o.actual!=null?' · previsto '+o.expected+' / realizado '+o.actual:'')+'</td><td>'+esc(o.senior)+'</td><td>'+esc(o.sheet)+'</td><td>'+(!e.checked?'Pendente de validação':o.treated?'✔ Tratado':'Sem marcação')+'</td><td>'+esc(o.detail||"—")+'</td></tr>').join(""):'<tr><td>'+title+'</td><td colspan="6">'+(e.checked?'Sem ocorrência no arquivo':'Cartão não conferido')+'</td></tr>';
 }).join("")+'</tbody></table></div></section>';
 }).join("")||'<p>Nenhum colaborador no filtro.</p>';
 }
 function reset(){data=demo;$("import").value="";teamOptions();render();}
 $("view").onchange=render;$("team").onchange=render;$("clear").onclick=reset;
 $("template").onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(demo,null,2)],{type:"application/json"}));const a=d.createElement("a");a.href=url;a.download="modelo_conferencia_dp.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 $("import").onchange=async()=>{const f=$("import").files[0];if(!f)return;try{if(f.size>5e6)throw Error("Arquivo excede 5 MB.");const candidate=validate(JSON.parse(await f.text()));if(candidate.demo!==true)throw Error('Beta aceita exclusivamente arquivos de demonstração.');data={...candidate,demo:true};teamOptions();render();}catch(e){reset();$("status").textContent="Importação rejeitada: "+e.message;}};
 $("print").onclick=()=>{const w=root.open("","_blank");if(!w){$("status").textContent="Permita a janela de impressão.";return;}w.document.write('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Conferência diária DP</title><style>@page{size:A4 landscape;margin:12mm}body{font:12px Verdana,sans-serif;color:#142b45}table{width:100%;border-collapse:collapse}th,td{border:1px solid #bac6d1;padding:6px;text-align:left}th{background:#193a5c;color:white}thead{display:table-header-group}tr{break-inside:avoid}h3{break-after:avoid}</style><body>'+ $("results").innerHTML+'<p>Revisão humana obrigatória. Não utilizar como autorização de desconto.</p></body></html>');w.document.close();w.focus();w.print();};
 $("draft").onclick=()=>{const team=$("team").value;if(!team){$("status").textContent="Selecione um coordenador para preparar a cobrança.";return;}const a=scope(data,$("view").value==="novice",team);const rows=a.occurrences.filter(o=>canCollect(o,a.employees.find(e=>e.id===o.id),data));$("email-label").hidden=false;$("email").value=rows.length?(data.demo?"DEMONSTRAÇÃO — NÃO ENVIAR\n\n":"")+"Assunto: Pendências de justificativas de ponto\n\nPrezada coordenação,\nSolicitamos verificar as ocorrências abaixo e registrar as justificativas pendentes:\n\n"+rows.map(o=>{const e=a.employees.find(x=>x.id===o.id);return e.name+" ("+e.id+") — "+formatDate(o.date)+" — "+o.minutes+" min";}).join("\n")+"\n\nSolicitamos retorno para validação do Departamento Pessoal.": "Nenhuma falta elegível à cobrança neste recorte. Valide a cobertura e as fontes antes de concluir.";};
 d.querySelectorAll("[data-view],#logout-btn,#logout").forEach(el=>el.addEventListener("click",reset));teamOptions();render();
 }
 if(d.readyState==="loading")d.addEventListener("DOMContentLoaded",init);else init();
})(typeof window!=="undefined"?window:globalThis);
