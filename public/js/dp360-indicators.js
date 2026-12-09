"use strict";
(function(root){
 const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toUpperCase();
 const code=v=>String(v??"").trim().replace(/^0+(?=\d)/,"");
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const dateOk=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 function marks(value){if(!Array.isArray(value)||value.length!==4)return null;const nums=value.map(v=>{const m=String(v).trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);return m?Number(m[1])*60+Number(m[2]):null;});if(nums.some(v=>v===null))return null;let roll=0;for(let i=1;i<nums.length;i++){let n=nums[i]+roll;if(n<nums[i-1]){roll+=1440;n+=1440;}nums[i]=n;}if(nums[3]-nums[0]>1440||nums.some((v,i)=>i&&v<=nums[i-1]))return null;return nums;}
 function interval(p,e){
   if(norm(p.point_state)!=="WORKED")return null;
   const a=marks(p.markings);if(!a||!code(p.schedule_code)||code(p.schedule_code)!==code(e.shiftCode))return null;
   const raw=String(e.shiftDescription||"").trim();
   if(!/^\d{2}:\d{2}\s*-\s*\d{2}:\d{2}\s*-\s*\d{2}:\d{2}\s*-\s*\d{2}:\d{2}$/.test(raw))return null;
   const b=marks(raw.split(/\s*-\s*/));if(!b)return null;return (b[2]-b[1])-(a[2]-a[1]);
 }
 const empty=()=>({active:0,records:0,novices:0,novicesRecords:0,unknownAdmission:0,absences:0,unlocated:0,sheetPending:0,intervals:0,intervalCompared:0,intervalUnknown:0,missingMarks:0,bhNegative:0,bhPositive:0,bhVerified:0,bhUnverified:0,duplicateDays:0});
 function aggregate(payload,cutoff){
   const employees=Array.isArray(payload.employees)?payload.employees:[],days=Array.isArray(payload.days)?payload.days:[],sources=Array.isArray(payload.sheetSources)&&payload.sheetSources.length===2?payload.sheetSources:[null,null];
   const groups=new Map(),total=empty(),byId=new Map(employees.map(e=>[String(e.id),e])),identities=new Map(),byEmployee=new Map(),duplicates=new Set();
   for(const e of employees){const n=norm(e.name);identities.set(n,(identities.get(n)||0)+1);}
   for(const p of days){if(!byId.has(String(p.employee_id))||!dateOk(p.work_date)||p.work_date<payload.start||p.work_date>payload.end||p.work_date>=payload.today)continue;const k=String(p.employee_id)+"|"+p.work_date;if(byEmployee.has(k)){duplicates.add(k);continue;}byEmployee.set(k,p);}
   const indexed=new Map();for(const [k,p] of byEmployee){const id=String(p.employee_id);if(!indexed.has(id))indexed.set(id,[]);indexed.get(id).push([k,p]);}
   const matches=new Map();for(const source of sources)if(Array.isArray(source))for(const r of source){const n=norm(r.name);if(!matches.has(n))matches.set(n,[]);if(dateOk(r.date))matches.get(n).push(r.date);}
   function bump(t,k,n=1){t[k]+=n;total[k]+=n;}
   for(const e of employees){
     const key=(e.coordinator||"Sem coordenador")+" · "+(e.shift||"Sem turno");if(!groups.has(key))groups.set(key,empty());const g=groups.get(key);
     const rows=indexed.get(String(e.id))||[],novice=dateOk(e.admission)&&dateOk(cutoff)&&e.admission>=cutoff&&e.admission<=payload.today;
     bump(g,"active");if(rows.length)bump(g,"records");if(novice){bump(g,"novices");if(rows.length)bump(g,"novicesRecords");}if(!dateOk(e.admission)||e.admission>payload.today)bump(g,"unknownAdmission");
     for(const [k,p] of rows){
       if(duplicates.has(k)){bump(g,"duplicateDays");continue;}
       const state=norm(p.point_state),absence=["FALTA","ABSENT"].includes(state);
       if(absence){bump(g,"absences");const candidates=matches.get(norm(e.name))||[];const related=candidates.some(d=>Math.abs(Date.parse(d)-Date.parse(p.work_date))<=86400000);if(sources.every(Array.isArray)&&identities.get(norm(e.name))===1&&!related)bump(g,"unlocated");else bump(g,"sheetPending");}
       if(state==="WORKED"){if(!Array.isArray(p.markings)||p.markings.length<4)bump(g,"missingMarks");const n=interval(p,e);if(n===null)bump(g,"intervalUnknown");else {bump(g,"intervalCompared");if(n!==0)bump(g,"intervals");}}
       if(p.bh_validated===true){const neg=Number(p.bh_negative_minutes),pos=Number(p.bh_positive_minutes);if(p.bh_negative_minutes!=null&&p.bh_positive_minutes!=null&&Number.isFinite(neg)&&Number.isFinite(pos)&&neg>=0&&pos>=0){bump(g,"bhNegative",neg);bump(g,"bhPositive",pos);bump(g,"bhVerified");}else bump(g,"bhUnverified");}
       else bump(g,"bhUnverified");
     }
   }
   return {total,teams:[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0],"pt-BR")),sourceCount:sources.filter(Array.isArray).length};
 }
 if(typeof module!=="undefined"&&module.exports){module.exports={aggregate,interval,marks};return;}
 const d=root.document;if(!d)return;
 const section=d.getElementById("dp360-indicators");if(!section)return;
 const $=k=>section.querySelector('[data-ind="'+k+'"]');
 let seq=0,units=null;
 const fmt=n=>Math.floor(n/60)+"h "+String(n%60).padStart(2,"0")+"min";
 const dateNow=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 function reset(){seq++;$("results").innerHTML="";$("status").textContent="Selecione empresa, filial e competência para consultar."; }
 function opt(arr,label){return '<option value="">Selecione</option>'+arr.map(x=>'<option value="'+esc(x.id)+'">'+esc(x[label]||x.legal_name||x.name||"Sem nome")+'</option>').join("");}
 function fillBranches(){reset();const c=$("company").value;$("branch").innerHTML=opt((units?.branches||[]).filter(b=>String(b.company_id)===c&&b.active!==false),"name");}
 async function init(){if(currentUser?.role!=="ADMIN"||currentUser?.isMasterAdmin!==true){section.hidden=true;return;}section.hidden=false;if(units)return;
 try{const [companies,branches]=await Promise.all([api("/api/admin/companies"),api("/api/admin/branches")]);units={companies,branches};$("company").innerHTML=opt(companies.filter(x=>x.active!==false),"trade_name");if(companies.filter(x=>x.active!==false).length===1)$("company").selectedIndex=1;fillBranches();const today=dateNow(),cut=new Date(today+"T00:00:00Z");cut.setUTCDate(cut.getUTCDate()-90);$("cutoff").value=cut.toISOString().slice(0,10);$("month").value=today.slice(0,7);}catch(e){$("status").textContent="Não foi possível carregar filiais: "+e.message;}}
 function show(data,cutoff){const a=aggregate(data,cutoff),t=a.total;
 const cards=[["Cobertura dos cartões",t.records+"/"+t.active,"Com registros importados; não equivale a conferência completa"],["Novatos (provisório)",t.novicesRecords+"/"+t.novices,"Com registros; seleção por data de admissão"],["Faltas registradas",t.absences,"Dias com falta no cartão importado"],["Sem justificativa localizada",a.sourceCount===2?t.unlocated:"Indisponível",a.sourceCount===2?"Sem correspondência por nome/data ±1; validar no Senior":"As duas fontes precisam estar disponíveis"],["Intervalos divergentes",t.intervalCompared?t.intervals:"Não calculável","Somente 4 marcações e escala de código compatível · "+t.intervalCompared+" comparados"],["Jornadas a verificar",t.intervalUnknown,"Intervalo não calculável; "+t.missingMarks+" com menos de 4 marcações"],["BH negativo importado",t.bhVerified?fmt(t.bhNegative):"Não validado","Débitos diários validados; não é saldo sintético · "+t.bhVerified+" dias validados"],["Contratos próximos do vencimento","Não disponível","Vencimentos contratuais não cadastrados nesta fonte"]];
 $("results").innerHTML='<div class="dp360-metric-grid">'+cards.map(([name,value,hint])=>'<article class="dp360-metric"><span>'+esc(name)+'</span><strong>'+esc(value)+'</strong><small>'+esc(hint)+'</small></article>').join("")+'</div><p class="dp360-ind-note">Competência '+esc(data.month)+' · '+esc(data.start)+' a '+esc(data.end)+' · fontes consultadas '+a.sourceCount+'/2 · '+t.bhUnverified+' dias com BH não validado/disponível · '+t.duplicateDays+' dias duplicados excluídos dos indicadores · '+t.unknownAdmission+' admissões ausentes/inválidas. Status de tratamento DP não confirmado.</p><h4>Pendências por coordenador e turno</h4><div class="table-wrap"><table class="occurrences-table"><thead><tr><th>Equipe</th><th>Ativos / ponto importado</th><th>Novatos / ponto importado</th><th>Faltas</th><th>Sem lançamento localizado*</th><th>Intervalos divergentes</th><th>Intervalos a verificar</th><th>BH− importado</th></tr></thead><tbody>'+a.teams.map(([name,g])=>'<tr><td>'+esc(name)+'</td><td>'+g.active+' / '+g.records+'</td><td>'+g.novices+' / '+g.novicesRecords+'</td><td>'+g.absences+'</td><td>'+(a.sourceCount===2?g.unlocated:"Pendente")+'</td><td>'+(g.intervalCompared?g.intervals:'Não calculável')+'</td><td>'+g.intervalUnknown+'</td><td>'+esc(g.bhVerified?fmt(g.bhNegative):'Não validado')+'</td></tr>').join("")+'</tbody></table></div><p class="hint">* Apenas candidatos à revisão. Não autoriza cobrança, desconto ou decisão contratual.</p>';
 $("status").textContent="PARCIAL · dados importados · "+(data.sheetState==="READ_OK"?"Google Sheets consultado":"Google Sheets: "+(a.sourceCount===0?"indisponível ou não configurado":"consulta parcial"));}
 $("company").onchange=fillBranches;for(const k of ["branch","month","cutoff"])$(k).onchange=reset;
 $("load").onclick=async()=>{reset();const key=seq,companyId=$("company").value,branchId=$("branch").value,month=$("month").value,cutoff=$("cutoff").value;if(!companyId||!branchId||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!dateOk(cutoff)){$("status").textContent="Preencha empresa, filial, competência e início de admissões.";return;} $("load").disabled=true;$("status").textContent="Consultando dados importados...";try{const data=await api("/api/dashboard/occurrences/daily-review?"+new URLSearchParams({companyId,branchId,month}));if(key!==seq)return;if(!Array.isArray(data.employees)||!Array.isArray(data.days))throw Error("Resposta incompleta.");show(data,cutoff);}catch(e){if(key===seq)$("status").textContent="Consulta indisponível: "+e.message;}finally{$("load").disabled=false;}};
 window.addEventListener("controle:app-ready",init);init();
})(typeof window!=="undefined"?window:globalThis);
