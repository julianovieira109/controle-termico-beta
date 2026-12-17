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
 actions.push(args[0]);return [{result:{start:"123",next:"ok",identity:"456",return:"ok",home:"done"}[args[0]]}];}}};
 const collect=vm.runInNewContext(script.slice(script.indexOf("function reviewNavigation"))+"\ncollectReviewCards",{chrome,delay:async()=>{},readVisibleChecks:function readVisibleChecks(){}});
 assert.equal((await collect(payload)).state,"complete");
 assert.deepEqual(actions,["start","next","identity","return","home"]);active=true;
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

function simulatedTeam(){
 const ids=Array.from({length:110},(_,i)=>String(i+1)),session={},opened=[];
 const payload={seniorCompanyNumber:"1",periodStart:"2026-11-19",periodEnd:"2026-12-18",
 employees:ids.map(numeroCadastro=>({colaborador:{numeroCadastro}}))};
 let page=1,id=null,clock=0;
 const control={stop:0,skip:"",active:false};
 const el=(innerText,click)=>({innerText,click,querySelector:()=>null,getClientRects:()=>[1],closest:()=>null});
 const row=x=>el(x+" - Teste",()=>{id=x;opened.push(x)});
 const document={
  get body(){return {innerText:"19/11 a 18/12\n"+(id?"Cadastro\n"+id+"\n":"Filial 02 - Tranzilog")}},
  querySelector(sel){return sel===".pagination .active"?el(String(page)):id?el("✓"):null},
  getElementById(key){const n=Number(key.slice(7));return n>=1&&n<=3?el(String(n),()=>{page=n}):null},
  querySelectorAll(sel){
   if(sel.startsWith("td"))return id?[]:ids.slice(50*(page-1),50*page).map(row);
   if(sel==="button")return [el("Voltar",()=>{id=null;page=1}),
    {...el("",()=>{id=String(+id+1);opened.push(id)}),querySelector:()=>true,disabled:+id%50===0}];
   return [];
  }
 };
 const chrome={storage:{session:{get:async()=>structuredClone(session),set:async x=>Object.assign(session,structuredClone(x))}},
 tabs:{query:async()=>[{id:1,active:control.active}],get:async()=>({active:control.active,url:"https://ocweb07s1p.seniorcloud.com.br:30601/gestaoponto-frontend/"})},
 scripting:{executeScript:async({func,args})=>[{result:func(...args)}]}};
 function readVisibleChecks(){
  clock+=5000;
  if(+id===control.stop)control.active=true;
  return id===control.skip?null:{registration:id,name:"Teste",days:[{date:"2026-12-01",green:true}]};
 }
 const collect=vm.runInNewContext(script.slice(script.indexOf("function reviewNavigation"))+"\ncollectReviewCards",
 {chrome,location:{pathname:"/manager/all"},document,crypto:require("node:crypto").webcrypto,TextEncoder,
 Date:{now:()=>clock},delay:async ms=>{clock+=ms},readVisibleChecks});
 return {control,payload,opened,run:(budget=Infinity)=>collect(payload,clock+budget),reset(){id=null;page=1;control.active=false;control.stop=0},position:()=>[page,id,clock]};
}
test("110 cartões em três páginas além de 220 s, sem duplicar, com retorno à primeira",async()=>{
 const s=simulatedTeam(),r=await s.run();
 assert.equal(r.state,"complete");assert.equal(r.cards.length,110);
 assert.equal(new Set(s.opened).size,110);assert.equal(s.opened.length,110);
 assert.deepEqual(s.position().slice(0,2),[1,null]);assert.ok(s.position()[2]>220000);
});
test("pausa ao ativar, retoma após o cartão 32 sem repetir",async()=>{
 const s=simulatedTeam();s.control.stop=32;
 const first=await s.run();assert.equal(first.state,"paused");assert.equal(first.cards.length,32);
 s.reset();const r=await s.run();assert.equal(r.state,"complete");assert.equal(s.opened[32],"33");
});
test("alteração no ponto exige releitura do cartão alterado",async()=>{
 const s=simulatedTeam();s.control.stop=8;await s.run();s.reset();
 s.payload.employees[0].apuracao=[{horario:"08:00"}];
 assert.equal((await s.run()).state,"complete");assert.equal(s.opened[8],"1");
});
test("um cartão ilegível não encerra as páginas seguintes nem vira um visto",async()=>{
 const s=simulatedTeam();s.control.skip="20";const r=await s.run();
 assert.equal(r.state,"partial");assert.equal(r.cards.length,109);
 assert.ok(!r.cards.some(c=>c.registration==="20"));assert.equal(r.cards.at(-1).registration,"110");
});
test("prazo curto devolve a lista e continua em lotes até os 110 cartões",async()=>{
 const s=simulatedTeam();let r;
 for(let n=1;n<=7;n++){
  r=await s.run(145000);
  assert.equal(r.round,n);
  assert.deepEqual(s.position().slice(0,2),[1,null]);
  if(r.state==="complete")break;
  assert.equal(r.state,"batch");
 }
 assert.equal(r.state,"complete");assert.equal(r.cards.length,110);
 assert.equal(new Set(r.cards.map(x=>x.registration)).size,110);
});
