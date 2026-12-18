"use strict";

const REVIEW_ALARM="dp-review-continue-19";
const MONITOR_ALARM="ct-senior-monitor-2h";

function nextEvenHourTimestamp(now=new Date()){
  const hour=Number(new Intl.DateTimeFormat("en-GB",{timeZone:"America/Sao_Paulo",hourCycle:"h23",hour:"2-digit"}).format(now));
  const next=new Date(now);next.setUTCMinutes(0,0,0);
  return next.getTime()+(hour%2===0?2:1)*3600000;
}

async function scheduleMonitor(){
  await chrome.alarms.clear(MONITOR_ALARM);
  const {seniorMonitor}=await chrome.storage.local.get("seniorMonitor");
  if(!seniorMonitor?.active||!seniorMonitor?.monitorToken)return;
  await chrome.alarms.create(MONITOR_ALARM,{
    when:nextEvenHourTimestamp(),
    periodInMinutes:120
  });
}

async function monitorStatus(){
  const {seniorMonitor,seniorMonitorLast}=await chrome.storage.local.get(["seniorMonitor","seniorMonitorLast"]);
  const alarm=await chrome.alarms.get(MONITOR_ALARM);
  return {
    active:Boolean(seniorMonitor?.active),
    nextRunAt:alarm?.scheduledTime||null,
    lastLocalRun:seniorMonitorLast||null
  };
}

async function postMonitorResult(config,body){
  const baseUrl=String(config?.baseUrl||"https://controle-termico-beta.onrender.com").replace(/\/$/,"");
  const response=await fetch(baseUrl+"/api/senior-sync/monitor/ingest",{
    method:"POST",
    headers:{
      "Content-Type":"application/json",
      "x-senior-monitor-token":config.monitorToken
    },
    body:JSON.stringify(body)
  });
  const raw=await response.text();
  let data={};
  try{data=raw?JSON.parse(raw):{};}catch{data={};}
  if(!response.ok)throw new Error(data.error||"Controle Térmico recusou a leitura automática.");
  return data;
}

function currentDateSaoPaulo(){
  const parts=new Intl.DateTimeFormat("en-CA",{
    timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"
  }).formatToParts(new Date());
  const get=type=>parts.find(part=>part.type===type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const WAIT_TAB="dp360-wait-tab-110";
async function clearWait(){
 await chrome.alarms.clear(WAIT_TAB);
 await chrome.storage.session.remove("reviewWait");
}
async function queueWait(){
 const {reviewWait}=await chrome.storage.session.get("reviewWait");
 const start=reviewWait?.start??Date.now(), tries=reviewWait?.tries??0;
 if(tries>=5||Date.now()-start>=18*60000)return false;
 await chrome.storage.session.set({reviewWait:{start,tries:tries+1}});
 await chrome.alarms.create(WAIT_TAB,{when:Date.now()+180000});
 return true;
}
async function retryWhenReady(){
 const {reviewWait}=await chrome.storage.session.get("reviewWait");
 if(!reviewWait||Date.now()-reviewWait.start>=18*60000)return clearWait();
 const {seniorMonitor}=await chrome.storage.local.get("seniorMonitor");
 if(!seniorMonitor?.active)return clearWait();
 if(runningMonitor||tabReadiness(await chrome.tabs.query({}))!=="ready")return queueWait();
 return runMonitor(false,true);
}
let runningMonitor;
function runMonitor(continuation=false,retry=false){
 if(!runningMonitor)runningMonitor=(async()=>{if(!continuation&&!retry)await clearWait();return monitorCycle(continuation);})().finally(()=>{runningMonitor=null;});
 return runningMonitor;
}
async function monitorCycle(continuation){
  const progress=(await chrome.storage.session.get("dpReview19")).dpReview19;
  if(continuation&&(!progress||Date.now()-progress.time>=1800000))return;
  await chrome.alarms.clear(REVIEW_ALARM);
  const {seniorMonitor}=await chrome.storage.local.get("seniorMonitor");
  if(!seniorMonitor?.active||!seniorMonitor?.monitorToken){
    return {ok:false,error:"Monitor Senior não está configurado."};
  }
  const startedAt=new Date().toISOString();
  try{
    const collected=await collectSenior();
    if(!collected?.ok){
      const error=collected?.error||"Falha na leitura automática da Senior.";
      if(collected?.reason==="missing")await queueWait();
      try{await postMonitorResult(seniorMonitor,{error});}catch{}
      const result={ok:false,error,startedAt,finishedAt:new Date().toISOString()};
      await chrome.storage.local.set({seniorMonitorLast:result});
      return result;
    }
    const today=currentDateSaoPaulo();
    if(today<collected.payload.periodStart||today>collected.payload.periodEnd){
      const error=`A competência aberta na Senior (${collected.payload.periodStart} a ${collected.payload.periodEnd}) não inclui o dia atual (${today}). Selecione a competência atual na Senior.`;
      try{await postMonitorResult(seniorMonitor,{error});}catch{}
      const result={ok:false,error,startedAt,finishedAt:new Date().toISOString()};
      await chrome.storage.local.set({seniorMonitorLast:result});
      return result;
    }
    const review=await collectReviewCards(collected.payload,Date.parse(startedAt)+165000).catch(()=>({cards:[],state:"unavailable"}));
    const live=(await chrome.storage.local.get("seniorMonitor")).seniorMonitor;
    if(!live?.active||live.monitorToken!==seniorMonitor.monitorToken)return {ok:false,error:"Vínculo do monitor alterado."};
    const next=review.state==="batch"&&review.cards.length>0&&review.round<7;
    if(["missing","multiple","foreground","loading","paused"].includes(review.state))review.waiting=await queueWait();
    if(next)await chrome.alarms.create(REVIEW_ALARM,{when:Date.now()+60000});
    const server=await postMonitorResult(seniorMonitor,{payload:collected.payload,review});
    server.continuing=next;
    if(review.state==="complete")await chrome.storage.session?.remove("dpReview19").catch(()=>{});
    const result={ok:true,server,startedAt,finishedAt:new Date().toISOString()};
    await chrome.storage.local.set({seniorMonitorLast:result});
    return result;
  }catch(error){
    const message=error?.message||String(error);
    try{await postMonitorResult(seniorMonitor,{error:message});}catch{}
    const result={ok:false,error:message,startedAt,finishedAt:new Date().toISOString()};
    await chrome.storage.local.set({seniorMonitorLast:result});
    return result;
  }
}

chrome.runtime.onInstalled.addListener(()=>{scheduleMonitor().catch(()=>{});});
chrome.runtime.onStartup.addListener(()=>{scheduleMonitor().catch(()=>{});});
chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name===WAIT_TAB)retryWhenReady().catch(()=>{});
  if(alarm.name===REVIEW_ALARM)runMonitor(true).catch(()=>{});
  if(alarm.name===MONITOR_ALARM)runMonitor().catch(()=>{});
});

chrome.runtime.onMessage.addListener((message,_sender,sendResponse)=>{
  if(message?.type==="CT_SENIOR_COLLECT"){
    collectSenior()
      .then(result=>sendResponse(result))
      .catch(error=>sendResponse({ok:false,error:error?.message||String(error)}));
    return true;
  }
  if(message?.type==="CT_SENIOR_MONITOR_CONFIGURE"){
    (async()=>{
      const config=message.config||{};
      await clearWait();
      await chrome.storage.session.remove("dpReview19");
      await chrome.alarms.clear(REVIEW_ALARM);
      if(config.active){
        await chrome.storage.local.set({seniorMonitor:{
          active:true,
          monitorToken:String(config.monitorToken||""),
          baseUrl:String(config.baseUrl||"https://controle-termico-beta.onrender.com")
        }});
      }else{
        await chrome.storage.local.remove(["seniorMonitor","seniorMonitorLast"]);
        await chrome.storage.session?.remove("dpReview19");
        await chrome.alarms.clear(REVIEW_ALARM);
      }
      await scheduleMonitor();
      sendResponse({ok:true,status:await monitorStatus()});
    })().catch(error=>sendResponse({ok:false,error:error?.message||String(error)}));
    return true;
  }
  if(message?.type==="CT_SENIOR_MONITOR_STATUS"){
    monitorStatus()
      .then(status=>sendResponse({ok:true,status}))
      .catch(error=>sendResponse({ok:false,error:error?.message||String(error)}));
    return true;
  }
  if(message?.type==="CT_SENIOR_MONITOR_RUN"){
    runMonitor()
      .then(result=>sendResponse(result))
      .catch(error=>sendResponse({ok:false,error:error?.message||String(error)}));
    return true;
  }
});

function isTransientSeniorFrameError(error){
  const message=String(error?.message||error||"");
  return /Frame with ID .* was removed|No frame with id|The frame was removed|No tab with id|tab was closed|Cannot access contents of the page/i.test(message);
}

function delay(ms){return new Promise(resolve=>setTimeout(resolve,ms));}

async function findReadySeniorTab(){
  for(let attempt=0;attempt<12;attempt++){
    const tabs=await chrome.tabs.query({});
    const seniorTab=tabs.find(tab=>/^https:\/\/[^/]*seniorcloud\.com\.br(?::\d+)?\/gestaoponto-frontend\//i.test(tab.url||""));
    if(seniorTab?.id){
      try{
        const current=await chrome.tabs.get(seniorTab.id);
        if(current?.status==="complete")return current;
      }catch{}
    }
    await delay(500);
  }
  return null;
}

async function collectSenior(){
  let lastError=null;
  for(let attempt=0;attempt<3;attempt++){
    try{
      return await collectSeniorOnce();
    }catch(error){
      lastError=error;
      if(!isTransientSeniorFrameError(error)||attempt===2)throw error;
      await delay(1200*(attempt+1));
    }
  }
  throw lastError||new Error("Falha temporária ao acessar a aba da Senior.");
}

async function seniorProbeInPage(){
  return {
    ok:true,
    url:location.href,
    title:document.title,
    hasBody:Boolean(document.body),
    textLength:(document.body?.innerText||"").length,
    periodText:(document.body?.innerText||"").match(/\d{2}\/\d{2}\s+a\s+\d{2}\/\d{2}/)?.[0]||null,
    resourceCount:performance.getEntriesByType("resource").length
  };
}

async function seniorBootstrapInPage(){
  try{
  const clean=value=>String(value||"").replace(/\s+/g," ").trim();
  const jwtRegex=/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
  function scanValue(value,depth=0){
    if(depth>3||value==null)return null;
    if(typeof value==="string"){
      const direct=value.match(jwtRegex)?.[0];
      if(direct)return direct;
      if((value.startsWith("{")||value.startsWith("["))&&value.length<200000){
        try{return scanValue(JSON.parse(value),depth+1);}catch{}
      }
      return null;
    }
    if(Array.isArray(value)){
      for(const item of value){const found=scanValue(item,depth+1);if(found)return found;}
      return null;
    }
    if(typeof value==="object"){
      for(const [key,item] of Object.entries(value)){
        if(/assert|token|auth|jwt/i.test(key)){
          const found=scanValue(item,depth+1);
          if(found)return found;
        }
      }
      for(const item of Object.values(value)){
        const found=scanValue(item,depth+1);
        if(found)return found;
      }
    }
    return null;
  }
  function findAssertion(){
    for(const storage of [sessionStorage,localStorage]){
      for(let i=0;i<storage.length;i++){
        const found=scanValue(storage.getItem(storage.key(i)));
        if(found)return found;
      }
    }
    for(const key of Object.keys(window).filter(key=>/assert|token|auth|jwt|session/i.test(key)).slice(0,300)){
      try{
        const found=scanValue(window[key]);
        if(found)return found;
      }catch{}
    }
    return null;
  }
  const months=["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
  const competencePattern=new RegExp("^("+months.join("|")+") (\\d{4})$","i");
  const visibleCompetences=[...document.querySelectorAll("button, [role=button]")]
    .filter(button=>button.getClientRects().length)
    .map(button=>clean(button.innerText).match(competencePattern))
    .filter(Boolean);
  const selectedCompetences=new Set(visibleCompetences.map(([,month,year])=>
    year+"-"+String(months.indexOf(month.toUpperCase())+1).padStart(2,"0")
  ));
  if(selectedCompetences.size!==1){
    throw new Error("Não foi possível confirmar a competência selecionada na Senior. Abra Acertos da minha equipe ou a ficha de um colaborador.");
  }
  const [competence]=selectedCompetences;
  const visiblePeriod=(document.body?.innerText||"").match(/(\d{2})\/(\d{2})(?:\/\d{4})?\s+a\s+(\d{2})\/(\d{2})(?:\/\d{4})?/i);
  const resources=performance.getEntriesByType("resource");
  const calculations=new Map();
  const datePattern=/^\d{4}-\d{2}-\d{2}$/;
  for(const {name} of resources){
    let parsed;
    try{parsed=new URL(name);}catch{continue;}
    if(parsed.origin!==location.origin||!parsed.pathname.startsWith("/gestaoponto-backend/api/"))continue;
    const calculationCode=parsed.searchParams.get("codigoCalculo");
    const periodStart=parsed.searchParams.get("dataInicial");
    const periodEnd=parsed.searchParams.get("dataFinal");
    if(!/^\d+$/.test(calculationCode||"")||!datePattern.test(periodStart||"")||!datePattern.test(periodEnd||""))continue;
    if(periodStart>periodEnd||periodEnd.slice(0,7)!==competence)continue;
    if(visiblePeriod){
      const [,startDay,startMonth,endDay,endMonth]=visiblePeriod;
      if(periodStart.slice(5)!==startMonth+"-"+startDay||periodEnd.slice(5)!==endMonth+"-"+endDay)continue;
    }
    calculations.set(JSON.stringify([calculationCode,periodStart,periodEnd]),{calculationCode,periodStart,periodEnd});
  }
  if(calculations.size!==1){
    throw new Error("Não foi possível confirmar um cálculo para a competência "+competence+" na Senior. Abra a ficha de um colaborador, selecione essa competência e tente novamente.");
  }
  const [{calculationCode,periodStart,periodEnd}]=calculations.values();
  let seniorCompanyNumber=null;
  for(const {name} of [...resources].reverse()){
    let parsed;
    try{parsed=new URL(name);}catch{continue;}
    if(parsed.origin!==location.origin||parsed.searchParams.get("codigoCalculo")!==calculationCode)continue;
    const companyMatch=parsed.pathname.match(/^\/gestaoponto-backend\/api\/empresas\/(\d+)\/acerto-ponto-gestor\/pendencias-colaboradores$/);
    if(companyMatch){
      seniorCompanyNumber=companyMatch[1];
      break;
    }
  }

  const assertion=findAssertion();
  const apiRoot=location.origin+"/gestaoponto-backend/api";
  async function seniorGet(relative){
    const headers={Accept:"application/json"};
    if(assertion)headers.assertion=assertion;
    const response=await fetch(apiRoot+relative,{method:"GET",credentials:"include",cache:"no-store",headers});
    if(!response.ok){
      if(response.status===401||response.status===403)throw new Error("A sessão da Senior não autorizou a leitura.");
      throw new Error("Senior respondeu "+response.status+" ao consultar "+relative.split("?")[0]+".");
    }
    return response.json();
  }

  if(!seniorCompanyNumber)seniorCompanyNumber="1";

  const list=[];
  for(let start=0;start<1000;start+=50){
    const params=new URLSearchParams({
      codigoCalculo:String(calculationCode),
      filtraPendenciaGestor:"N",
      filtroUsuario:"1",
      gestor:"S",
      limit:"51",
      start:String(start)
    });
    const page=await seniorGet("/empresas/"+encodeURIComponent(seniorCompanyNumber)+"/acerto-ponto-gestor/pendencias-colaboradores?"+params);
    const rows=Array.isArray(page)?page:Array.isArray(page?.content)?page.content:[];
    list.push(...rows.slice(0,50));
    if(rows.length<50)break;
  }

  const collaborators=[];
  const seen=new Set();
  for(const row of list){
    const base=row?.colaborador||{};
    const id=clean(base.id);
    if(!id||seen.has(id))continue;
    seen.add(id);
    collaborators.push({
      id,
      nome:clean(base.nome),
      numeroCadastro:Number(base.numeroCadastro),
      numeroEmpresa:Number(base.numeroEmpresa??seniorCompanyNumber),
      tipoColaborador:Number(base.tipoColaborador??1)
    });
  }
  if(!collaborators.length)throw new Error("A Senior não retornou colaboradores para a competência aberta.");

  return {
    ok:true,
    meta:{
      seniorCompanyNumber:String(seniorCompanyNumber),
      calculationCode:String(calculationCode),
      periodStart,
      periodEnd
    },
    collaborators
  };
  }catch(error){
    return {
      ok:false,
      error:error?.message||String(error),
      diagnostics:{
        url:location.href,
        title:document.title,
        resourceCount:performance.getEntriesByType("resource").length,
        hasPeriodText:/\d{2}\/\d{2}\s+a\s+\d{2}\/\d{2}/.test(document.body?.innerText||"")
      }
    };
  }
}

async function seniorDetailsBatchInPage(meta,batch){
  try{
  const clean=value=>String(value||"").replace(/\s+/g," ").trim();
  const jwtRegex=/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/;
  function scanValue(value,depth=0){
    if(depth>3||value==null)return null;
    if(typeof value==="string"){
      const direct=value.match(jwtRegex)?.[0];
      if(direct)return direct;
      if((value.startsWith("{")||value.startsWith("["))&&value.length<200000){
        try{return scanValue(JSON.parse(value),depth+1);}catch{}
      }
      return null;
    }
    if(Array.isArray(value)){
      for(const item of value){const found=scanValue(item,depth+1);if(found)return found;}
      return null;
    }
    if(typeof value==="object"){
      for(const [key,item] of Object.entries(value)){
        if(/assert|token|auth|jwt/i.test(key)){
          const found=scanValue(item,depth+1);
          if(found)return found;
        }
      }
      for(const item of Object.values(value)){
        const found=scanValue(item,depth+1);
        if(found)return found;
      }
    }
    return null;
  }
  function findAssertion(){
    for(const storage of [sessionStorage,localStorage]){
      for(let i=0;i<storage.length;i++){
        const found=scanValue(storage.getItem(storage.key(i)));
        if(found)return found;
      }
    }
    for(const key of Object.keys(window).filter(key=>/assert|token|auth|jwt|session/i.test(key)).slice(0,300)){
      try{
        const found=scanValue(window[key]);
        if(found)return found;
      }catch{}
    }
    return null;
  }
  const assertion=findAssertion();
  const apiRoot=location.origin+"/gestaoponto-backend/api";
  async function seniorGet(relative){
    const headers={Accept:"application/json"};
    if(assertion)headers.assertion=assertion;
    const response=await fetch(apiRoot+relative,{method:"GET",credentials:"include",cache:"no-store",headers});
    if(!response.ok){
      if(response.status===401||response.status===403)throw new Error("A sessão da Senior não autorizou a leitura.");
      throw new Error("Senior respondeu "+response.status+" ao consultar "+relative.split("?")[0]+".");
    }
    return response.json();
  }

  const details=await Promise.all(batch.map(async base=>{
    const params=new URLSearchParams({
      codigoCalculo:String(meta.calculationCode),
      dataFinal:meta.periodEnd,
      dataInicial:meta.periodStart,
      gestor:"S",
      isTelaColaborador:"N",
      orderby:"dataApuracao"
    });
    const detail=await seniorGet("/acertoPontoColaboradorPeriodo/colaborador/"+encodeURIComponent(base.id)+"?"+params);
    return {
      colaborador:{
        id:clean(detail?.colaborador?.id||base.id),
        nome:clean(detail?.colaborador?.nome||base.nome),
        numeroCadastro:Number(detail?.colaborador?.numeroCadastro??base.numeroCadastro),
        numeroEmpresa:Number(detail?.colaborador?.numeroEmpresa??base.numeroEmpresa??meta.seniorCompanyNumber),
        tipoColaborador:Number(detail?.colaborador?.tipoColaborador??base.tipoColaborador??1)
      },
      apuracao:(Array.isArray(detail?.apuracao)?detail.apuracao:[]).map(day=>({
        dataApuracao:day?.dataApuracao,
        dataInicial:day?.dataInicial,
        escala:day?.escala?{codigo:day.escala.codigo,descricao:day.escala.descricao}:null,
        horario:day?.horario?{
          codigo:day.horario.codigo,
          descricao:day.horario.descricao,
          jornadaPelaEntrada:day.horario.jornadaPelaEntrada,
          tipo:day.horario.tipo
        }:null,
        marcacoes:(Array.isArray(day?.marcacoes)?day.marcacoes:[]).map(mark=>({
          horaAcesso:mark?.horaAcesso,
          dataAcesso:mark?.dataAcesso,
          dataApuracao:mark?.dataApuracao
        })),
        situacoesApuradas:(Array.isArray(day?.situacoesApuradas)?day.situacoesApuradas:[]).map(item=>({
          quantidadeHoras:item?.quantidadeHoras,
          situacao:item?.situacao?{
            codigo:item.situacao.codigo,
            descricao:item.situacao.descricao,
            id:item.situacao.id
          }:null
        })),
        incidentes:(Array.isArray(day?.incidentes)?day.incidentes:[]).map(item=>({
          codigo:item?.codigo,
          descricao:item?.descricao,
          dataApuracao:item?.dataApuracao
        })),
        historicos:{
          afastamentos:(Array.isArray(day?.historicos?.afastamentos)?day.historicos.afastamentos:[]).map(item=>({
            dataInicial:item?.dataInicial,
            dataFinal:item?.dataFinal,
            horaInicial:item?.horaInicial,
            horaFinal:item?.horaFinal,
            situacao:item?.situacao?{codigo:item.situacao.codigo,id:item.situacao.id}:null
          }))
        }
      }))
    };
  }));
  return {ok:true,details};
  }catch(error){
    return {ok:false,error:error?.message||String(error)};
  }
}

async function collectSeniorOnce(){
  const seniorTab=await findReadySeniorTab();
  if(!seniorTab?.id){
    return {ok:false,reason:"missing",error:"Abra o Gestão do Ponto Senior em uma aba do Edge e mantenha a sessão autenticada."};
  }

  const probeExec=await chrome.scripting.executeScript({
    target:{tabId:seniorTab.id},
    world:"MAIN",
    func:seniorProbeInPage
  });
  const probe=probeExec?.[0]?.result;
  if(!probe?.ok){
    return {ok:false,error:"O Edge abriu a aba da Senior, mas não conseguiu executar o teste mínimo dentro da página."};
  }

  const bootstrapExec=await chrome.scripting.executeScript({
    target:{tabId:seniorTab.id},
    world:"MAIN",
    func:seniorBootstrapInPage
  });
  const bootstrap=bootstrapExec?.[0]?.result;
  if(!bootstrap?.ok||!bootstrap?.meta||!Array.isArray(bootstrap?.collaborators)){
    const diagnostic=bootstrap?.diagnostics
      ?` [recursos: ${bootstrap.diagnostics.resourceCount}, período visível: ${bootstrap.diagnostics.hasPeriodText?"sim":"não"}]`
      :"";
    const probeInfo=` [teste mínimo: ok, período: ${probe?.periodText||"não identificado"}, recursos: ${probe?.resourceCount??"?"}]`;
    return {ok:false,error:(bootstrap?.error||"O Edge não conseguiu iniciar a coleta na aba da Senior.")+diagnostic+probeInfo};
  }

  const details=[];
  const batchSize=8;
  for(let index=0;index<bootstrap.collaborators.length;index+=batchSize){
    const batch=bootstrap.collaborators.slice(index,index+batchSize);
    const executed=await chrome.scripting.executeScript({
      target:{tabId:seniorTab.id},
      world:"MAIN",
      func:seniorDetailsBatchInPage,
      args:[bootstrap.meta,batch]
    });
    const result=executed?.[0]?.result;
    if(!result?.ok||!Array.isArray(result?.details)){
      throw new Error(result?.error||"O Edge perdeu uma etapa da leitura da Senior. A coleta será tentada novamente.");
    }
    details.push(...result.details);
    await delay(80);
  }

  return {
    ok:true,
    payload:{
      source:"SENIOR_BROWSER_READ_ONLY",
      seniorCompanyNumber:bootstrap.meta.seniorCompanyNumber,
      calculationCode:bootstrap.meta.calculationCode,
      periodStart:bootstrap.meta.periodStart,
      periodEnd:bootstrap.meta.periodEnd,
      employees:details
    }
  };
}

// Somente o espelho visível. Nenhum clique, token, motivo ou batida sai da aba.
function readVisibleChecks(){
 const body=document.body.innerText;
 const registration=body.match(/Cadastro\s*\n(\d+)\s*\n/)?.[1];
 const count=Number(body.match(/DIAS APURADOS\s+Todos \((\d+)\)/)?.[1]);
 const nodes=[...document.querySelectorAll('a[id*="verificar-dia-"]')].filter(a=>a.getClientRects().length);
 if(!registration||!count||nodes.length!==count)return null;
 const days=[];
 for(const a of nodes){
  const m=a.id.match(/^(des)?verificar-dia-1-1-(\d+)-(\d{4}-\d{2}-\d{2})$/);
  const icon=a.querySelector('i.fa-check');
  if(!m||m[2]!==registration||!icon||!a.closest("tr")?.innerText.trim().startsWith(m[3].slice(8)+"/"+m[3].slice(5,7)))return null;
  const color=getComputedStyle(icon).color;
  if(m[1]?(color!=="rgb(12, 147, 72)"||getComputedStyle(a).borderColor!==color):color!=="rgb(170, 170, 170)")return null;
  days.push({date:m[3],green:!!m[1]});
 }
 if(new Set(days.map(d=>d.date)).size!==count)return null;
 const lines=body.split("Cadastro\n")[0].split("\n").map(l=>l.trim()).filter(Boolean);
 const name=lines.at(-2);
 return name&&lines.at(-3)?.endsWith(name)?{registration,name,days}:null;
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
 if(msg?.type!=="DP_READ_CHECKS"||!sender.url?.startsWith("https://controle-termico-beta.onrender.com/"))return;
 (async()=>{
  const tabs=await chrome.tabs.query({url:"https://ocweb07s1p.seniorcloud.com.br/*"});
  if(tabs.length!==1)return null;
  const [r]=await chrome.scripting.executeScript({target:{tabId:tabs[0].id},func:readVisibleChecks});
  return r?.result||null;
 })().then(data=>reply({ok:true,data})).catch(()=>reply({ok:false}));
 return true;
});


// Only navigate the existing employee list. Never invoke a verification control.
function reviewNavigation(command,expected,period){
 const text=document.body.innerText;
 const visible=el=>el.getClientRects().length&&!el.disabled&&!el.closest(".disabled,[aria-disabled=true]");
 const periodText=period.map(d=>d.slice(8)+"/"+d.slice(5,7)).join(" a ");
 if(!text.replace(/\s+/g," ").includes(periodText))return "period";
 const rows=[...document.querySelectorAll('td[id^="abrir-detalhes-nome-1-1-"]')].filter(visible);
 if(command==="seek"||command==="home"){
  if(!rows.length||!location.pathname.endsWith("/manager/all"))return "waiting";
  if(!/Filial\s+0*2\s*-\s*Tran[s]?zilog/i.test(text))return "scope";
  const current=Number(document.querySelector(".pagination .active")?.innerText.trim()||1);
  const target=command==="home"?1:expected.page;
  if(current!==target){
   const link=document.getElementById("pagina-"+target);
   if(!link||!visible(link)||link.innerText.trim()!==String(target))return "end";
   link.click();return "loading";
  }
  if(command==="home")return "done";
  const ids=rows.map(row=>row.innerText.trim().match(/^(\d+)\s+-\s+/)?.[1]);
  if(ids.some(id=>!id||!expected.all.includes(id)))return "scope";
  const index=ids.findIndex(id=>expected.todo.includes(id));
  if(index===-1)return "nextPage";
  rows[index].click();return ids[index];
 }
 if(command==="identity"){
  const id=text.match(/Cadastro\s*\n(\d+)\s*\n/)?.[1];
  return expected.includes(id)?id:"waiting";
 }
 if(command==="start"){
  if(!/Filial\s+0*2\s*-\s*Tran[s]?zilog/i.test(text)||!rows.length||!location.pathname.endsWith("/manager/all"))return "list";
  const row=rows[0];
  if(!/^\d+\s+-\s+/.test(row.innerText.trim()))return "list";
  const id=row.innerText.trim().split(/\s/)[0];
  if(!expected.includes(id))return "identity";
  if(document.querySelector(".pagination .active")&&document.querySelector(".pagination .active").innerText.trim()!=="1")return "page";
  row.click();return id;
 }
 const id=text.match(/Cadastro\s*\n(\d+)\s*\n/)?.[1];
 if(!id||id!==expected||command!=="return"&&!document.querySelector('a[id*="verificar-dia-1-1-'+id+'-"]'))return "changed";
 const buttons=[...document.querySelectorAll("button")].filter(visible);
 const found=command==="return"?buttons.filter(b=>b.innerText.trim()==="Voltar"):
 buttons.filter(b=>b.querySelector(".fa-chevron-right")&&!b.innerText.trim()&&!b.closest("table,aside,nav"));
 if(found.length!==1)return "end";
 found[0].click();return "ok";
}
function tabReadiness(tabs){
 const found=tabs.filter(t=>t.url?.startsWith("https://ocweb07s1p.seniorcloud.com.br:30601/gestaoponto-frontend/"));
 if(!found.length)return "missing";
 if(found.length!==1)return "multiple";
 if(found[0].active)return "foreground";
 if(found[0].status==="loading"||found[0].discarded)return "loading";
 return "ready";
}
async function collectReviewCards(payload,deadline=Infinity){
 const cards=[],ids=payload.employees.map(x=>String(x.colaborador?.numeroCadastro??x.detail?.colaborador?.numeroCadastro??"")).filter(Boolean);
 const period=[payload.periodStart,payload.periodEnd];
 if(String(payload.seniorCompanyNumber)!=="1"||!ids.length)return {cards,state:"scope"};
 const tabs=await chrome.tabs.query({url:"https://ocweb07s1p.seniorcloud.com.br/*"});
 const readiness=tabReadiness(tabs);
 if(readiness!=="ready")return {cards,state:readiness};
 const tabId=tabs.find(t=>t.url?.startsWith("https://ocweb07s1p.seniorcloud.com.br:30601/gestaoponto-frontend/")).id;
 const call=async(func,...args)=>{
  const tab=await chrome.tabs.get(tabId);
  if(tab.active||!tab.url?.startsWith("https://ocweb07s1p.seniorcloud.com.br:30601/gestaoponto-frontend/"))throw Error("paused");
  return (await chrome.scripting.executeScript({target:{tabId},func,args}))[0]?.result;
 };
 let state="partial",last="";
 if(new Set(ids).size!==ids.length||ids.length!==payload.employees.length)return {cards,state:"identity"};
 // Only resume the same snapshot in this Edge session. Never cache credentials.
 const cache=chrome.storage?.session,key="dpReview19";
 const hash=cache?Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
  new TextEncoder().encode(JSON.stringify([tabId,period,ids.slice().sort()]))))).join("."):"";
 const prior=cache?(await cache.get(key))[key]:null;
 const resume=prior?.hash===hash&&Date.now()-prior.time<1800000;
 const round=resume?prior.round+1:1;
 const fingerprints={};
 if(cache)await Promise.all(ids.map(async(id,i)=>{
  const bytes=new TextEncoder().encode(JSON.stringify(payload.employees[i]));
  fingerprints[id]=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).join(".");
 }));
 if(resume)cards.push(...prior.cards.filter(c=>prior.fingerprints[c.registration]===fingerprints[c.registration]));
 const initial=cards.length;
 const time=resume?prior.time:Date.now();
 const seen=new Set(cards.map(c=>c.registration)),attempted=new Set(seen);
 const until=Math.min(time+1800000,deadline);
 let opened=false,page=1,block=0;
 async function leave(){
  if(!opened)return true;
  // The next card may already be displayed even if it could not be parsed.
  for(let n=0;n<15;n++){
   const id=await call(reviewNavigation,"identity",ids,period);
   if(ids.includes(id)&&await call(reviewNavigation,"return",id,period)==="ok"){
    opened=false;return true;
   }
   await delay(350);
  }
  return false;
 }
 async function seek(){
  const todo=ids.filter(id=>!attempted.has(id));
  if(!todo.length)return null;
  for(let n=0;n<60&&Date.now()<until;n++){
   const result=await call(reviewNavigation,"seek",{page,todo,all:ids},period);
   if(todo.includes(result)){opened=true;block=0;return result;}
   if(result==="nextPage"){page++;continue;}
   if(!["waiting","loading","period"].includes(result))return null;
   await delay(result==="loading"?1000:400);
  }
  return null;
 }
 try{
  let first;
  if(resume)first=await seek();
  else{
   first=await call(reviewNavigation,"start",ids,period);
   if(!ids.includes(first))return {cards,state:first||"list"};
   opened=true;
  }
  while(first&&cards.length<ids.length&&Date.now()<until){
   let card=null;
   for(let retry=0;retry<45&&Date.now()<until;retry++){
    await delay(350);
    const candidate=await call(readVisibleChecks);
    if(candidate&&candidate.registration!==last){card=candidate;break;}
   }
   if(!card||!ids.includes(card.registration)||(!block&&card.registration!==first)||
      attempted.has(card.registration)||!card.days.length||!card.days.every(d=>d.date>=period[0]&&d.date<=period[1])){
    if(!block)attempted.add(first);
    if(!await leave())break;
    first=await seek();continue;
   }
   cards.push(card);last=card.registration;seen.add(last);attempted.add(last);block++;
   if(cache)await cache.set({[key]:{hash,time,cards,fingerprints,round}});
   if(cards.length===ids.length)break;
   if(block>=10||Date.now()>=until||await call(reviewNavigation,"next",last,period)!=="ok"){
    if(!await leave())break;
    first=await seek();
   }
  }
  state=seen.size===ids.length?"complete":
   Date.now()>=until&&cards.length>initial&&Date.now()-time<1650000?"batch":"partial";
 }catch{state="paused";}
 finally{
  try{
   if(await leave()){
    for(let n=0;n<30;n++){
     const r=await call(reviewNavigation,"home",[],period);
     if(["done","end","scope"].includes(r))break;
     await delay(400);
    }
   }
  }catch{/* Stop immediately if the user takes over. */}
 }
 return {cards,state,round};
}
