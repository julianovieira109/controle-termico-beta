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
if(typeof module!=="undefined"&&module.exports){module.exports={validate,scope,canCollect,demo};return;}
if(!root.document)return;
const d=root.document;
function init(){
 const anchor=d.getElementById("occ-analysis-tabs");if(!anchor||d.getElementById("daily-dp-beta"))return;
 const box=d.createElement("section");box.id="daily-dp-beta";box.className="panel";box.style.margin="16px 0";
 box.innerHTML='<details><summary><strong>Conferência diária DP · Beta</strong> <small>Controle de novatos e geral</small></summary><div style="padding:16px 0"><p class="hint">Protótipo de revisão. Dados fictícios por padrão; não conectado à automação nem ao Senior. Nenhuma alteração ou envio. Nesta fase, utilize exclusivamente dados fictícios. A integração com dados reais depende de homologação de permissões e fontes; dados permanecem em memória até fechar ou recarregar.</p><div style="display:flex;gap:12px;flex-wrap:wrap;align-items:end"><label>Visão<select id="daily-dp-view"><option value="general">Conferência geral</option><option value="novice">Controle de novatos</option></select></label><label>Coordenador<select id="daily-dp-team"></select></label><label>Importar conferência JSON<input id="daily-dp-import" type="file" accept=".json,application/json"></label><button class="secondary" type="button" id="daily-dp-template">Modelo JSON</button><button class="secondary" type="button" id="daily-dp-clear">Limpar / demonstração</button><button class="primary" type="button" id="daily-dp-print">Imprimir / salvar PDF</button><button class="secondary" type="button" id="daily-dp-draft">Preparar cobrança</button></div><p role="status" id="daily-dp-status"></p><div id="daily-dp-results"></div><label id="daily-dp-email-label" hidden>Rascunho (não enviado)<textarea id="daily-dp-email" rows="8" readonly style="font-family:Verdana,sans-serif;width:100%"></textarea></label></div></details>';
 anchor.closest("section").after(box);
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
