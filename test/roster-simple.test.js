const test=require('node:test'),assert=require('node:assert/strict');
const rules=require('../src/generated/roster-rules.cjs'),service=require('../src/services/roster-planning');
const date='2026-11-16';
const person=(id,extra={})=>({id:String(id),officialEmployeeId:'id-'+id,name:'Pessoa '+id,shift:'1º',officialShift:'1º Turno',code:'46',schedule:'06:00-10:00-11:00-15:00',role:id<=2?'LÍDER':'OPERADOR',coordinatorId:'a',coordinatorName:'Responsável A',active:true,included:false,off1:'',off2:'',note:'',...extra});
const fixture=()=>({employees:Array.from({length:6},(_,i)=>person(i+1)),overrides:[],history:[]});
test('simulação compõe jornada e duas folgas para cada carga sem gravar nem alterar dados oficiais',()=>{
 for(const hours of [40,42,44]){
  const before=fixture(),snapshot=structuredClone(before),result=rules.simpleRoster(before,hours,date);
  assert.equal(result.count,6);assert.equal(result.excluded.length,0);
  for(const employee of result.state.employees){assert.equal(rules.selectedJourney(employee,date).hours,hours);assert.equal(rules.weeklyStatus(employee,'Dom',date),'F');assert.equal(['Seg','Ter','Qua','Qui','Sex','Sab','Dom'].filter(day=>rules.weeklyStatus(employee,day,date)==='F').length,2);}
  assert.throws(()=>service.protect(result.state,before),/somente simulação/);assert.deepEqual(before,snapshot);
 }
});
test('simulação preserva folgas existentes, jornadas futuras, exceções e pessoas especiais',()=>{
 const before=fixture();before.employees[0]=rules.withWeeklyFolgas(before.employees[0],'Dom','Qui','2026-01-01',true);
 before.employees[1].journeys=[{hours:40,option:1,start:'07:00',breakAfter:240,breakMinutes:60,effectiveDate:'2027-01-01'}];
 before.employees.push(person(7,{role:'APRENDIZ',schedule:'14:00-18:00'}),person(8,{schedule:'A conferir'}));
 before.overrides=[{id:'1',date,status:'A',reason:'Ausência registrada'}];
 const result=rules.simpleRoster(before,42,date);
 assert.equal(result.count,6);assert.equal(result.excluded.length,2);
 assert.deepEqual(result.state.employees[0].restRules,before.employees[0].restRules);
 assert.deepEqual(result.state.employees[1].journeys.at(-1),before.employees[1].journeys[0]);
 assert.deepEqual(result.state.employees.slice(6),before.employees.slice(6));assert.deepEqual(result.state.overrides,before.overrides);
 assert.throws(()=>service.protect(result.state,before),/somente simulação/);
});
test('liderança sem cobertura gera avisos e mantém rascunho disponível',()=>{
 const before=fixture();for(const employee of before.employees)employee.role='OPERADOR';
 const result=rules.simpleRoster(before,40,date),alerts=rules.simpleRosterAlerts(result.state,result.ids,date);
 assert.ok(result.count>0);assert.ok(alerts.some(text=>/liderança/.test(text)));
 assert.throws(()=>service.protect(result.state,before),/somente simulação/);
});
test('cobertura de liderança desconta o intervalo e avalia o dia seguinte',()=>{
 const before=fixture();for(const employee of before.employees){employee.shift='3º';employee.schedule=employee.role==='LÍDER'?'20:00-00:00-01:00-06:00':'20:00-00:00-00:30-06:00';}
 const result=rules.simpleRoster(before,40,date),alerts=rules.simpleRosterAlerts(result.state,result.ids,date);
 assert.ok(result.state.employees.every(e=>rules.weeklyStatus(e,'Sab',date)==='F'));
 assert.ok(alerts.some(text=>/00:30–01:00/.test(text)));
});
test('sem elegíveis não sugere jornada ou folgas e data inválida é recusada',()=>{
 const before={employees:[person(1,{schedule:'Incompleto'})],overrides:[],history:[]};
 const result=rules.simpleRoster(before,40,date);assert.equal(result.count,0);assert.deepEqual(result.state,before);
 assert.throws(()=>rules.simpleRoster(before,40,'2026-02-30'),/data válida/);
});

test('cadastro sem coordenador ou cargo recebe horário e duas folgas com aviso, sem inventar vínculos',()=>{
 const before=fixture();for(const employee of before.employees){delete employee.coordinatorId;delete employee.coordinatorName;employee.role='';}
 const result=rules.simpleRoster(before,40,date);
 for(const employee of result.state.employees){assert.equal(rules.restRule(employee,date).included,true);assert.equal(rules.weeklyRestDays(employee,date).length,2);assert.equal(employee.coordinatorId,undefined);assert.equal(employee.role,'');}
 assert.ok(rules.simpleRosterAlerts(result.state,result.ids,date).some(a=>/não vinculado/.test(a)));
 assert.throws(()=>service.protect(result.state,before),/somente simulação/);
});
test('planejamento futuro não bloqueia sugestão anterior e mantém todas as regras e jornadas futuras',()=>{
 const before=fixture(),future='2026-12-31';
 before.employees=before.employees.map(employee=>({...rules.withWeeklyFolgas(employee,'Dom','Qui',future,true),journeys:[{hours:40,option:1,start:'06:00',breakAfter:240,breakMinutes:60,effectiveDate:future}]}));
 const snapshot=structuredClone(before),result=rules.simpleRoster(before,42,date);
 for(let i=0;i<before.employees.length;i++){
  const employee=result.state.employees[i];assert.equal(rules.restRule(employee,date).included,true);assert.equal(rules.weeklyRestDays(employee,date).length,2);
  assert.deepEqual(rules.restRule(employee,future),rules.restRule(before.employees[i],future));assert.deepEqual(rules.selectedJourney(employee,future),rules.selectedJourney(before.employees[i],future));
 }
 assert.deepEqual(before,snapshot);assert.throws(()=>service.protect(result.state,before),/somente simulação/);
});

test('3º turno usa a primeira semana completa após a vigência dos dois grupos aprovados',()=>{
 const before=fixture(),effective='2026-12-06';
 before.employees=before.employees.map((e,i)=>{
  const base=rules.withWeeklyFolgas({...e,shift:'3º',schedule:'22:00-00:00-01:00-06:00'},'Sab','Qua','2026-11-16',true);
  return rules.withWeeklyFolgas(base,'Sab',i<3?'Sex':'Dom',effective,true);
 });
 const snapshot=structuredClone(before);
 for(const hours of [40,42,44]){
  const p=rules.simpleRoster(before,hours,'2026-12-04');
  assert.equal(p.effectiveDate,'2026-12-07');assert.equal(p.requestedDate,'2026-12-04');
  const groups=p.state.employees.map(e=>rules.savedFixedGroup(e,p.effectiveDate));
  assert.deepEqual(groups,['A','A','A','B','B','B']);
  for(const e of p.state.employees){const ds=Array.from({length:7},(_,i)=>new Date(2026,11,7+i,12));assert.equal(ds.filter(d=>rules.status(e,d,p.state)==='F').length,2);}
 }
 assert.deepEqual(before,snapshot);
});
test('3º turno corrige pares antigos fora do padrão e inclui novatos em apenas dois grupos sem mudar os válidos',()=>{
 const before=fixture();before.employees=before.employees.map((e,i)=>({...e,shift:'3º',schedule:'22:00-00:00-01:00-06:00',included:i<4,off1:i<4?'Sab':'',off2:i===0?'Sex':i===1?'Dom':i<4?'Qua':''}));
 const snapshot=structuredClone(before),p=rules.simpleRoster(before,42,date);
 assert.equal(p.effectiveDate,date);
 const groups=p.state.employees.map(e=>rules.savedFixedGroup(e,date));
 assert.equal(groups[0],'A');assert.equal(groups[1],'B');
 assert.ok(groups.every(g=>g==='A'||g==='B'));assert.deepEqual(before,snapshot);
});

test('Reginaldo 1º e 2º turnos usam somente Sex/Dom e Sab/Dom, inclusive regras antigas futuras',()=>{
 const before=fixture();
 before.employees=Array.from({length:12},(_,i)=> {
  const e=person(i+1,{shift:i<6?'1º':'2º',coordinatorName:'REGINALDO FERREIRA DA SILVA',role:i%6<2?'LÍDER':'OPERADOR'});
  return rules.withWeeklyFolgas(rules.withWeeklyFolgas(e,'Dom',i%3===0?'Sab':'Seg','2026-01-01',true),'Dom','Seg','2026-12-31',true);
 });
 before.employees.push(person(13,{coordinatorName:'Outro coordenador',included:true,off1:'Dom',off2:'Seg'}));
 const snapshot=structuredClone(before),result=rules.simpleRoster(before,42,date);
 for(const e of result.state.employees.slice(0,12))for(const day of [date,'2026-12-31','2027-01-04']){
  assert.equal(rules.weeklyStatus(e,'Seg',day),'T');
  assert.ok(['Sex/Dom','Sab/Dom'].includes(rules.weeklyRestDays(e,day).join('/')));
 }
 assert.equal(rules.weeklyStatus(result.state.employees[12],'Seg',date),'F');
 assert.deepEqual(before,snapshot);
});

test('duplas de serviços gerais de Reginaldo têm folgas intercaladas fixas',()=>{
 const employees=['11297','7565','9090','6012'].map(id=>person(id,{shift:'Outros',coordinatorName:'REGINALDO FERREIRA DA SILVA',role:'AUX.SERVIÇOS GERAIS',included:true,off1:'Dom',off2:'Seg'}));
 const state={employees,overrides:[],history:[]},before=structuredClone(state);
 const r=rules.simpleRoster(state,42,date);
 for(const day of [date,'2026-12-31']){
  assert.deepEqual(r.state.employees.map(e=>rules.weeklyRestDays(e,day).join('/')),['Sex/Dom','Sab/Dom','Sex/Dom','Sab/Dom']);
 }
 assert.deepEqual(state,before);
});

test('3º turno distribui grupos pela função, preservando liderança, apoio, histórico e outros turnos',()=>{
 const roles=['CARREGADOR','CONFERENTE DE CARGA E DESCARGA','SEPARADOR','OP. DE EMPILHADEIRA II','LÍDER DE EXPEDIÇÃO','ASSISTENTE ADMINISTRATIVO'];
 const employees=roles.map((role,i)=>({...person(i+1,{shift:'3º',role,schedule:'22:00-00:00-01:00-06:00',included:true,off1:'Sab',off2:i<2?'Dom':'Sex'}),restRules:[{effectiveDate:'2026-01-01',off1:'Sab',off2:i<2?'Dom':'Sex',included:true,pattern:{}},{effectiveDate:'2026-12-31',off1:'Sab',off2:i<2?'Dom':'Sex',included:true,pattern:{}}]}));
 employees.push(person(7,{included:true,off1:'Dom',off2:'Qui'}));
 const before={employees,overrides:[],history:[]},snapshot=structuredClone(before);
 const p=rules.simpleRoster(before,42,date);
 for(const day of [date,'2026-12-31'])assert.deepEqual(p.state.employees.slice(0,6).map(e=>rules.savedFixedGroup(e,day)),['A','A','B','B','A','A']);
 assert.equal(rules.savedFixedGroup(p.state.employees[0],'2026-11-01'),'B');
 assert.equal(rules.weeklyStatus(p.state.employees[6],'Qui',date),'F');
 assert.deepEqual(before,snapshot);
});

test('lideranças operacionais do 3º turno são divididas entre A e B sem alterar apoio',()=>{
 const employees=Array.from({length:6},(_,i)=>person(i+1,{shift:'3º',role:i<4?'LÍDER DE EXPEDIÇÃO':'COORD. DE PREVENÇÃO DE PERDAS',schedule:'22:00-00:00-01:00-06:00',included:true,off1:'Sab',off2:'Sex'}));
 const before={employees,overrides:[],history:[]},snapshot=structuredClone(before);
 const p=rules.simpleRoster(before,42,date);
 const leaders=p.state.employees.slice(0,4);
 assert.equal(leaders.filter(e=>rules.savedFixedGroup(e,date)==='A').length,2);
 assert.equal(leaders.filter(e=>rules.savedFixedGroup(e,date)==='B').length,2);
 assert.ok(p.state.employees.slice(4).every(e=>rules.savedFixedGroup(e,date)==='A'));
 const repeated=rules.simpleRoster(p.state,42,date);
 assert.deepEqual(repeated.state.employees.map(e=>rules.savedFixedGroup(e,date)),p.state.employees.map(e=>rules.savedFixedGroup(e,date)));
 assert.deepEqual(before,snapshot);
});

test('Cirilo tem folgas próprias, inclusive exceções noturnas, sem mudar outros coordenadores',()=>{
 const employees=['9901','11187','2488','2631'].map((id,i)=>person(id,{coordinatorName:'CIRILO CAMPOS',shift:i<3?'3º':'1º',role:'ASSISTENTE ADMINISTRATIVO',included:true,off1:'Dom',off2:'Seg',schedule:i<3?'22:00-00:00-01:00-06:00':'06:00-10:00-11:00-15:00'}));
 const state={employees,overrides:[],history:[]},p=rules.simpleRoster(state,42,date);
 assert.deepEqual(p.state.employees.map(e=>rules.weeklyRestDays(e,date).join('/')),['Sex/Dom','Sex/Sab','Qui/Sab','Sex/Sab']);
 assert.ok(!rules.simpleRosterAlerts(p.state,p.ids,date).some(a=>a.includes('grupo fixo do 3º turno')));
});

test('Patrick do 1º turno de Reginaldo fica no grupo sexta e domingo',()=>{
 const e=person('6216',{name:'PATRICK DOS SANTOS DOMICIANO',shift:'1º',coordinatorName:'REGINALDO FERREIRA DA SILVA',included:true,off1:'Dom',off2:'Sab'});
 const original={employees:[e],overrides:[],history:[]};
 const p=rules.simpleRoster(original,42,date);
 assert.deepEqual(rules.weeklyRestDays(p.state.employees[0],date),['Sex','Dom']);
 assert.deepEqual(rules.weeklyRestDays(e,date),['Sab','Dom']);
});
