"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const {status,changes,build}=require("../public/js/central-ponto");
const {validate,save}=require("../src/services/daily-checks");
const id="a1234567-1234-1234-1234-123456789012";
const stamp="a".repeat(32);
const e={id,name:"Exemplo Á",registration:"1234",shift:"3º"};
const p={employee_id:id,point_state:"FALTA",work_date:"2026-12-01",markings:[],stamp};
const data={employees:[e],days:[p],today:"2026-12-17",start:"2026-11-19",end:"2026-12-18"};
const card={registration:"1234",name:"EXEMPLO A",days:[{date:p.work_date,green:true}]};
const item=changes(data,card)[0];
test("verde exige booleano e não se confunde com revisão local",()=>{
 assert.equal(status({...p,senior_checked:"true"}),"Pendente");
 assert.equal(status({...p,reviewed:true}),"Painel");
 assert.equal(status({...p,reviewed:true,senior_checked:true}),"Senior");
});
test("jornada noturna cruza mês sem alterar a data original",()=>{
 const [r]=build(data,(_,d)=>d);assert.equal(r.sheet,"2026-11-30");assert.equal(r.p.work_date,"2026-12-01");
});
test("dias abertos excluem hoje, dias verdes, revisão local e batidas parciais da contagem",()=>{
 const days=[p,{...p,work_date:data.today},{...p,work_date:"2026-12-03",reviewed:true},{...p,work_date:"2026-12-04",senior_checked:true},{...p,work_date:"2026-12-05",markings:["06:01"]}];
 const a=build({...data,days},()=>null);assert.equal(a.length,4);assert.ok(a.every(x=>x.count===1));
});
test("ausência coletiva de marcações gera suspeita de coleta",()=>{
 const employees=[1,2,3].map(id=>({...e,id})),days=employees.map(x=>({...p,employee_id:x.id}));
 assert.ok(build({...data,employees,days},()=>null).every(x=>x.collection&&!x.count));
});
test("sem vínculo inequívoco, data repetida ou estado igual não grava",()=>{
 assert.equal(item.green,true);
 assert.deepEqual(changes({...data,employees:[e,e]},card),[]);
 assert.deepEqual(changes(data,{...card,name:"Outra pessoa"}),[]);
 assert.deepEqual(changes(data,{...card,days:card.days.concat(card.days)}),[]);
 assert.deepEqual(changes({...data,days:[{...p,senior_checked:true}]},card),[]);
});
test("lote recusa duplicidade, datas abertas e valores não booleanos",()=>{
 assert.ok(validate([item],data));assert.ok(!validate([item,item],data));
 for(const patch of [{date:data.today},{date:"2026-11-31"},{green:"true"},{source:"abc"},{source:"local",reviewed:true,note:"x".repeat(401)}])
 assert.ok(!validate([{...item,...patch}],data));
});
function mock(point,prev){
 const calls=[];const db={query:async(sql,args)=>{calls.push({sql,args});return {rows:[sql.includes("FOR UPDATE")?point:prev]};},release(){}};
 return {calls,connect:async()=>db};
}
test("alteração do cartão, escopo incorreto e conflito impedem gravação",async()=>{
 for(const db of [mock(undefined),mock({stamp:"outro"}),mock({stamp,registration:e.registration,full_name:e.name},{id:"x"})]){
  await assert.rejects(save(db,data,id,[item]),{status:409});
  assert.equal(db.calls.at(-1).sql,"ROLLBACK");
 }
});
test("revisão manual não cria verde, mesmo com parâmetro extra",async()=>{
 const db=mock({stamp});await save(db,data,id,[{...item,source:"local",note:"ok",reviewed:true}]);
 assert.equal(db.calls.at(-2).args[9],null);assert.equal(db.calls.at(-1).sql,"COMMIT");
});
test("conector só reconhece o ícone do mesmo cadastro e da mesma data",()=>{
 const js=fs.readFileSync(require.resolve("../src/senior-connector/background.js"),"utf8").split("function readVisibleChecks(){")[1].split("chrome.runtime.onMessage")[0];
 const icon={color:"rgb(12, 147, 72)"},a={id:"desverificar-dia-1-1-1234-2026-12-01",borderColor:icon.color,getClientRects:()=>[1],querySelector:()=>icon,closest:()=>({innerText:"01/12"})};
 const document={body:{innerText:"Exemplo A\nExemplo A\nCargo\nCadastro\n1234\nEscala\nDIAS APURADOS\nTodos (1)"},querySelectorAll:()=>[a]};
 const read=()=>vm.runInNewContext("(function(){"+js+")()",{document,getComputedStyle:v=>v});
 assert.equal(read().days[0].green,true);
 icon.color="rgb(170, 170, 170)";assert.equal(read(),null);
 a.id="verificar-dia-1-1-1234-2026-12-01";assert.equal(read().days[0].green,false);
 a.id="verificar-dia-1-1-1235-2026-12-01";assert.equal(read(),null);
});
test("sequência atravessa folga registrada, mas não uma lacuna de importação",()=>{
 const days=[p,{...p,work_date:"2026-12-02"},{...p,work_date:"2026-12-04"}];
 assert.equal(build({...data,days},()=>null).at(-1).kind,"Possível falta");
 days.push({...p,work_date:"2026-12-03",point_state:"FOLGA"});
 assert.match(build({...data,days},()=>null).at(-1).kind,/seguidas/);
});
