const rules=require('../generated/roster-rules.cjs');
function reconcile(state,stored,scope,today){
 let warnings=[];
  // Reconcile reviewed fixed groups by employee, not by a transient plan version or exact team size.
  // Valid groups, past dates, future decisions and explicit exceptions are preserved.
  let working=state, reviewedAssigned=0, reviewedBlocked=0;
  const reviewedIds=new Set();
  if(scope.branchId==='ef8b6680-9c2b-4141-b729-fc90a2f52db9'&&scope.companyId==='fb51c8d5-2b29-4ffb-81a1-e1f70247172a'){
   const date=today>'2026-12-06'?today:'2026-12-06',a=["8543","7530","11427","11694","11231","11725","11656","10062","3241","11688","11359","11317","10338","9756","5700","9353","11233","7611","5953","9080","10928","8399","11752","3027","6151","9901","11187"],b=["11859","11756","11755","10396","11687","9545","11734","11524","11739","11741","11871","4502","8328","11721","7206","1512","9071","9749","11003","11407","7809","7706","5743","3871","7745","7811","2488","4794"],ids=[...a,...b];
   const draft=Object.fromEntries(ids.map(id=>[id,a.includes(id)?'A':'B']));
   for(const e of working.employees.filter(e=>e.shift==='3º'&&e.active&&ids.includes(e.id)&&rules.availableForWork(e,new Date(date+'T12:00:00')))){
    reviewedIds.add(e.id);
    if(rules.savedFixedGroup(e,date))continue;
    if(e.fixedWednesday||rules.specialSchedule(e)||!e.coordinatorId||!e.code||!rules.referenceSchedule(e)||Object.values(rules.restRule(e,date).pattern||{}).includes('A')||working.overrides.some(o=>o.id===e.id&&o.date>=date)){
     reviewedBlocked++;warnings.push(e.name+': jornada especial ou exceção futura; conferir grupo fixo.');continue;
    }
    try{
     const proposed=rules.applyFixedGroupDraft(working,[e.id],date,{[e.id]:draft[e.id]});
     working=proposed.state;reviewedAssigned+=proposed.count;
    }catch(error){reviewedBlocked++;warnings.push(e.name+': '+error.message);}
   }
  }
  // A third-shift worker outside A/B may be an older imported employee, not a new admission.
  // For unreviewed registrations, balance the available groups by function and team size.
  const reference=today>'2026-12-06'?today:'2026-12-06';
  const available=e=>e.active&&rules.availableForWork(e,new Date(reference+'T12:00:00'));
  for(const e of working.employees.filter(e=>scope.branchId==='ef8b6680-9c2b-4141-b729-fc90a2f52db9'&&scope.companyId==='fb51c8d5-2b29-4ffb-81a1-e1f70247172a'&&e.shift==='3º'&&available(e)&&!reviewedIds.has(e.id)&&!rules.savedFixedGroup(e,reference))){
   if(e.fixedWednesday||rules.specialSchedule(e)||!e.coordinatorId||!e.code||!rules.referenceSchedule(e)||!e.role?.trim()||Object.values(rules.restRule(e,reference).pattern||{}).includes('A')||working.overrides.some(o=>o.id===e.id&&o.date>=reference))continue;
   const peers=working.employees.filter(p=>p.id!==e.id&&p.shift==='3º'&&p.coordinatorId===e.coordinatorId&&available(p));
   const groups=['A','B'].map(group=>{
    const members=peers.filter(p=>rules.savedFixedGroup(p,reference)===group);
    return {group,size:members.length,same:members.filter(p=>rules.operationalRole(p)===rules.operationalRole(e)).length};
   }).sort((a,b)=>a.same-b.same||a.size-b.size||a.group.localeCompare(b.group));
   let applied=false,lastError='';
   for(const {group} of groups){
    try{
     const proposed=rules.applyFixedGroupDraft(working,[e.id],reference,{[e.id]:group});
     working=proposed.state;reviewedAssigned+=proposed.count;applied=true;break;
    }catch(error){lastError=error.message;}
   }
   reviewedIds.add(e.id);
   if(!applied){reviewedBlocked++;warnings.push(e.name+': '+lastError);}
  }
  const savedIds=new Set((stored.state?.employees||[]).map(e=>e.officialEmployeeId));
  const ids=working.employees.filter(e=>{
   if(reviewedIds.has(e.id)||e.fixedWednesday)return false;
   const rest=rules.restRule(e,today);
   // Older saved employees without any defined rest were being omitted.
   if(e.shift==='3º')return (!(rest.included??e.included)||rules.weeklyRestDays(e,today).length!==2)&&!Object.values(rest.pattern||{}).includes('A');
   return !rest.included&&!rest.off1&&!rest.off2&&(!savedIds.has(e.officialEmployeeId)||String(e.note||'').startsWith('Turno oficial alterado:')||(!e.restRules?.length&&e.note==='Planejamento de jornada e folgas ainda não definido.'));
  }).map(e=>e.id);
  const batch=rules.suggestPendingRest(working,today,ids);
  const transition=rules.repairTransitionRest(batch.state,today);
  const blocked=reviewedBlocked+batch.blocked.length+transition.blocked.length;warnings=[...warnings,...batch.warnings,...batch.blocked.map(e=>e.name+': '+e.reason),...(reviewedAssigned?[reviewedAssigned+' grupos fixos recuperados com vigência em '+(today>'2026-12-06'?today:'2026-12-06')+'.']:[]),...(transition.added.length?[transition.added.length+' folga(s) excepcional(is) de transição registrada(s); grupos fixos preservados.']:[]),...(transition.blocked.length?[transition.blocked.length+' transição(ões) ainda precisam de revisão por falta de cobertura ou data segura.']:[])];
  const remaining=transition.state.employees.filter(e=>e.shift==='3º'&&e.active&&rules.availableForWork(e,new Date(reference+'T12:00:00'))&&!rules.savedFixedGroup(e,reference));
  if(remaining.length)warnings.push('3º turno: '+remaining.length+' sem grupo fixo em '+reference+' — '+remaining.map(e=>e.name).join(', ')+'. Confira os motivos em Pendências.');
 return {state:transition.state,reviewedAssigned,assigned:batch.suggestions.length,transitionAdded:transition.added.length,blocked,warnings};
}
module.exports={reconcile};
