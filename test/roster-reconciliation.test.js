const test=require('node:test');
const assert=require('node:assert/strict');
const {reconcile}=require('../src/services/roster-reconciliation');
const rules=require('../src/generated/roster-rules.cjs');
const scope={branchId:'ef8b6680-9c2b-4141-b729-fc90a2f52db9',companyId:'fb51c8d5-2b29-4ffb-81a1-e1f70247172a'};
const e=(id,off2='',extra={})=>({id,officialEmployeeId:'official-'+id,name:'Teste '+id,role:'CARREGADOR',shift:'3º',coordinatorId:'thiago',code:'0056',schedule:'22:00 00:00 01:00 06:00',active:true,included:!!off2,off1:off2?'Sab':'',off2,note:'Cadastro antigo',...extra});
const state=employees=>({employees,overrides:[],history:[]});
test('recupera grupos conhecidos em base parcial e versionada, incluindo cadastro antigo sem folga',()=>{
 const s=state([e('8543'),e('11859'),e('999'),e('9545','Sex')]);
 const r=reconcile(s,{state:s,fixedGroupsDec2026:{count:55}},scope,'2026-12-04');
 assert.equal(r.reviewedAssigned,3);
 assert.equal(rules.savedFixedGroup(r.state.employees[0],'2026-12-06'),'A');
 assert.equal(rules.savedFixedGroup(r.state.employees[1],'2026-12-06'),'B');
 assert.ok(rules.savedFixedGroup(r.state.employees[2],'2026-12-06'));
 assert.equal(r.state.employees[3],s.employees[3]);
 assert.equal(rules.restRule(r.state.employees[0],'2026-12-05').included,false);
 const again=reconcile(r.state,{state:r.state},scope,'2026-12-04');
 assert.equal(again.reviewedAssigned+again.assigned,0);
});
test('preserva aviso encerrado, exceção futura e regra futura deliberada',()=>{
 const s=state([e('8543','',{notice:{workUntil:'2026-11-29'}}),e('11859'),e('999','',{restRules:[{effectiveDate:'2026-12-31',off1:'Sab',off2:'Dom',included:true,pattern:{}}]})]);
 s.overrides=[{id:'11859',date:'2026-12-07',status:'A',reason:'Exceção'}];
 const r=reconcile(s,{state:s},scope,'2026-12-04');
 assert.equal(r.reviewedAssigned+r.assigned,0);
 assert.deepEqual(r.state,s);
 assert.ok(r.warnings.some(x=>x.includes('Teste 11859')));
});

test('vigência futura distingue grupo já gravado de situação histórica sem ocultar datas',()=>{
 const s=state([e('8543'),e('11859'),e('999','Sex')]);
 const r=reconcile(s,{state:s},scope,'2026-12-04');
 const t=rules.nightGroupTransition(r.state.employees,'2026-12-04');
 assert.deepEqual(t,{date:'2026-12-06',outside:2,scheduled:2,total:3,a:2,b:1,pending:0});
 assert.equal(rules.nightGroupTransition(r.state.employees,'2026-12-07'),null);
});
