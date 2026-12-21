const {test}=require('node:test');
const assert=require('node:assert/strict');
const rules=require('../src/generated/roster-rules.cjs');
const employee={id:'1',name:'Colaborador teste',code:'46',schedule:'06:00-11:00-12:00-14:20',shift:'1º',included:true,off1:'Dom',off2:'Seg',note:'',active:true,restRules:[{effectiveDate:'2026-11-16',off1:'Dom',off2:'Seg',included:true,pattern:{}},{effectiveDate:'2026-12-31',off1:'Dom',off2:'Seg',included:true,pattern:{}}]};
test('mudança manual preserva passado e permanece após virada do ano',()=>{
 const next=rules.withPersistentWeeklyFolgas(employee,'Dom','Sab','2026-12-21',true);
 assert.deepEqual(rules.weeklyRestDays(next,'2026-12-20'),['Seg','Dom']);
 for(const date of ['2026-12-21','2026-12-31','2027-01-04','2027-12-31'])assert.deepEqual(rules.weeklyRestDays(next,date),['Sab','Dom']);
 assert.deepEqual(next.restRules.map(r=>r.effectiveDate),['2026-11-16','2026-12-21']);
 assert.equal(employee.restRules.length,2);
});
test('reafirma a regra vigente e preserva exceções pontuais e novas alterações',()=>{
 const state={employees:[employee],overrides:[{id:'1',date:'2027-01-03',status:'A',reason:'Exceção por data'}],history:[]};
 const changed=rules.applyWeeklyMark(state,{id:'1',date:'2026-12-25',status:'F',reason:'Padrão semanal'},'Dom','Sex');
 assert.deepEqual(rules.weeklyRestDays(changed.employees[0],'2027-01-04'),['Sex','Dom']);
 assert.deepEqual(changed.overrides,state.overrides);
 assert.equal(rules.status(changed.employees[0],new Date('2027-01-03T12:00:00'),changed),'A');
 const next=rules.withPersistentWeeklyFolgas(changed.employees[0],'Dom','Sab','2027-02-01',true);
 assert.deepEqual(rules.weeklyRestDays(next,'2027-01-31'),['Sex','Dom']);
 assert.deepEqual(rules.weeklyRestDays(next,'2027-02-01'),['Sab','Dom']);
});
test('preserva futuras mudanças de inclusão, sem recuperar folgas antigas',()=>{
 const source={...employee,restRules:[...employee.restRules,{effectiveDate:'2027-02-01',off1:'',off2:'',included:false,pattern:{}},{effectiveDate:'2027-03-01',off1:'Dom',off2:'Seg',included:true,pattern:{}}]};
 const next=rules.withPersistentWeeklyFolgas(source,'Dom','Sex','2026-12-21',true);
 assert.equal(rules.restRule(next,'2027-02-01').included,false);
 assert.equal(rules.restRule(next,'2027-03-01').included,true);
 assert.deepEqual(rules.weeklyRestDays(next,'2027-03-01'),['Sex','Dom']);
});
