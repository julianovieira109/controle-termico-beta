const test=require('node:test');
const assert=require('node:assert/strict');
const {applyFixedGroupDraft,weeklyRestDays}=require('../src/generated/roster-rules.cjs');
const e=(id,shift='3º')=>({id,name:id,active:true,shift,schedule:'22:00 00:00 01:00 06:00',included:true,off1:'Sab',off2:'Qua',restRules:[{effectiveDate:'2026-11-16',included:true,off1:'Sab',off2:'Qua',pattern:{}},{effectiveDate:'2026-12-31',included:true,off1:'Sab',off2:'Qua',pattern:{}}]});
test('aplicação preserva histórico, jornada e outros turnos; alinha regra futura duplicada',()=>{
 const employees=[e('1'),e('2'),e('3','1º')],state={employees,history:[],overrides:[]};
 const next=applyFixedGroupDraft(state,['1','2'],'2026-12-06',{'1':'A','2':'B'});
 assert.equal(next.count,2);
 assert.deepEqual(weeklyRestDays(next.state.employees[0],'2026-12-05'),['Qua','Sab']);
 assert.deepEqual(weeklyRestDays(next.state.employees[0],'2026-12-06'),['Sex','Sab']);
 assert.deepEqual(weeklyRestDays(next.state.employees[1],'2027-01-01'),['Sab','Dom']);
 assert.equal(next.state.employees[0].schedule,employees[0].schedule);
 assert.equal(next.state.employees[2],employees[2]);
 assert.equal(state.employees[0].off2,'Qua');
});
test('não aplica se faltarem grupos ou existir regra futura distinta',()=>{
 const state={employees:[e('1'),e('2')],history:[],overrides:[]};
 assert.throws(()=>applyFixedGroupDraft(state,['1','2'],'2026-12-06',{'1':'A'}),/Defina os grupos/);
 const changed={...state,employees:[{...e('1'),restRules:[e('1').restRules[0],{...e('1').restRules[1],off2:'Dom'}]},e('2')]};
 assert.throws(()=>applyFixedGroupDraft(changed,['1','2'],'2026-12-06',{'1':'A','2':'B'}),/regra futura diferente/);
});
