"use strict";
(function(){
 let previous,owner,busy=false,pending=null,dirtyRoster=false;
 const active=()=>document.querySelector(".view.active")?.id;
 const edit=()=>document.activeElement?.matches("input,select,textarea,[contenteditable=true]")||
  document.querySelector("dialog[open],.modal:not([hidden]):not(.hidden):not([style*='display: none'])")?.getClientRects().length;
 async function refresh(change){
  const view=active();
  window.invalidateOccurrencesControl?.();
  window.dispatchEvent(new CustomEvent("dp360:import",{detail:change}));
  if(view==="dashboard"){
   await window.loadDashboard?.();
   const b=document.querySelector('[data-ind="load"]');
   if(b?.getClientRects().length&&document.querySelector('[data-ind="results"]')?.childElementCount)b.click();
  }
  if(view==="employees"){
   await loadEmployees();
   if(typeof loadEmployeeStatusSummary==="function")await loadEmployeeStatusSummary();
  }
  if(view==="reports"){
   if(change.period?.start&&change.period?.end)await refreshReportsAfterPointImport(change);
   else await prepareReports();
  }
  if(view==="occurrences")await window.loadOccurrencesControl?.(true);
  if(view==="imports"&&typeof loadSeniorSyncHistory==="function"&&document.getElementById("senior-sync-panel")?.getClientRects().length){
   await loadSeniorSyncHistory();await loadSeniorMonitorConfig();
  }
  if(view==="justification-archive"&&!document.querySelector("#justification-archive input[type=file]")?.files?.length)await window.loadJustificationArchive?.();
  if(view==="roster"&&dirtyRoster)toast("Novos dados da Senior. Salve o planejamento e reabra Escala 5x2 para atualizar.","info");
 }
 document.getElementById("roster-host")?.addEventListener("input",()=>{dirtyRoster=true;});
 async function tick(){
  if(busy||document.hidden||!token||!currentUser||document.getElementById("app")?.hidden)return;
  busy=true;
  const session=token;
  try{
   const change=await api("/api/senior-sync/freshness");
   if(session!==token)return;
   if(owner!==session){previous=undefined;pending=null;owner=session;}
   if(previous!==undefined&&previous!==change.version)pending=change;
   if(previous===change.version&&active()==="imports"&&!edit()&&
      document.getElementById("senior-monitor-state")?.getClientRects().length&&
      typeof loadSeniorMonitorConfig==="function"&&typeof seniorChecking!=="undefined"&&!seniorChecking){
    await loadSeniorMonitorConfig();
   }
   previous=change.version;
   if(pending&&!edit()){
    const next=pending;await refresh(next);pending=null;
   }
  }catch{ /* Retry when back online. */ }finally{busy=false;}
 }
 window.addEventListener("controle:app-ready",tick);
 document.addEventListener("visibilitychange",tick);
 window.addEventListener("online",tick);
 setInterval(tick,60000);tick();
})();
