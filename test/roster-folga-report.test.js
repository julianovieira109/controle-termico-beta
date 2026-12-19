const test=require('node:test');
const assert=require('node:assert/strict');
const {buildSync}=require('esbuild');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'roster-report-'));
let report;
try{
 const output=path.join(folder,'report.cjs');
 buildSync({entryPoints:[path.join(__dirname,'../client/escala/lib/folga-report.ts')],bundle:true,platform:'node',format:'cjs',outfile:output,logLevel:'silent'});
 report=require(output);
}finally{fs.rmSync(folder,{recursive:true,force:true});}
const employee=(id,extra={})=>({id,name:'Colaborador '+id,shift:'1º',code:'46',schedule:'06:00-10:00-11:00-15:00',active:true,included:true,off1:'Dom',off2:'Seg',role:'OPERADOR',note:'',...extra});
const dates=Array.from({length:7},(_,i)=>new Date(2026,10,16+i,12));
test('relatório de equipes preserva folgas, ausências, revisões e estado de origem',async()=>{
 const state={employees:[employee('1',{leader:true,leadershipLevel:'Supervisor'}),employee('2',{shift:'3º'}),employee('3',{included:false})],overrides:[{id:'2',date:'2026-11-18',status:'A',reason:'Ausência planejada'}],history:[]};
 const before=structuredClone(state),result=report.createFolgaReport(state,state.employees,dates,{periodLabel:'Semana 16 a 22/11/2026',filterLabel:'Todos',referenceDate:'2026-11-16'});
 assert.equal(result.summary.employees,3);assert.equal(result.summary.total,4);assert.equal(result.summary.absenceCount,1);assert.equal(result.summary.pages,1);
 const pdf=result.document.internal.pages.flat().join('\n');
 for(const text of ['Supervisor','Nome','Revisar','Folgas']){assert.ok(pdf.includes(text),text);}
 assert.ok(pdf.includes('OPERADOR'));assert.ok(!pdf.includes('Não definida'));assert.deepEqual(state,before);
 const rows=report.folgaReportRows(state,state.employees,dates);
 assert.equal(rows.flatMap(s=>s.groups.flatMap(g=>g.rows)).find(r=>r.employee.id==='2').absences[0],'18/11');
});
test('relatório mensal mantém todas as datas e paginação e recusa seleção vazia',async()=>{
 const state={employees:[employee('1')],overrides:[],history:[]};
 const month=Array.from({length:30},(_,i)=>new Date(2026,10,i+1,12));
 const result=report.createFolgaReport(state,state.employees,month,{periodLabel:'Novembro 2026',filterLabel:'Todos'});
 assert.equal(result.summary.total,10);assert.ok(result.document.internal.pages.flat().join('\n').includes('30'));
 assert.throws(()=>report.createFolgaReport(state,[],month,{periodLabel:'',filterLabel:''}),/ao menos um/);
 assert.throws(()=>report.createFolgaReport(state,state.employees,[],{periodLabel:'',filterLabel:''}),/ao menos um/);
});
test('relatório compacto exibe função em coluna própria e não repete código ou grupo',()=>{
 const employees=[employee('11',{shift:'3º',role:'CARREGADOR',code:'0056',off1:'Sab',off2:'Sex'}),employee('12',{shift:'3º',role:'CARREGADOR',code:'0056',off1:'Sab',off2:'Sex'})];
 const state={employees,overrides:[],history:[]};
 const result=report.createFolgaReport(state,employees,dates,{periodLabel:'Semana 16 a 22/11/2026',filterLabel:'3º turno'});
 const pdf=result.document.internal.pages.flat().join('\n');
 assert.ok(pdf.includes('Colaborador 11'));assert.ok(pdf.includes('Colaborador 12'));
 assert.ok(pdf.includes('CARREGADOR'));assert.ok(!pdf.includes('Esc. 0056'));
 assert.equal(pdf.match(/CARREGADOR/g).length,2);
});
test('PDF da sugestão usa horários propostos, período e seleção sem modificar o planejamento',()=>{
 const original=employee('10',{shift:'3º',code:'0056',schedule:'22:00-00:00-01:00-06:00',off1:'Sab',off2:'Sex'});
 const proposed={...original,off2:'Dom',journeys:[{hours:40,option:1,start:'21:00',breakAfter:240,breakMinutes:60,effectiveDate:'2026-11-16'}]};
 const excluded=employee('12',{name:'NOME NÃO INCLUÍDO'});
 const state={employees:[proposed,excluded],overrides:[],history:[]},before=structuredClone(state);
 const result=report.createFolgaReport(state,[proposed],dates,{periodLabel:'16 a 22/11/2026',filterLabel:'3º turno',referenceDate:'2026-11-16',suggestion:{hours:40,excluded:1,alerts:2}});
 const pdf=result.document.internal.pages.flat().join('\n');
 assert.match(result.filename,/Sugestao_Folgas_5x2_40h/);
 assert.ok(pdf.includes('21:00'));assert.ok(pdf.includes('40h'));assert.ok(pdf.includes('SUGESTÃO'));
 assert.ok(!pdf.includes('NOME NÃO INCLUÍDO'));assert.equal(result.summary.employees,1);assert.equal(result.summary.total,2);
 assert.deepEqual(state,before);assert.equal(original.schedule,'22:00-00:00-01:00-06:00');
});
test('separa pares de folgas e não repete identificação completa na continuação',()=>{
 const employees=Array.from({length:65},(_,i)=>employee(String(i+100),{name:'PESSOA TERCA '+String(i).padStart(3,'0'),off1:i%2?'Ter':'Dom',off2:i%2?'Dom':'Ter',coordinatorId:'a',coordinatorName:'COORDENADOR TESTE'}));
 employees.push(employee('999',{name:'PESSOA QUINTA',off1:'Dom',off2:'Qui',coordinatorId:'a',coordinatorName:'COORDENADOR TESTE'}));
 const state={employees,overrides:[],history:[]};
 const result=report.createFolgaReport(state,employees,dates,{periodLabel:'16 a 22/11/2026',filterLabel:'Todos'});
 const pages=result.document.internal.pages.map(p=>(p||[]).join('\n'));
 assert.equal(report.reportRestGroup(employees[0],dates),'Domingo e Terça');
 assert.equal(report.reportRestGroup(employees[1],dates),'Domingo e Terça');
 const terca=pages.filter(p=>p.includes('Folgas: Domingo e Terça'));
 const quinta=pages.filter(p=>p.includes('Folgas: Domingo e Quinta'));
 assert.ok(terca.length>1);assert.equal(quinta.length,1);
 assert.ok(terca.every(p=>p.includes('COORDENADOR TESTE')));
 assert.ok(pages.filter(p=>p.includes('PESSOA TERCA')).length>1);
 assert.ok(pages.filter(p=>p.includes('PESSOA TERCA')&&!p.includes('ESCALA 5x2')).length>0);
 assert.ok(quinta[0].indexOf('Folgas: Domingo e Quinta')<quinta[0].indexOf('PESSOA QUINTA'));assert.ok(terca[0].indexOf('Folgas: Domingo e Terça')<terca[0].indexOf('PESSOA TERCA'));
 assert.equal(result.summary.employees,66);
});
test('usa exclusivamente paisagem e preserva grupos',()=>{
 const employees=Array.from({length:40},(_,i)=>employee(String(i+100),{name:'EQUIPE GRANDE '+String(i).padStart(3,'0'),off1:'Dom',off2:'Ter',coordinatorId:'a',coordinatorName:'COORDENADOR TESTE'}));
 employees.push(employee('999',{name:'EQUIPE PEQUENA',off1:'Dom',off2:'Qui',coordinatorId:'a',coordinatorName:'COORDENADOR TESTE'}));
 const state={employees,overrides:[],history:[]};
 const result=report.createFolgaReport(state,employees,dates,{periodLabel:'16 a 22/11/2026',filterLabel:'Todos'});
 const pages=result.document.internal.pages.map(p=>(p||[]).join('\n'));
 const big=pages.map((p,i)=>p.includes('EQUIPE GRANDE')?i:0).filter(Boolean);
 const small=pages.findIndex(p=>p?.includes('EQUIPE PEQUENA'));
 assert.ok(big.length>=1);
 result.document.setPage(big[0]);assert.ok(result.document.internal.pageSize.getWidth()>result.document.internal.pageSize.getHeight());
 assert.ok(small>0);result.document.setPage(small);assert.ok(result.document.internal.pageSize.getWidth()>result.document.internal.pageSize.getHeight());
});

test('modelo mensal em paisagem reúne grupos pequenos, função e todos os 31 dias em uma página por equipe',()=>{
 const employees=[employee('1',{name:'PESSOA TERCA',off1:'Dom',off2:'Ter',coordinatorId:'a',coordinatorName:'EQUIPE 02'}),employee('2',{name:'PESSOA QUINTA',off1:'Dom',off2:'Qui',coordinatorId:'a',coordinatorName:'EQUIPE 02'})];
 const state={employees,overrides:[],history:[]},month=Array.from({length:31},(_,i)=>new Date(2026,11,i+1,12));
 const result=report.createFolgaReport(state,employees,month,{periodLabel:'Dezembro 2026',filterLabel:'Todos'});
 const pages=result.document.internal.pages.map(p=>(p||[]).join('\n'));
 const index=pages.findIndex(p=>p?.includes('PESSOA TERCA'));
 assert.ok(index>0);assert.ok(pages[index].includes('PESSOA QUINTA'));
 assert.ok(pages[index].includes('Folgas: Domingo e Terça'));assert.ok(pages[index].includes('Folgas: Domingo e Quinta'));
 assert.ok(pages[index].includes('31'));assert.ok(pages[index].includes('Nome'));
 assert.equal(pages.filter(p=>p.includes('PESSOA TERCA')).length,1);
 result.document.setPage(index);assert.ok(result.document.internal.pageSize.getWidth()>result.document.internal.pageSize.getHeight());
});

test('PDF começa diretamente na escala e não contém resumo ou dimensionamento',()=>{
 const employees=[employee('1',{name:'EQUIPE IMPRESSA',shift:'3º',off1:'Sab',off2:'Dom'})];
 const state={employees,overrides:[],history:[]};
 const result=report.createFolgaReport(state,employees,dates,{periodLabel:'Semana 16 a 22/11/2026',filterLabel:'Todos',suggestion:{hours:42,excluded:1,alerts:2}});
 const pages=result.document.internal.pages.map(p=>(p||[]).join('\n'));
 assert.equal(result.summary.pages,1);assert.ok(pages[1].includes('EQUIPE IMPRESSA'));
 assert.ok(!pages[1].includes('DIMENSIONAMENTO'));assert.ok(!pages[1].includes('Distribuição diária'));
 assert.ok(!pages[1].includes('FOLGAS NO PERÍODO'));assert.ok(pages[1].includes('SUGESTÃO'));
});

test('todas as páginas, inclusive continuações, são horizontais',()=>{
 const employees=Array.from({length:105},(_,i)=>employee(String(i+100),{name:'COLABORADOR '+i,shift:'3º',off1:'Sab',off2:'Dom',coordinatorId:'a',coordinatorName:'Equipe A'}));
 const state={employees,overrides:[],history:[]};
 const month=Array.from({length:31},(_,i)=>new Date(2026,11,i+1,12));
 for(const period of [dates,month]){
  const result=report.createFolgaReport(state,employees,period,{periodLabel:'Período',filterLabel:'Todos'});
  assert.ok(result.summary.pages>1);
  for(let i=1;i<=result.summary.pages;i++){
   result.document.setPage(i);
   assert.ok(result.document.internal.pageSize.getWidth()>result.document.internal.pageSize.getHeight());
  }
 }
});

test('3º turno imprime cabeçalho de horários e escala uma única vez e somente títulos dos dois grupos',()=>{
 const employees=[employee('1',{shift:'3º',code:'0056',name:'PESSOA A',off1:'Sab',off2:'Sex',coordinatorId:'a',coordinatorName:'THIAGO'}),employee('2',{shift:'3º',code:'0056',name:'PESSOA B',off1:'Sab',off2:'Dom',coordinatorId:'a',coordinatorName:'THIAGO'})];
 const state={employees,overrides:[],history:[]};
 const result=report.createFolgaReport(state,employees,dates,{periodLabel:'Semana',filterLabel:'3º turno',suggestion:{hours:42,excluded:0,alerts:0}});
 const pdf=result.document.internal.pages.flat().join('\n');
 assert.equal(result.summary.pages,1);
 assert.equal(pdf.match(/Escala Senior: 0056/g).length,1);
 assert.equal(pdf.match(/Horários:/g).length,1);
 assert.equal(pdf.match(/THIAGO/g).length,1);
 assert.ok(pdf.indexOf('Folgas: Sexta e Sábado')<pdf.indexOf('PESSOA A'));
 assert.ok(pdf.indexOf('Folgas: Domingo e Sábado')<pdf.indexOf('PESSOA B'));
 assert.ok(pdf.indexOf('PESSOA A')<pdf.indexOf('Folgas: Domingo e Sábado'));
});

test('coordenador aparece uma vez com todos os turnos e transições agrupadas pela última regra',()=>{
 const employees=[employee('1',{name:'TESTE TRANSICAO',shift:'3º',code:'0056',off1:'Sab',off2:'Sex',coordinatorId:'a',coordinatorName:'COORDENADOR UNICO',restRules:[{effectiveDate:'2026-12-01',off1:'Sab',off2:'Sex',included:true,pattern:{}},{effectiveDate:'2026-12-13',off1:'Sab',off2:'Dom',included:true,pattern:{}}]}),employee('2',{shift:'3º',code:'0056',off1:'Sab',off2:'Dom',coordinatorId:'a',coordinatorName:'COORDENADOR UNICO'}),employee('3',{shift:'1º',coordinatorId:'a',coordinatorName:'COORDENADOR UNICO'})];
 const month=Array.from({length:31},(_,i)=>new Date(2026,11,i+1,12)),state={employees,overrides:[],history:[]};
 const result=report.createFolgaReport(state,employees,month,{periodLabel:'Dezembro 2026',filterLabel:'Todos'});
 const pdf=result.document.internal.pages.flat().join('\n');
 assert.equal(result.summary.pages,1);
 assert.equal(pdf.match(/COORDENADOR UNICO/g).length,1);
 assert.ok(!pdf.includes('Horários:'));
 assert.equal(pdf.match(/Folgas: Domingo e Sábado/g).length,1);
 assert.ok(pdf.includes('TESTE TRANSICAO *'));assert.ok(pdf.includes('calendário mantém'));
});

test('cabeçalho de sugestão associa código antigo ao horário novo sem repetir referência anterior',()=>{
 const original=employee('1',{code:'46',schedule:'06:00-11:00-12:00-14:20'});
 const e={...original,journeys:[{hours:42,option:1,start:'06:00',breakAfter:300,breakMinutes:60,effectiveDate:'2026-11-18'}]};
 const result=report.createFolgaReport({employees:[e],overrides:[],history:[]},[e],dates,{periodLabel:'Semana',filterLabel:'Todos',suggestion:{hours:42,excluded:0,alerts:0}});
 const pdf=result.document.internal.pages.flat().join('\n');
 assert.ok(pdf.includes('Esc. 46'));assert.ok(pdf.includes('15:24'));assert.ok(!pdf.includes('14:20'));assert.ok(!pdf.includes('referência Senior'));
});

test('horários de turnos distintos do mesmo coordenador ficam explicitamente identificados no cabeçalho',()=>{
 const a=employee('1',{shift:'1º',code:'7',coordinatorId:'a',coordinatorName:'THIAGO',journeys:[{hours:42,option:1,start:'08:00',breakAfter:240,breakMinutes:90,effectiveDate:'2026-11-16'}]});
 const b=employee('2',{shift:'3º',code:'56',coordinatorId:'a',coordinatorName:'THIAGO',journeys:[{hours:42,option:1,start:'22:00',breakAfter:120,breakMinutes:60,effectiveDate:'2026-11-16'}]});
 const result=report.createFolgaReport({employees:[a,b],overrides:[],history:[]},[a,b],dates,{periodLabel:'Semana',filterLabel:'Todos',suggestion:{hours:42,excluded:0,alerts:0}});
 const pdf=result.document.internal.pages.flat().join('\n');
 assert.match(pdf,/1º turno: H\d+: Esc\. 7 · 08:00/);
 assert.match(pdf,/3º turno: H\d+: Esc\. 56 · 22:00/);
 assert.equal(result.summary.pages,1);
});

test('ambas as folgas fixas ficam escuras e a folga pontual fica clara',()=>{
 const employees=[employee('1',{off1:'Sex',off2:'Sab'}),employee('2',{off1:'Sab',off2:'Sex'})];
 const state={employees,overrides:[{id:'2',date:'2026-11-19',status:'F',reason:'Folga pontual'}],history:[]};
 const reportPdf=report.createFolgaReport(state,employees,dates,{periodLabel:'16 a 22/11/2026',filterLabel:'Todos'});
 const pdf=reportPdf.document.internal.pages.flat().join('\n');
 assert.equal((pdf.match(/^0\.25(?:5)? g$/gm)||[]).length,8);
 assert.equal((pdf.match(/^0\.8(?:0[34])? g$/gm)||[]).length,2);
 assert.match(pdf,/fixa em cinza escuro, pontual em cinza claro/);
});


test('relatório definitivo mostra somente jornadas finais por turno, sem códigos anteriores',()=>{
 const employees=[employee('1',{shift:'1º',schedule:'06:00-11:00-12:00-14:20',journeys:[{hours:42,option:1,start:'06:00',breakAfter:360,breakMinutes:60,effectiveDate:'2026-11-18'}]}),employee('2',{shift:'2º',schedule:'14:00-18:00-19:00-22:20',journeys:[{hours:42,option:1,start:'14:00',breakAfter:240,breakMinutes:60,effectiveDate:'2026-11-18'}]}),employee('3',{shift:'3º',schedule:'22:00-00:00-01:00-06:00',journeys:[{hours:42,option:1,start:'20:36',breakAfter:204,breakMinutes:60,effectiveDate:'2026-11-18'}]})];
 const state={employees,overrides:[],history:[]},before=structuredClone(state);
 const pdf=report.createFolgaReport(state,employees,dates,{periodLabel:'Semana',filterLabel:'Todos'}).document.internal.pages.flat().join('\n');
 for(const time of ['15:24','23:24','20:36'])assert.ok(pdf.includes(time),time);
 for(const old of ['14:20','22:20','referência Senior','Escalas Senior por turno','H1:'])assert.ok(!pdf.includes(old),old);
 assert.deepEqual(state,before);
});


test('PDF definitivo separa equipes, folgas e horários sem misturar funções',()=>{
 const j=(start,breakAfter,breakMinutes=60)=>({hours:42,option:1,start,breakAfter,breakMinutes,effectiveDate:'2026-11-16'});
 const employees=[employee('1',{name:'ALFA HORARIO CEDO',coordinatorId:'a',coordinatorName:'EQUIPE ALFA',journeys:[j('06:00',360)]}),employee('2',{name:'ALFA HORARIO TARDE',coordinatorId:'a',coordinatorName:'EQUIPE ALFA',journeys:[j('08:00',240,90)]}),employee('3',{name:'ALFA OUTRA FOLGA',coordinatorId:'a',coordinatorName:'EQUIPE ALFA',off2:'Sab',journeys:[j('06:00',360)]}),employee('4',{name:'BETA COLABORADOR',coordinatorId:'b',coordinatorName:'EQUIPE BETA',journeys:[j('06:00',360)]})];
 const state={employees,overrides:[],history:[]},before=structuredClone(state);
 const result=report.createFolgaReport(state,employees,dates,{periodLabel:'Semana',filterLabel:'Todos'});
 const pages=result.document.internal.pages.map(p=>(p||[]).join('\n'));
 const alfa=pages.find(p=>p?.includes('EQUIPE ALFA')),beta=pages.find(p=>p?.includes('EQUIPE BETA'));
 assert.ok(alfa&&beta&&alfa!==beta);assert.ok(!alfa.includes('BETA COLABORADOR'));assert.ok(!beta.includes('ALFA HORARIO'));
 assert.equal((alfa.match(/Folgas: Domingo e Segunda/g)||[]).length,2);
 assert.equal((alfa.match(/Folgas: Domingo e Sábado/g)||[]).length,1);
 const cedo=alfa.indexOf('ALFA HORARIO CEDO'),tarde=alfa.indexOf('ALFA HORARIO TARDE');
 assert.ok(cedo>=0&&tarde>cedo);assert.ok(alfa.lastIndexOf('06:00',cedo)>=0);assert.ok(alfa.lastIndexOf('08:00',tarde)>cedo);
 assert.ok(!alfa.includes('Horários:'));assert.deepEqual(state,before);
});


test('PDF exclui desligados e avisos encerrados somente nos períodos posteriores ao vínculo',()=>{
 const endedNotice=employee('1',{name:'ENCERRADO AVISO',notice:{workUntil:'2026-11-01',contractEnd:'2026-11-08',settlementDate:'2026-11-18'}});
 const dismissed=employee('2',{name:'DESLIGADO',dismissalDate:'2026-11-10',active:false});
 const active=employee('3',{name:'ATIVO'});
 const inNotice=employee('4',{name:'AVISO VIGENTE',notice:{workUntil:'2026-11-12',contractEnd:'2026-11-21',settlementDate:'2026-11-30'}});
 const employees=[endedNotice,dismissed,active,inNotice],state={employees,overrides:[],history:[]},before=structuredClone(state);
 const current=report.createFolgaReport(state,employees,dates,{periodLabel:'Semana',filterLabel:'Todos'});
 const text=current.document.internal.pages.flat().join('\n');
 assert.equal(current.summary.employees,2);assert.ok(text.includes('ATIVO'));assert.ok(text.includes('AVISO VIGENTE'));assert.ok(!text.includes('ENCERRADO AVISO'));assert.ok(!text.includes('DESLIGADO'));
 const oldDates=Array.from({length:7},(_,i)=>new Date(2026,10,2+i,12));
 const historical=report.createFolgaReport(state,employees,oldDates,{periodLabel:'Semana',filterLabel:'Todos'});
 assert.equal(historical.summary.employees,4);assert.ok(historical.document.internal.pages.flat().join('\n').includes('ENCERRADO AVISO'));
 assert.throws(()=>report.createFolgaReport(state,[endedNotice,dismissed],dates,{periodLabel:'Semana',filterLabel:'Todos'}),/Nenhum colaborador com vínculo/);
 assert.deepEqual(state,before);
});
