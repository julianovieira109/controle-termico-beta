"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const {plan,pick,labels}=require("../src/services/weekly-drive");
const {verifiedRows}=require("../src/services/senior-review-sync");
const e={registration:"000123",fullName:"Exemplo Á",admissionDate:"2026-12-01"};
const old={registration:"123",full_name:"Exemplo A",admission_date:e.admissionDate,status:"ATIVO",id:"emp"};
const shift={registration:"123",shiftCode:"0056",pdfName:"Exemplo A",effectiveDate:"2026-12-01"};
const exit={...e,terminationDate:"2026-12-12"};
const run=(rows,staff=[old])=>plan(rows,staff,[{id:"abc",senior_code:"56"}],"2026-12-17");
test("ausência da relação ou do ponto não gera desligamento",()=>{
 assert.deepEqual(run([[],[],[],[]]).work,[]);
 assert.equal(run([[],[exit],[],[]]).work[0].kind,"exit");
 assert.equal(run([[],[exit],[e],[]]).work.length,0);
 assert.equal(run([[],[{...exit,terminationDate:"2026-12-30"}],[],[]]).work.length,0);
});
test("admissão exige registro, escala e admissão concordantes",()=>{
 assert.equal(run([[e],[],[e],[shift]],[]).work[0].kind,"hire");
 for(const a of [{...e,blocked:true},{...e,fullName:"Outro"},{...e,admissionDate:"2026-12-03"}])
  assert.equal(run([[a],[],[e],[shift]],[]).work.length,0);
});
test("escala existente sem alteração não gera gravação e duplicidade é isolada",()=>{
 assert.equal(run([[],[],[e],[shift]]).work[0].kind,"shift");
 assert.equal(run([[],[],[e],[shift]],[{...old,shift_id:"abc"}]).work.length,0);
 assert.equal(run([[],[],[e],[shift,shift]]).work.length,0);
});
test("Drive recusa PDF duplicado, ausente e vencido",()=>{
 const now=Date.now(),a=labels.map((name,i)=>({name,id:"f"+i,size:32,md5Checksum:"x",modifiedTime:new Date(now).toISOString()}));
 assert.equal(pick(a,now).length,4);
 assert.throws(()=>pick(a.slice(1),now));assert.throws(()=>pick([...a,a[1]],now));assert.throws(()=>pick(a,now+8*86400000));
});
test("monitor aceita apenas data, identidade e indicador inequívocos",()=>{
 const c={registration:"123",name:e.fullName,days:[{date:"2026-12-05",green:false},{date:"2026-12-06",green:true},{date:"2026-12-07",green:"true"}]};
 const check=cards=>verifiedRows(cards,[{system:old}],"2026-11-19","2026-12-18");
 assert.deepEqual(check([c]).map(r=>r.green),[false,true]);
 assert.deepEqual(check([c,c]),[]);assert.deepEqual(check([{...c,name:"Outro"}]),[]);
});
const script=fs.readFileSync(require.resolve("../src/senior-connector/background.js"),"utf8");
test("percorre lista em segundo plano sem clicar em verificar e para ao ativar a aba",async()=>{
 const expected=["123","456"],payload={employees:expected.map(numeroCadastro=>({colaborador:{numeroCadastro}})),periodStart:"2026-11-19",periodEnd:"2026-12-18",seniorCompanyNumber:"1"};
 const actions=[];let active=false,i=0;
 const chrome={tabs:{query:async()=>[{active,id:1}],get:async()=>({active,url:"https://ocweb07s1p.seniorcloud.com.br:30601/gestaoponto-frontend/time-adjustment/manager/all"})},scripting:{executeScript:async({func,args})=>{
 if(func.name==="readVisibleChecks")return [{result:{registration:expected[i++],days:[{date:"2026-12-06",green:true}]}}];
 actions.push(args[0]);return [{result:{start:"123",next:"ok",return:"ok",restore:"done"}[args[0]]}];}}};
 const collect=vm.runInNewContext(script.slice(script.indexOf("function reviewNavigation"))+"\ncollectReviewCards",{chrome,delay:async()=>{},readVisibleChecks:function readVisibleChecks(){}});
 assert.equal((await collect(payload)).state,"complete");
 assert.deepEqual(actions,["start","next","return","restore"]);active=true;
 assert.equal((await collect(payload)).cards.length,0);
});
test("navegação recusa outra filial",()=>{
 const nav=vm.runInNewContext(script.slice(script.indexOf("function reviewNavigation"))+"\nreviewNavigation",{document:{body:{innerText:"Filial 03 - Outro 19/11 a 18/12"},querySelectorAll:()=>[]}});
 assert.equal(nav("start",["123"],["2026-11-19","2026-12-18"]),"list");
});
test("horas pares em São Paulo, inclusive na virada do dia",()=>{
 const next=vm.runInNewContext(script.slice(0,script.indexOf("async function scheduleMonitor"))+"nextEvenHourTimestamp");
 assert.equal(next(new Date("2026-12-17T23:37:00-03:00")),Date.parse("2026-12-18T00:00:00-03:00"));
 assert.equal(next(new Date("2026-12-17T12:00:00-03:00")),Date.parse("2026-12-17T14:00:00-03:00"));
});
