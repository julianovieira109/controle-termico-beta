const test=require('node:test');
const assert=require('node:assert/strict');
const {repairTransitionRest,transitionRestNotices,issues}=require('../src/generated/roster-rules.cjs');
const week=Array.from({length:7},(_,i)=>new Date(Date.UTC(2026,10,30+i,12)));
const employee=(id,role,old='Dom',now='Sex')=>({id,name:id,role,code:'56',schedule:'22:00 00:00 01:00 06:00',shift:'3º',coordinatorId:'thiago',active:true,included:true,off1:'Sab',off2:old,note:'',restRules:[{effectiveDate:'2026-11-01',included:true,off1:'Sab',off2:old,pattern:{}},{effectiveDate:'2026-12-06',included:true,off1:'Sab',off2:now,pattern:{}}]});
const state=employees=>({employees,history:[],overrides:[]});
test('três folgas geradas pela mudança de vigência são informativas',()=>{
 const e=employee('1','CARREGADOR','Seg','Dom'),s=state([e]);
 assert.equal(transitionRestNotices(e,week,s).length,1);
 assert.ok(!issues(e,week,s).some(x=>x.startsWith('Revisar folgas na semana')));
});
test('déficit não é ocultado e recebe folga excepcional somente com cobertura',()=>{
 const target=employee('1','CONFERENTE DE CARGA E DESCARGA');
 const roles=['CARREGADOR','CONFERENTE DE CARGA E DESCARGA','SEPARADOR','OP. DE EMPILHADEIRA II','LIDER DE EXPEDICAO'];
 const team=roles.map((r,i)=>employee(String(i+2),r,'Sex','Sex'));
 const s=state([target,...team]);
 assert.ok(issues(target,week,s).some(x=>x.startsWith('Revisar folgas na semana')));
 const r=repairTransitionRest(s,'2026-12-04');
 assert.equal(r.added.length,1);
 assert.equal(r.added[0].date,'2026-12-06');
 assert.equal(r.added[0].id,'1');
 assert.deepEqual(r.state.employees,s.employees);
 assert.equal(repairTransitionRest(r.state,'2026-12-04').added.length,0);
 const without=state([target,...team.filter(e=>!e.role.startsWith('CONFERENTE'))]);
 assert.equal(repairTransitionRest(without,'2026-12-04').added.length,0);
});
test('não mexe em dias passados nem em exceções manuais',()=>{
 const e=employee('1','SEPARADOR'),s=state([e]);
 assert.equal(repairTransitionRest(s,'2026-12-06').added.length,0);
 assert.equal(repairTransitionRest({...s,overrides:[{id:'1',date:'2026-12-06',status:'T',reason:'manual'}]},'2026-12-04').added.length,0);
});
