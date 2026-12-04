const test=require('node:test');
const assert=require('node:assert/strict');
const {suggestPendingRest,weeklyRestDays}=require('../src/generated/roster-rules.cjs');
const date='2026-12-06';
const e=(id,role='CARREGADOR',off2='',shift='3º',coord='thiago')=>({id,name:id,role,shift,coordinatorId:coord,coordinatorName:coord,code:'56',schedule:'22:00 00:00 01:00 06:00',active:true,included:!!off2,off1:off2?(shift==='3º'?'Sab':'Dom'):'',off2,note:''});
const state=employees=>({employees,overrides:[],history:[]});
test('novos colaboradores recebem sugestões equilibradas por função sem movimentar grupos definidos',()=>{
 const a=e('1','CARREGADOR','Sex'),b=e('2','CARREGADOR','Sex'),c=e('3','CARREGADOR','Dom'),d=e('4'),f=e('5','CONFERENTE');
 const s=state([a,b,c,d,f]),r=suggestPendingRest(s,date);
 assert.equal(r.suggestions.length,2);
 assert.equal(r.suggestions.find(x=>x.id==='4').off2,'Dom');
 assert.equal(r.state.employees[0],a);
 assert.equal(r.state.employees[1],b);
 assert.equal(r.state.employees[2],c);
 assert.equal(s.employees[3].included,false);
 assert.deepEqual(weeklyRestDays(r.state.employees[3],date),['Sab','Dom']);
});
test('preserva turnos, coordenação, afastamentos de aviso e casos sem dados',()=>{
 const s=state([e('1','CARREGADOR','Sex'),e('2','CARREGADOR','','1º','reginaldo'),{...e('3'),notice:{workUntil:'2026-12-01'}},{...e('4'),coordinatorId:''},{...e('5'),restRules:[{effectiveDate:'2026-12-31',off1:'Sab',off2:'Dom',included:true,pattern:{}}]}]);
 const r=suggestPendingRest(s,date);
 assert.equal(r.suggestions.length,0);
 assert.deepEqual(r.blocked.map(x=>x.id).sort(),['2','4','5']);
});
test('novas sugestões preservam folgas antigas de outros dias e avisam sobre incompatibilidade do 3º turno',()=>{
 const old=e('1','CARREGADOR','Qua'),s=state([old,e('2')]);
 const r=suggestPendingRest(s,date);
 assert.equal(r.state.employees[0],old);
 assert.equal(r.suggestions.length,1);
 assert.ok(r.warnings.length);
});
