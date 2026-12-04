const test=require('node:test');
const assert=require('node:assert/strict');
const {operationalRole,savedFixedGroup,groupSummary,suggestUnassigned,operationalCoverage,defaultMinima}=require('../src/generated/roster-rules.cjs');
const date='2026-12-04';
const employee=(id,role,off2='Sex',schedule='22:00 00:00 01:00 06:00')=>({id,name:id,role,shift:'3º',schedule,active:true,included:true,off1:'Sab',off2});
const roles=['CARREGADOR','CONFERENTE DE CARGA E DESCARGA','SEPARADOR','OP. DE EMPILHADEIRA II','LIDER DE EXPEDICAO'];
const state=employees=>({employees,overrides:[],history:[]});
test('dimensionamento distingue liderança operacional de prevenção de perdas',()=>{
 assert.equal(operationalRole(employee('a','COORD. DE PREVENCAO DE PERDAS')),'Apoio');
 assert.equal(operationalRole(employee('a','LIDER DE EXPEDICAO')),'Liderança');
 assert.equal(operationalRole(employee('a','OP. DE EMPILHADEIRA II')),'Empilhadeira');
});
test('grupos fixos preservam folgas e sugestão aloca somente pendentes',()=>{
 const team=[employee('a','CARREGADOR'),employee('b','CARREGADOR','Dom'),{...employee('c','CARREGADOR'),included:false}];
 assert.equal(savedFixedGroup(team[0],date),'A');
 assert.equal(savedFixedGroup(team[1],date),'B');
 const draft=suggestUnassigned(team,date,{},defaultMinima);
 assert.equal(Object.keys(draft).length,1);
 assert.ok(['A','B'].includes(draft.c));
 assert.equal(groupSummary(team,date,draft,defaultMinima)[0].pending,0);
});
test('sexta B, sábado fechado, domingo A; cobre jornada após meia-noite',()=>{
 const team=roles.flatMap((role,i)=>[employee('a'+i,role),employee('b'+i,role,'Dom')]);
 const rows=operationalCoverage(state(team),team,date,defaultMinima,{},true);
 assert.equal(rows[0].adequate,true);
 assert.equal(rows[0].present,5);
 assert.equal(rows[1].closed,true);
 assert.equal(rows[1].present,0);
 assert.equal(rows[2].adequate,true);
 const missing=team.filter(e=>e.id!=='b3');
 const r=operationalCoverage(state(missing),missing,date,defaultMinima,{},true)[0];
 assert.equal(r.adequate,false);
 assert.ok(r.gaps.some(g=>g.role==='Empilhadeira'&&g.from>=1440));
});
test('intervalo sem conferente invalida cobertura simultânea mesmo com quadro diário completo',()=>{
 const team=roles.map((r,i)=>employee('b'+i,r,'Dom',i===1?'22:00 23:00 00:00 06:00':undefined));
 const r=operationalCoverage(state(team),team,date,defaultMinima,{},true)[0];
 assert.equal(r.shortages.length,0);
 assert.equal(r.adequate,false);
 assert.ok(r.gaps.some(g=>g.role==='Conferente'&&g.from===1380&&g.to===1440));
});
