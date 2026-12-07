const test=require('node:test');
const assert=require('node:assert/strict');
const {groupCoordinatorJourney}=require('../src/generated/roster-rules.cjs');

const date='2026-12-04';
const journey={hours:40,option:1,start:'06:00',breakAfter:240,breakMinutes:60,effectiveDate:'2026-12-01'};
const employee=(id,name,code,coordinatorId,coordinatorName,journeys)=>({id,name,code,coordinatorId,coordinatorName,journeys,schedule:'06:00 - 10:00 - 11:00 - 15:00',shift:'1º'});

test('5x2: agrupa pelo coordenador e jornada, sem separar por código de escala',()=>{
 const rows=[employee('1','ANA','46','r','REGINALDO',[journey]),employee('2','BRUNO','123','r','REGINALDO',[journey]),employee('3','CARLOS','56','r','REGINALDO',[{...journey,start:'22:00'}]),employee('4','DANIEL','46','c','CIRILO',[journey]),employee('5','EVA','46',undefined,undefined,[])];
 const sections=groupCoordinatorJourney(rows,date);
 assert.deepEqual(sections.map(s=>s.key),['c','r','unassigned']);
 const reginaldo=sections.find(s=>s.key==='r');
 assert.equal(reginaldo.groups.length,2);
 assert.ok(reginaldo.groups.some(g=>g.employees.map(e=>e.id).join(',')==='1,2'));
 assert.equal(sections.flatMap(s=>s.groups.flatMap(g=>g.employees)).length,rows.length);
});
test('5x2: distingue cargas semanais e usa somente jornadas vigentes',()=>{
 const rows=[employee('1','ANA','46','r','REGINALDO',[journey]),employee('2','BRUNO','46','r','REGINALDO',[{...journey,hours:42}]),employee('3','CARLOS','46','r','REGINALDO',[{...journey,effectiveDate:'2027-01-01'}])];
 const [section]=groupCoordinatorJourney(rows,date);
 assert.equal(section.groups.length,3);
 assert.ok(section.groups.some(g=>g.label.includes('40h/semana')));
 assert.ok(section.groups.some(g=>g.label.includes('42h/semana')));
 assert.ok(section.groups.some(g=>g.label.includes('referência Senior')));
});

test('calendário agrupa por turno e par de folgas na ordem operacional',()=>{
 const {groupCoordinatorRest}=require('../src/generated/roster-rules.cjs');
 const rows=[['1','Sab','Dom','1º'],['2','Dom','Sex','1º'],['3','Sab','Dom','3º'],['4','Sab','Sex','3º'],['5','Sex','Dom','1º']].map(([id,off1,off2,shift])=>({...employee(id,'PESSOA '+id,'46','r','REGINALDO',[journey]),shift,off1,off2,active:true,included:true}));
 const [section]=groupCoordinatorRest(rows,[new Date('2026-12-07T12:00:00')]);
 assert.deepEqual(section.groups.map(g=>g.employees.map(e=>e.id)),[['2','5'],['1'],['4'],['3']]);
});
