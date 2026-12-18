const {test}=require('node:test');
const assert=require('node:assert/strict');
const service=require('../src/services/roster-planning');
const rules=require('../src/generated/roster-rules.cjs');
function official(extra={}){return {id:'employee-a',registration:'000011447',full_name:'ALICE DE TESTE',status:'ATIVO',admission_date:'2026-01-01',termination_date:null,updated_at:'2026-11-13T12:00:00Z',job_title:'OPERADOR',shift_name:'1º Turno',shift_senior_code:'0046',shift_description:'08:00-12:00-13:00-17:00',...extra};}
function source(extra={}){return {id:'11447',name:'ALICE DE TESTE',code:'9999',schedule:'06:00-10:00-11:00-15:00',shift:'1º',included:true,off1:'Dom',off2:'Seg',note:'Origem conferida',active:true,role:'Cargo antigo',journeys:[{hours:40,option:1,start:'06:00',breakAfter:240,breakMinutes:60,effectiveDate:'2026-11-01'}],...extra};}
const scope={companyId:'company-a',branchId:'branch-a'};
test('leitura não inventa planejamento nem aplica listas históricas',()=>{
 const result=service.project([official()]);assert.equal(result.state.employees[0].included,false);assert.equal(result.state.employees[0].off1,'');assert.equal(result.state.employees[0].area,'Não definida');assert.equal(result.state.employees[0].fixedWednesday,false);
 assert.equal(rules.status(result.state.employees[0],new Date('2026-11-13T12:00:00'),result.state),'REV');assert.deepEqual(result.state.history,[]);
});
test('migração preserva cadastro oficial e importa somente planejamento',()=>{
 const backup={state:{employees:[source()],overrides:[{id:'11447',date:'2026-11-13',status:'A',reason:'Planejado'}],history:[{at:'2026-11-01',action:'Histórico original'}],appliedImports:['source-1']}};
 const preview=service.previewImport(backup,[official()],{},scope);const payload=service.applyImport(preview,[official()],{},false);
 const employee=payload.state.employees[0];assert.equal(employee.name,official().full_name);assert.equal(employee.role,'OPERADOR');assert.equal(employee.schedule,official().shift_description);assert.equal(employee.officialEmployeeId,'employee-a');assert.equal(employee.journeys,undefined);assert.equal(employee.off1,'Dom');assert.equal(payload.state.overrides.length,1);assert.equal(payload.state.history[0].action,'Histórico original');assert.deepEqual(payload.state.appliedImports,['source-1']);
});
test('não localizados, nomes divergentes e matrículas ambíguas não são vinculados',()=>{
 const backup={employees:[source(),source({id:'999',name:'OUTRO'})],overrides:[],history:[]};
 const preview=service.previewImport(backup,[official({full_name:'NOME DIFERENTE'})],{},scope);assert.equal(preview.summary.matched,0);assert.equal(preview.summary.pending,2);
 const ambiguous=service.project([official(),official({id:'employee-b',registration:'11447',full_name:'OUTRO'})]);assert.equal(ambiguous.state.employees.length,0);assert.equal(ambiguous.pending.length,2);
 assert.throws(()=>service.previewImport({...backup,scope:{companyId:'other',branchId:'other'}},[official()],{},scope),/outra empresa/);
});
test('pendências são preservadas integralmente e aplicação parcial exige escolha explícita',()=>{
 const missing=source({id:'999',name:'SEM CADASTRO'}),backup={employees:[source(),missing],overrides:[],history:[]};
 const preview=service.previewImport(backup,[official()],{},scope);
 assert.throws(()=>service.applyImport(preview,[official()],{},false),/autorize explicitamente/);
 const result=service.applyImport(preview,[official()],{},true);assert.equal(result.pending[0].source.name,'SEM CADASTRO');assert.equal(result.state.employees.length,1);
 assert.throws(()=>service.previewImport(backup,[official()],result,scope),/já foi aplicado/);
});
test('readmissão ou reaproveitamento de matrícula não transfere planejamento do UUID anterior',()=>{
 const previous=service.applyImport(service.previewImport({employees:[source()],overrides:[{id:'11447',date:'2026-11-13',status:'A',reason:'Origem'}],history:[]},[official()],{},scope),[official()],{},false);
 const result=service.project([official({id:'employee-new'})],previous);assert.equal(result.state.employees[0].included,false);assert.equal(result.state.overrides.length,0);assert.equal(result.detached.length,1);
 const saved=service.serialize(result.state,previous,result);assert.equal(saved.detached[0].employee.officialEmployeeId,'employee-a');assert.equal(saved.detached[0].overrides.length,1);
 const restored=service.project([official()],saved);assert.equal(restored.state.employees[0].included,true);assert.equal(restored.state.overrides.length,1);
});
test('alterar somente matrícula do mesmo UUID preserva exceções e descarta jornadas simuladas',()=>{
 const saved=service.applyImport(service.previewImport({employees:[source()],overrides:[{id:'11447',date:'2026-11-13',status:'F',reason:'Origem'}],history:[]},[official()],{},scope),[official()],{},false);
 const next=service.project([official({registration:'000099999'})],saved);assert.equal(next.state.employees[0].id,'99999');assert.equal(next.state.overrides[0].id,'99999');assert.deepEqual(next.state.employees[0].journeys,saved.state.employees[0].journeys);
});
test('PUT rejeita alteração de campos oficiais e ausência recorrente nova',()=>{
 const current=service.project([official()]).state;
 for(const [key,value] of [['name','OUTRO'],['active',false],['role','CARGO'],['schedule','00:00'],['officialEmployeeId','other'],['fixedWednesday',true]]){
  const next=structuredClone(current);next.employees[0][key]=value;assert.throws(()=>service.protect(next,current),/somente leitura/);
 }
 const invalid=structuredClone(current);invalid.employees[0].weeklyPattern={Ter:'A'};assert.throws(()=>service.protect(invalid,current),/Ausências novas/);
 const dated=structuredClone(current);dated.overrides=[{id:'11447',date:'2026-11-13',status:'A',reason:'Ausência planejada por data'}];assert.equal(service.protect(dated,current).overrides.length,1);
});
test('regra futura mantém o passado e as exceções por data',()=>{
 const employee=source({officialEmployeeId:'employee-a'});const state={employees:[employee],overrides:[{id:'11447',date:'2026-12-07',status:'A',reason:'Exceção preservada'}],history:[]};
 const next={...state,employees:[rules.withWeeklyFolgas(employee,'Dom','Ter','2026-12-01')]};
 assert.equal(rules.status(next.employees[0],new Date('2026-11-23T12:00:00'),next),'F');assert.equal(rules.status(next.employees[0],new Date('2026-12-08T12:00:00'),next),'F');assert.equal(rules.status(next.employees[0],new Date('2026-12-07T12:00:00'),next),'A');
 assert.throws(()=>rules.withWeeklyFolgas(employee,'Dom','Dom','2026-12-01'));
});
test('quarta fixa só é aplicada ao vínculo explicitamente migrado',()=>{
 const ordinary=service.project([official({registration:'11077'})]).state.employees[0];assert.equal(ordinary.fixedWednesday,false);
 const row=official({registration:'11077',full_name:'ELIZABETY DE TESTE'}),backup={employees:[source({id:'11077',name:'ELIZABETY DE TESTE',area:'Comercial'})],overrides:[],history:[]};
 const payload=service.applyImport(service.previewImport(backup,[row],{},scope),[row],{},false);const employee=payload.state.employees[0];
 assert.equal(employee.fixedWednesday,true);assert.equal(employee.area,'Comercial');assert.equal(rules.status(employee,new Date('2026-11-18T12:00:00'),payload.state),'F');
});
test('jornadas 44/42/40 e passagem da meia-noite mantêm horas de relógio',()=>{
 for(const hours of [44,42,40]){const journey={hours,option:1,start:'22:00',breakAfter:120,breakMinutes:60,effectiveDate:'2026-11-01'};assert.equal(rules.isJourney(journey),true);const result=rules.journeyTimes(journey);assert.equal(result.daily,hours*12);assert.ok(result.points.at(-1)>=1440);assert.match(result.labels.at(-1),/^\d{2}:\d{2}$/);}
 const week=rules.displayedCalendarDays('2026-11','week','2026-11-13');assert.equal(week.length,7);
});
test('classifica Comercial pelo turno oficial e protege coordenador/turno de referência',()=>{
 const employee=service.project([official({shift_name:'1º Turno Comercial',coordinator_id:'coordinator-a',coordinator_name:'Coordenador A',coordinator_source:'TURNO'})]).state.employees[0];
 assert.equal(employee.area,'Comercial');assert.equal(employee.shift,'Outros');assert.equal(employee.coordinatorName,'Coordenador A');
 const before={employees:[employee],overrides:[],history:[]};
 for(const key of ['officialShift','coordinatorId','coordinatorName','coordinatorSource']){const forged=structuredClone(before);forged.employees[0][key]='alterado';assert.throws(()=>service.protect(forged,before),/somente leitura/);}
 assert.notEqual(service.officialVersion([official({coordinator_id:'a'})]),service.officialVersion([official({coordinator_id:'b'})]));
});
test('separa equipes por turno, coordenador e grupo de folgas sem mesclar responsáveis',()=>{
 const first=source({coordinatorId:'a',coordinatorName:'Coordenador A'}),second=source({id:'99',name:'BOB',coordinatorId:'b',coordinatorName:'Coordenador B'}),third=source({id:'98',name:'CAROL'});
 const grouped=rules.groupRoster([first,second,third],'2026-11-13');assert.equal(grouped.length,1);assert.equal(grouped[0].groups.length,3);assert.equal(new Set(grouped[0].groups.map(g=>g.coordinatorName)).size,3);
 assert.equal(rules.sectionOf(source({area:'ADM'})),'ADM');
});
test('proposta usa a referência real da Senior, incluindo a escala 0056 às 22h',()=>{
 const employee=source({code:'56',schedule:'22:00-00:00-01:00-06:00',shift:'3º',officialShift:'3º Turno',role:'OPERADOR'});
 const ref=rules.referenceSchedule(employee);assert.equal(ref.start,'22:00');assert.equal(ref.breakAfter,120);assert.equal(ref.breakMinutes,60);assert.equal(ref.daily,420);assert.equal(ref.nightReduced,true);assert.equal(ref.nightExtension,true);assert.ok(ref.creditedDaily>479&&ref.creditedDaily<481);
 const proposal=rules.referenceProposal(employee,40,'2026-12-01');assert.equal(proposal.start,'22:00');assert.equal(proposal.nightReduced,true);assert.equal(proposal.nightExtension,true);assert.equal(rules.journeyTimes(proposal).labels[3],'06:00');assert.equal(employee.schedule,'22:00-00:00-01:00-06:00');
 assert.equal(rules.referenceProposal(source({schedule:'06:00-12:00-13:00-14:20'}),44,'2026-12-01').breakAfter,360);
 assert.equal(rules.referenceProposal(source({schedule:'08:00-12PRE13:30PRE18:00'}),40,'2026-12-01'),undefined);
 assert.equal(rules.referenceProposal(source({schedule:'14:00-18:00',role:'APRENDIZ'}),40,'2026-12-01'),undefined);
 assert.equal(rules.specialSchedule(source({schedule:'08:00-12:00-12:15-14:15'})),true);
});
test('projeção substitui a referência antiga 20h pela escala 0056 atual da Senior antes de nova sugestão',()=>{
 const stored={state:{employees:[source({officialEmployeeId:'employee-a',code:'56',schedule:'20:00-00:00-01:00-06:00',shift:'3º',officialShift:'3º Turno',journeys:[{hours:40,option:1,start:'20:00',breakAfter:240,breakMinutes:60,effectiveDate:'2026-11-16'}]})],overrides:[],history:[]}};
 const projected=service.project([official({shift_name:'3º Turno',shift_senior_code:'0056',shift_description:'22:00-00:00-01:00-06:00'})],stored);
 const employee=projected.state.employees[0];
 assert.equal(employee.code,'0056');
 assert.equal(employee.schedule,'22:00-00:00-01:00-06:00');
 assert.deepEqual(employee.journeys,stored.state.employees[0].journeys);
 const proposal=rules.referenceProposal(employee,40,'2026-11-23');
 assert.equal(proposal.start,'22:00');
 assert.equal(rules.journeyTimes(proposal).labels[3],'06:00');
});
test('regra nova de 5x2 exige duas folgas, preserva legado e permite exceção por data',()=>{
 const before={employees:[source({officialEmployeeId:'employee-a'})],overrides:[],history:[]};
 const three=structuredClone(before);three.employees[0].weeklyPattern={Sex:'F'};assert.throws(()=>service.protect(three,before),/duas folgas semanais/);
 const one=structuredClone(before);one.employees[0].weeklyPattern={Seg:'T'};assert.throws(()=>service.protect(one,before),/duas folgas semanais/);
 const legacy=structuredClone(three);assert.doesNotThrow(()=>service.protect(legacy,legacy));
 const dated=structuredClone(before);dated.overrides=[{id:'11447',date:'2026-11-13',status:'F',reason:'Exceção desta data'}];assert.equal(service.protect(dated,before).overrides.length,1);
});

test('Michael é vinculado ao Cirilo somente no planejamento da Transzilog',()=>{
 const unit={branch_id:'ef8b6680-9c2b-4141-b729-fc90a2f52db9',company_id:'fb51c8d5-2b29-4ffb-81a1-e1f70247172a'};
 const m=official({...unit,id:'michael',registration:'2488',full_name:'MICHAEL LIMA DE SOUZA',shift_name:'3° Turno',coordinator_id:'thiago',coordinator_name:'THIAGO COSTA GOMES'});
 const c=official({...unit,id:'apoio',registration:'9901',full_name:'WELCRE RODRIGUES DE MIRANDA',coordinator_id:'cirilo',coordinator_name:'CIRILO CAMPOS'});
 const result=service.project([m,c]).state.employees.find(e=>e.id==='2488');
 assert.equal(result.coordinatorId,'cirilo');
 assert.equal(result.coordinatorName,'CIRILO CAMPOS');
 assert.equal(result.coordinatorSource,'PLANEJAMENTO_5X2');
 assert.equal(m.coordinator_id,'thiago');
 assert.equal(service.project([{...m,branch_id:'other'},c]).state.employees.find(e=>e.id==='2488').coordinatorId,'thiago');
});

test('ajuste manual persiste jornada planejada sem alterar folgas ou horário oficial',()=>{
 const original=service.project([official()],{}).state;
 const revised=structuredClone(original);
 revised.employees[0].journeys=[{hours:42,option:1,start:'20:36',breakAfter:204,breakMinutes:60,effectiveDate:'2026-12-17'}];
 assert.throws(()=>service.protect(revised,original),/somente simulação/);
 const saved=service.protect(revised,original,{allowPlannedJourneys:true});
 const reopened=service.project([official()],{state:saved}).state;
 assert.deepEqual(reopened.employees[0],{...original.employees[0],journeys:revised.employees[0].journeys});
 revised.employees[0].schedule='horário oficial alterado';
 assert.throws(()=>service.protect(revised,original,{allowPlannedJourneys:true}),/somente leitura/);
});

test('trocar folga recorrente grava o par e substitui somente a exceção da data editada',()=>{
 const base=service.project([official()],{state:{
  employees:[source({officialEmployeeId:'employee-a',journeys:undefined})],history:[],overrides:[
   {id:'11447',date:'2026-12-18',status:'T',reason:'Exceção substituída'},
   {id:'11447',date:'2026-12-25',status:'A',reason:'Exceção futura'}
  ]
 }}).state;
 const request={id:'11447',date:'2026-12-18',status:'F',reason:'Ajuste da folga'};
 const next=rules.applyWeeklyMark(base,request,'Sex','Sab');
 const saved=service.protect(next,base);
 const reopened=service.project([official()],{state:saved}).state;
 const employee=reopened.employees[0];
 const mark=date=>rules.status(employee,new Date(date+'T12:00:00'),reopened);
 assert.equal(mark('2026-12-11'),'T');
 assert.equal(mark('2026-12-18'),'F');
 assert.equal(mark('2026-12-19'),'F');
 assert.equal(mark('2026-12-20'),'T');
 assert.equal(mark('2026-12-25'),'A');
 assert.equal(mark('2027-01-01'),'F');
 assert.throws(()=>rules.applyWeeklyMark(base,request,'Sab','Dom'),/compatíveis/);
});
