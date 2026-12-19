import {selectedJourney,journeyText} from './journeys';
import {displayPlanningStatus} from './planning-facts';
import {unitContext} from '../bridge';
import {jsPDF} from 'jspdf';
import {autoTable,type RowInput} from 'jspdf-autotable';
import {days,key,planned,primaryRestDay,weeklyRestDays,availableForWork,employed,type State,type Employee} from './roster';
import {groupCoordinatorJourney,journeyLabel,restPairRank} from './roster-groups';
import {isLeader,leadershipLabel} from './leadership';
import {displaySchedule,specialSchedule} from './planning-reference';
const reportStatus=displayPlanningStatus;
const restNames:Record<string,string>={Seg:'Segunda',Ter:'Terça',Qua:'Quarta',Qui:'Quinta',Sex:'Sexta',Sab:'Sábado',Dom:'Domingo'};
/** Group by the recurring pair for each week; the day cells retain individual exceptions. */
export function reportRestGroup(e:Employee,block:Date[]){
 const labels=[...new Set(block.filter(d=>availableForWork(e,d)).map(d=>{
  const date=key(d),pair=weeklyRestDays(e,date);
  if(!planned(e,date)||pair.length!==2)return 'A definir';
  // A troca de ordem da folga principal não cria um grupo diferente.
  const order=['Dom','Seg','Ter','Qua','Qui','Sex','Sab'];
  return [...pair].sort((a,b)=>order.indexOf(a)-order.indexOf(b)).map(day=>restNames[day]||day).join(' e ');
 }))];
 return labels.length>1?'Transição: '+labels.join(' → '):labels[0]||'Fora de atividade';
}

export type FolgaReportOptions={periodLabel:string;filterLabel:string;updatedAt?:string;referenceDate?:string;suggestion?:{hours:40|42|44;excluded:number;alerts:number}};
export function folgaReportRows(state:State,employees:Employee[],dates:Date[],referenceDate=key(dates[0])){return groupCoordinatorJourney(employees,referenceDate).map(section=>({...section,groups:section.groups.map(group=>({...group,rows:group.employees.map(e=>{const primary:string[]=[],secondary:string[]=[],absences:string[]=[];for(const d of dates){const s=reportStatus(e,d,state);const label=d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});if(s==='F'){if(['Seg','Ter','Qua','Qui','Sex','Sab','Dom'][(d.getDay()+6)%7]===primaryRestDay(e,key(d)))primary.push(label);else secondary.push(label);}else if(s==='A')absences.push(label);}return {employee:e,primary,secondary,absences,total:primary.length+secondary.length};})}))}));}
export function createFolgaReport(state:State,employees:Employee[],dates:Date[],options:FolgaReportOptions){
 if(!dates.length||!employees.length)throw Error('Selecione um período e ao menos um colaborador para gerar o relatório.');
 // Exclude employees whose employment ended before the requested period.
 // Keep historical reports and notices that overlap the selected dates intact.
 const reportEmployees=employees.filter(e=>dates.some(d=>employed(e,d)&&(!e.notice||key(d)<=e.notice.contractEnd)));
 if(!reportEmployees.length)throw Error('Nenhum colaborador com vínculo no período selecionado.');
 const reference=options.referenceDate||key(dates[0]);
 const sections=folgaReportRows(state,reportEmployees,dates,reference);
 const allRows=sections.flatMap(s=>s.groups.flatMap(g=>g.rows));
 const total=allRows.reduce((a,r)=>a+r.total,0),absenceCount=allRows.reduce((a,r)=>a+r.absences.length,0);
 const doc=new jsPDF({orientation:'landscape',unit:'pt',format:'a4',compress:true});
 const margin=32;
 const context=unitContext(),generated=new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
 const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
 const dateLabel=(d:Date)=>`${weekdays[d.getDay()]} ${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
 doc.setProperties({title:options.suggestion?'Escala 5x2 - Sugestão de folgas':'Escala 5x2 - Planejamento de folgas',subject:options.periodLabel,author:context.companyName||'Controle Térmico',creator:'Planejamento 5x2'});
 const tableStyles={font:'helvetica',fontSize:9,cellPadding:6,lineColor:[135,135,135] as [number,number,number],lineWidth:0.3,textColor:[0,0,0] as [number,number,number],valign:'middle' as const};
 // One continuous table per coordinator. Keep actual daily marks; group by the
 // final recurring rule in the selected period instead of duplicating transition groups.
 for(const section of sections){
  const block=dates,monthly=block.length>7,tableMargin=monthly?14:24;
  const scheduleFor=(e:Employee,d:Date)=>{
   if(!options.suggestion)return (section.employees.some(p=>p.shift!==e.shift)?'Esc. '+(e.code||'—')+' · ':'')+journeyLabel(e,key(d));
   const j=selectedJourney(e,key(d));
   return j?'Esc. '+(e.code||'—')+' · '+journeyText(j):'';
  };
  // Official report: only the final applicable planned journey, not old Senior alternatives.
  // Actual day cells remain tied to their individual dates.
  const scheduleList=(e:Employee)=>{
   const activeDays=block.filter(d=>availableForWork(e,d));
   if(options.suggestion)return [...new Set(activeDays.map(d=>scheduleFor(e,d)).filter(Boolean))];
   const last=activeDays.at(-1);
   if(!last)return [];
   const j=selectedJourney(e,key(last));
   if(j)return [journeyText(j)+' · '+j.hours+'h/semana'];
   if(specialSchedule(e))return [displaySchedule(e.schedule)+' · jornada diferenciada'];
   return [];
  };
  const schedules=[...new Set(section.employees.flatMap(scheduleList))].sort();
  // Same font and row spacing for every coordinator in the report.
  const bodyFont=monthly?7:8;
  const codes=[...new Set(section.employees.map(e=>e.code).filter(Boolean))].sort();
  const shifts=[...new Set(section.employees.map(e=>e.shift))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const shiftLabel=(shift:string)=>shift==='Outros'?'Outros horários':shift+' turno';
  const shiftSchedules=shifts.map(shift=>{
   const labels=[...new Set(section.employees.filter(e=>e.shift===shift).flatMap(scheduleList))].sort();
   if(!options.suggestion)return labels.length?shiftLabel(shift)+': '+labels.join('; '):'';
   return shiftLabel(shift)+': '+(labels.map(label=>(schedules.length>1?'H'+(schedules.indexOf(label)+1)+': ':'')+label).join(' / ')||'Não informado');
  });
  const groups=new Map<string,{shift:string;label:string;schedule:string;members:Employee[]}>();
  const transitions=new Set<string>();
  for(const e of section.employees){
   const last=block.filter(d=>availableForWork(e,d)).at(-1);
   const label=last?reportRestGroup(e,[last]):'Fora de atividade';
   if(reportRestGroup(e,block).startsWith('Transição:'))transitions.add(e.id);
   const schedule=options.suggestion?'':last?(scheduleList(e)[0]||'Jornada 5x2 a definir'):'Sem jornada planejada';
   const groupKey=JSON.stringify([e.shift,label,schedule]);
   if(!groups.has(groupKey))groups.set(groupKey,{shift:e.shift,label,schedule,members:[]});
   groups.get(groupKey)!.members.push(e);
  }
  const ordered=[...groups.values()].sort((a,b)=>a.shift.localeCompare(b.shift,'pt-BR')||(restPairRank(a.shift,a.label)-restPairRank(b.shift,b.label))||a.label.localeCompare(b.label,'pt-BR')||a.schedule.localeCompare(b.schedule,'pt-BR'));
  const body:RowInput[]=[];
  const officialGroups:{title:RowInput;rows:RowInput[]}[]=[];
  let previousShift='';
  for(const group of ordered){
   const shift=group.shift==='Outros'?'Outros horários':group.shift+' turno';
   // Compact group header; print the shift only on its first group.
   const newShift=previousShift!==group.shift;
   const label=options.suggestion?(newShift?shift+' · ':'')+'Folgas: '+group.label+' ('+group.members.length+')':
    shift+' | Folgas: '+group.label+' ('+group.members.length+') | '+group.schedule;
   const title:RowInput=[{content:label,colSpan:block.length+3,styles:{fillColor:!options.suggestion||newShift?[100,100,100]:[210,210,210],textColor:!options.suggestion||newShift?[255,255,255]:[0,0,0],lineWidth:!options.suggestion||newShift?0.85:0.65,fontStyle:'bold',halign:'left',fontSize:monthly?bodyFont+0.6:9.4,cellPadding:monthly?0.7:2}}];
   const groupRows:RowInput[]=[];
   if(options.suggestion)body.push(title);else officialGroups.push({title,rows:groupRows});
   previousShift=group.shift;
   for(const e of group.members.slice().sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'))){
    const dayCells=block.map(d=>{
     const value=reportStatus(e,d,state);
     const fixedRest=value==='F'&&weeklyRestDays(e,key(d)).includes(days[(d.getDay()+6)%7]);
     return {content:value==='REV'?'R':value,styles:{fillColor:(value==='F'?(fixedRest?[65,65,65]:[205,205,205]):value==='A'?[230,230,230]:value==='N'||value==='V'?[240,240,240]:[255,255,255]) as [number,number,number],textColor:(value==='F'?(fixedRest?[255,255,255]:[0,0,0]):[0,0,0]) as [number,number,number],fontStyle:value==='T'?'normal' as const:'bold' as const}};
    });
    const name=e.name+(isLeader(e)?' · '+leadershipLabel(e):'')+(transitions.has(e.id)?' *':'');
    const employeeSchedules=scheduleList(e);
    const suffix=options.suggestion&&schedules.length>1&&employeeSchedules.length?' · H'+employeeSchedules.map(label=>schedules.indexOf(label)+1).join('/H'):'';
    const functionLabel=(e.role||'—')+suffix;
    (options.suggestion?body:groupRows).push([e.id,{content:name,styles:{fontStyle:isLeader(e)?'bold':'normal'}},functionLabel,...dayCells]);
   }
  }
  doc.addPage('a4','landscape');
  const firstTeamPage=doc.getNumberOfPages(),continuedPages=new Set<number>();
  const w=doc.internal.pageSize.getWidth(),availableWidth=w-2*tableMargin;
  doc.setFont('helvetica','bold');doc.setFontSize(13);doc.setTextColor(0,0,0);
  const titleLines=doc.splitTextToSize('Escala 5x2 - '+section.label+' ('+section.employees.length+' colaboradores)',availableWidth) as string[];
  doc.text(titleLines,tableMargin,20);
  let y=20+titleLines.length*13;
  doc.setFontSize(8);doc.setFont('helvetica','normal');
  doc.text(options.periodLabel,w-tableMargin,y,{align:'right'});
  if(options.suggestion){
   const scaleLine='Escala sugerida: '+options.suggestion.hours+'h/semana'+(shifts.length===1&&codes.length?' · Escala Senior: '+codes.join(', '):'');
   doc.text(scaleLine,tableMargin,y);
  }
  y+=10;
  if(options.suggestion){
   const scheduleLines=doc.splitTextToSize('Horários: '+shiftSchedules.join(' | '),availableWidth) as string[];
   doc.text(scheduleLines,tableMargin,y);y+=scheduleLines.length*9;
  }
  if(transitions.size){doc.text('* Mudança de folgas no período: grupo pela última regra; calendário mantém as marcações de cada data.',tableMargin,y);y+=9;}
  const matWidth=monthly?32:36,nameWidth=monthly?196:232,roleWidth=monthly?160:155;
  const dayWidth=(availableWidth-matWidth-nameWidth-roleWidth)/block.length;
  const columns:Record<number,object>={0:{cellWidth:matWidth},1:{cellWidth:nameWidth,halign:'left'},2:{cellWidth:roleWidth,halign:'left'}};
  block.forEach((_,i)=>columns[i+3]={cellWidth:dayWidth});
  const daysHead=block.map(d=>monthly?String(d.getDate())+'\n'+['D','S','T','Q','Q','S','S'][d.getDay()]:dateLabel(d).replace(' ','\n'));
  const columnHead=['Matr.','Nome','Função',...daysHead];
  const drawTable=(head:RowInput[],rows:RowInput[],startY:number)=>autoTable(doc,{head,body:rows,startY,margin:{left:tableMargin,right:tableMargin,top:options.suggestion?18:28,bottom:30},theme:'grid',tableWidth:availableWidth,styles:{...tableStyles,fontSize:bodyFont,cellPadding:monthly?0.15:1.5,overflow:'linebreak',halign:'center',lineWidth:0.45},headStyles:{fillColor:[225,225,225],textColor:[0,0,0],fontStyle:'bold',fontSize:monthly?Math.max(7,bodyFont-0.3):8.5,cellPadding:monthly?0.65:1.6},columnStyles:columns,didParseCell:data=>{
    // Wrap exceptional long labels rather than changing their font size.
    if(monthly&&data.section==='body'&&data.cell.colSpan===1&&[1,2].includes(data.column.index))data.cell.styles.cellPadding={top:0.15,bottom:0.15,left:2,right:2};
    if(monthly&&data.column.index>=3&&block[data.column.index-3]?.getDay()===1){data.cell.styles.lineWidth={top:0.45,right:0.45,bottom:0.45,left:0.9};}},didDrawPage:()=>{
    if(options.suggestion)return;
    const page=doc.getNumberOfPages();
    if(page===firstTeamPage||continuedPages.has(page))return;
    continuedPages.add(page);
    doc.setFont('helvetica','bold');doc.setFontSize(9);doc.setTextColor(0,0,0);
    doc.text('Coordenador: '+section.label+' · continuação',tableMargin,16);
   },showHead:'everyPage',rowPageBreak:'avoid'});
  if(options.suggestion)drawTable([columnHead],body,y+5);
  else{
   let nextY=y+5;
   for(const group of officialGroups){
    // Independent group tables repeat their own journey/rest header on continuation pages.
    // Leave room for both header rows and at least one employee.
    if(nextY+42>doc.internal.pageSize.getHeight()-30){doc.addPage('a4','landscape');nextY=28;}
    drawTable([group.title,columnHead],group.rows,nextY);
    nextY=(doc as jsPDF & {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+5;
   }
  }
 }
 // jsPDF starts with an empty page; only actual team pages remain in the output.
 doc.deletePage(1);
 const pages=doc.getNumberOfPages();
 for(let page=1;page<=pages;page++){
  doc.setPage(page);const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight();doc.setFont('helvetica','normal');doc.setFontSize(7);doc.setTextColor(80,96,112);
  if(page===1){
   doc.text('T Trabalho | F Folga: fixa em cinza escuro, pontual em cinza claro | A Ausência | N Aviso | V Fora vínculo | R Revisar',margin,height-29);
   doc.text(`Emitido em ${generated}${options.updatedAt?' · Base salva em '+new Date(options.updatedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):''}`,margin,height-10);
  }
  if(options.suggestion)doc.text('SUGESTÃO '+options.suggestion.hours+'h · Proposta para revisão (não oficial)',margin,height-20);
  doc.text(`Página ${page} de ${pages}`,width-margin,height-10,{align:'right'});

 }
 return {document:doc,filename:`${options.suggestion?'Sugestao_Folgas_5x2_'+options.suggestion.hours+'h':'Planejamento_Folgas_5x2'}_${key(dates[0])}_${key(dates[dates.length-1])}.pdf`,summary:{employees:reportEmployees.length,total,absenceCount,pages}};
}

/** Browser download only: the supplied simulation or planning snapshot is never persisted. */
export function downloadFolgaReport(state:State,employees:Employee[],dates:Date[],options:FolgaReportOptions){
 const result=createFolgaReport(state,employees,dates,options);
 result.document.save(result.filename);
}
