const test=require('node:test'),assert=require('node:assert/strict');
const rules=require('../src/generated/roster-rules.cjs');
const person=(id,extra={})=>({id:String(id),name:'Pessoa '+id,shift:'1º',code:'46',schedule:'06:00-12:00-13:00-15:24',role:'OPERADOR',active:true,included:true,off1:'Sab',off2:'Dom',note:'',coordinatorId:'coord-1',coordinatorName:'Equipe A',area:'Não definida',...extra});
const state=employees=>({employees,overrides:[],history:[]});
const week=Array.from({length:7},(_,i)=>new Date('2026-12-'+(21+i)+'T12:00:00'));
test('reclassificar área não modifica cobertura ou gera alerta de perda de liderança',()=>{
 const before=state([person(1,{leader:true,role:'LÍDER'}),person(2),person(3,{shift:'2º',schedule:'14:00-18:00-19:00-23:24'}),person(4,{shift:'3º',schedule:'20:36-00:00-01:00-06:00'}),person(5,{shift:'Outros',area:'Comercial',schedule:'08:00-12:00-13:00-17:24',leader:true})]);
 const after=state(before.employees.map(e=>({...e,area:'ADM'})));
 const sections=rules.leadershipSections(before.employees);
 assert.deepEqual(sections,rules.leadershipSections(after.employees));
 for(const {key} of sections)assert.deepEqual(rules.leaderCoverage(before,week,key),rules.leaderCoverage(after,week,key));
 assert.deepEqual(rules.newlyUncovered(before,after,week),[]);
 assert.equal(rules.sectionOf(after.employees[0]),'ADM');
});
test('coordenação identifica todos os turnos pelo vínculo e não pelo setor',()=>{
 const employees=[person(1),person(2,{shift:'2º',area:'ADM'}),person(3,{shift:'3º',area:'ADM'}),person(4,{shift:'Outros',area:'Comercial'}),person(5,{coordinatorId:'coord-2',coordinatorName:'Equipe A'}),person(6,{planningCoordinator:{id:'coord-3',name:'Equipe B'}})];
 assert.deepEqual(rules.leadershipTeam(employees,'coord:coord-1').map(e=>e.id),['1','2','3','4']);
 assert.deepEqual(rules.leadershipTeam(employees,'coord:coord-2').map(e=>e.id),['5']);
 assert.equal(rules.leadershipSectionFor(employees[5]),'coord:coord-3');
 assert.deepEqual(rules.leadershipTeam(employees,'coord:coord-3').map(e=>e.id),['6']);
 assert.deepEqual(rules.leadershipTeam(employees,'1º turno').map(e=>e.id),['1','5','6']);
});
test('alerta permanece quando líder deixa de cobrir o horário de trabalho',()=>{
 const before=state([person(1,{leader:true}),person(2,{area:'ADM'})]);
 const after=state(before.employees.map(e=>e.id==='1'?{...e,leader:false}:e));
 assert.equal(rules.leaderCoverage(before,week,'1º turno')[0].gapMinutes,0);
 assert.ok(rules.leaderCoverage(after,week,'1º turno')[0].gapMinutes>0);
 assert.ok(rules.newlyUncovered(before,after,week).some(x=>x.startsWith('1º turno em')));
 assert.ok(rules.newlyUncovered(before,after,week).some(x=>x.startsWith('Coordenação: Equipe A em')));
});
test('coordenador diurno não representa automaticamente cobertura noturna',()=>{
 const s=state([person(1,{shift:'Outros',area:'ADM',leader:true,leadershipLevel:'Coordenador',schedule:'08:00-12:00-13:00-17:24'}),person(2,{shift:'3º',area:'ADM',schedule:'20:36-00:00-01:00-06:00'})]);
 const row=rules.leaderCoverage(s,[week[2]],'coord:coord-1')[0];
 assert.equal(row.checked,true);assert.ok(row.gapMinutes>0);assert.match(row.gapText,/20:36–24:00/);
});
test('cobertura operacional inclui ADM, mas não liderança de turno diferente',()=>{
 const s=state([person(1,{leader:true,area:'Não definida'}),person(2,{area:'ADM'}),person(3,{shift:'2º',leader:true,area:'ADM',schedule:'14:00-18:00-19:00-23:24'})]);
 const row=rules.leaderCoverage(s,[week[0]],'1º turno')[0];
 assert.equal(row.workers,2);assert.equal(row.leaders,1);assert.equal(row.gapMinutes,0);
});
