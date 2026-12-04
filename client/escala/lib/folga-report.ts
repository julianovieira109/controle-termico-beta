import {displayPlanningStatus} from './planning-facts';
import {unitContext} from '../bridge';
import {jsPDF} from 'jspdf';
import {autoTable,type RowInput} from 'jspdf-autotable';
import {key,status,planned,primaryRestDay,weeklyRestDays,employed,availableForWork,type State,type Employee} from './roster';
import {groupCoordinatorJourney,journeyLabel} from './roster-groups';
import {isLeader,leadershipLabel} from './leadership';
import {nightGroupTransition,operationalRole,operationalRoles,savedFixedGroup,groupSummary,defaultMinima} from './operational-dimension';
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
 const reference=options.referenceDate||key(dates[0]);
 const sections=folgaReportRows(state,employees,dates,reference);
 const allRows=sections.flatMap(s=>s.groups.flatMap(g=>g.rows));
 const total=allRows.reduce((a,r)=>a+r.total,0),absenceCount=allRows.reduce((a,r)=>a+r.absences.length,0);
 const end=key(dates[dates.length-1]);
 const pending=employees.filter(e=>availableForWork(e,new Date(end+'T12:00:00'))&&!planned(e,end)).length;
 const noticeCount=employees.reduce((n,e)=>n+dates.filter(d=>reportStatus(e,d,state)==='N').length,0);
 const hasOutside=employees.some(e=>dates.some(d=>reportStatus(e,d,state)==='V'));
 const hasNotice=noticeCount>0;
 const countStatus=(members:Employee[],period:Date[],value:string)=>members.reduce((n,e)=>n+period.filter(d=>reportStatus(e,d,state)===value).length,0);
 const hasReview=employees.some(e=>dates.some(d=>reportStatus(e,d,state)==='REV'));
 const reviewCount=(members:Employee[],period:Date[])=>members.reduce((sum,e)=>sum+period.filter(d=>reportStatus(e,d,state)==='REV').length,0);
 const doc=new jsPDF({orientation:'landscape',unit:'pt',format:'a4',compress:true});
 const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight(),margin=32;
 const context=unitContext(),generated=new Date().toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
 const weekdays=['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
 const dateLabel=(d:Date)=>`${weekdays[d.getDay()]} ${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}`;
 doc.setProperties({title:options.suggestion?'Escala 5x2 - Sugestão de folgas':'Escala 5x2 - Planejamento de folgas',subject:options.periodLabel,author:context.companyName||'Controle Térmico',creator:'Planejamento 5x2'});
 function heading(title:string,subtitle:string){
  const width=doc.internal.pageSize.getWidth();
  doc.setFillColor(24,48,77);doc.rect(0,0,width,7,'F');
  doc.setTextColor(24,48,77);doc.setFont('helvetica','bold');doc.setFontSize(width<600?15:18);doc.text(options.suggestion?title.replace('PLANEJAMENTO DE FOLGAS','SUGESTÃO DE FOLGAS'):title,margin,34);
  doc.setFont('helvetica','normal');doc.setFontSize(10);doc.text(options.periodLabel,width-margin,33,{align:'right'});
  doc.setFontSize(9);doc.setTextColor(80,96,112);doc.text(doc.splitTextToSize(`${context.companyName} | ${context.branchName}`,width-2*margin),margin,51);
  doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(37,66,99);doc.text(subtitle,margin,76);
 }
 const tableStyles={font:'helvetica',fontSize:9,cellPadding:6,lineColor:[218,225,233] as [number,number,number],lineWidth:0.3,textColor:[38,57,80] as [number,number,number],valign:'middle' as const};
 const headStyles={fillColor:[37,66,99] as [number,number,number],textColor:255,fontStyle:'bold' as const,fontSize:9,cellPadding:7};
 heading('ESCALA 5x2 · PLANEJAMENTO DE FOLGAS',options.suggestion?'Simulação '+options.suggestion.hours+'h/semana · '+options.suggestion.excluded+' excluídos · '+options.suggestion.alerts+' avisos na prévia':'Visão geral do período');
 const metrics=[['COLABORADORES',String(employees.length)],['FOLGAS NO PERÍODO',String(total)],['AUSÊNCIAS PLANEJADAS',String(absenceCount)],['AVISO · SEM TRABALHO',String(noticeCount)]];
 const cardWidth=(width-2*margin-36)/4;
 metrics.forEach(([label,value],i)=>{const x=margin+i*(cardWidth+12);doc.setFillColor(242,246,250);doc.roundedRect(x,92,cardWidth,58,5,5,'F');doc.setTextColor(80,96,112);doc.setFont('helvetica','bold');doc.setFontSize(8);doc.text(label,x+12,110);doc.setFontSize(23);doc.setTextColor(24,48,77);doc.text(value,x+12,137);});
 autoTable(doc,{startY:168,margin:{left:margin,right:margin,top:92,bottom:62},theme:'grid',styles:tableStyles,headStyles,head:[['Coordenador','Colaboradores','Trabalho¹','Folgas¹','Ausências¹',...(hasNotice?['Aviso¹']:[]),...(hasOutside?['Fora vínculo¹']:[]),...(hasReview?['Revisar¹']:[])]],body:sections.map(s=>{const rows=s.groups.flatMap(g=>g.rows);return [s.label,String(s.employees.length),String(s.employees.reduce((sum,e)=>sum+dates.filter(d=>reportStatus(e,d,state)==='T').length,0)),String(rows.reduce((sum,r)=>sum+r.total,0)),String(rows.reduce((sum,r)=>sum+r.absences.length,0)),...(hasNotice?[String(countStatus(s.employees,dates,'N'))]:[]),...(hasOutside?[String(countStatus(s.employees,dates,'V'))]:[]),...(hasReview?[String(reviewCount(s.employees,dates))]:[])];}),columnStyles:{0:{cellWidth:265},1:{halign:'center'},2:{halign:'center'},3:{halign:'center'},4:{halign:'center'}}});
 let cursor=(doc as any).lastAutoTable.finalY+23;
 doc.setFont('helvetica','bold');doc.setFontSize(10);doc.text('Distribuição diária da equipe',margin,cursor);
 // Monthly periods are split into readable weekly blocks rather than 31 narrow columns.
 for(let offset=0;offset<dates.length;offset+=7){
  const block=dates.slice(offset,offset+7);
  if(cursor+115+25*Number(hasReview)+25*Number(hasNotice)+25*Number(hasOutside)>height-67){doc.addPage();heading('ESCALA 5x2 · RESUMO','Distribuição diária da equipe');cursor=80;}
  autoTable(doc,{startY:cursor+9,margin:{left:margin,right:margin,top:92,bottom:62},theme:'grid',styles:{...tableStyles,halign:'center'},headStyles,head:[['Situação',...block.map(dateLabel)]],body:[['Trabalho',...block.map(d=>String(employees.filter(e=>reportStatus(e,d,state)==='T').length))],['Folga',...block.map(d=>String(employees.filter(e=>reportStatus(e,d,state)==='F').length))],['Ausência',...block.map(d=>String(employees.filter(e=>reportStatus(e,d,state)==='A').length))],...(hasNotice?[['Aviso · sem trabalho',...block.map(d=>String(countStatus(employees,[d],'N')))]]:[]),...(hasOutside?[['Fora do vínculo',...block.map(d=>String(countStatus(employees,[d],'V')))]]:[]),...(hasReview?[['Revisar',...block.map(d=>String(reviewCount(employees,[d])))]]:[])],columnStyles:{0:{cellWidth:140,halign:'left'}}});cursor=(doc as any).lastAutoTable.finalY+10;
 }
 const scope=doc.splitTextToSize('Escopo: '+options.filterLabel,width-2*margin);
 if(cursor+34+scope.length*10+(pending?12:0)>height-59){doc.addPage();heading('ESCALA 5x2 · ESCOPO','Critérios da consulta');cursor=92;}
 doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(80,96,112);
 doc.text('¹ Totais de marcações no período; uma pessoa pode aparecer em vários dias.',margin,cursor+5);
 doc.text(scope,margin,cursor+19);
 if(pending)doc.text(`${pending} colaborador(es) com folgas ainda a definir no último dia do período.`,margin,cursor+22+scope.length*10);
 const night=employees.filter(e=>e.shift==='3º');
 if(night.length){
  doc.addPage();heading('ESCALA 5x2 · DIMENSIONAMENTO','Terceiro turno · cobertura por função e grupos');
  const atEnd=night.filter(e=>availableForWork(e,new Date(end+'T12:00:00')));
  autoTable(doc,{startY:88,margin:{left:margin,right:margin,top:88,bottom:62},theme:'grid',styles:tableStyles,headStyles,head:[['Função','Disponíveis','A · Sex/Sáb','B · Sáb/Dom','Fora do padrão']],body:groupSummary(atEnd,end,{},defaultMinima).map(r=>[r.role,r.total,r.a,r.b,r.pending])});
  let y=(doc as any).lastAutoTable.finalY+18;
  doc.setFontSize(8);doc.setTextColor(80,96,112);doc.text('Grupos na data '+end.split('-').reverse().join('/')+'. Apoio não substitui funções essenciais. Quantidade não comprova cobertura de intervalos.',margin,y);
  const transition=nightGroupTransition(night,reference);
  if(transition){y+=13;doc.text('Vigência '+transition.date.split('-').reverse().join('/')+': '+transition.a+' A, '+transition.b+' B, '+transition.pending+' sem grupo; '+transition.scheduled+' mudanças já gravadas. Dias anteriores preservados.',margin,y);}
  for(let i=0;i<dates.length;i+=7){
   const block=dates.slice(i,i+7);if(y+180>height-60){doc.addPage();heading('ESCALA 5x2 · DIMENSIONAMENTO','Cobertura diária por função');y=80;}
   autoTable(doc,{startY:y+8,margin:{left:margin,right:margin,top:88,bottom:62},theme:'grid',styles:{...tableStyles,halign:'center'},headStyles,head:[['Função em trabalho',...block.map(dateLabel)]],body:operationalRoles.map(role=>[role,...block.map(d=>night.filter(e=>operationalRole(e)===role&&reportStatus(e,d,state)==='T').length)]),columnStyles:{0:{cellWidth:140,halign:'left'}}});y=(doc as any).lastAutoTable.finalY+10;
  }
 }
 for(const section of sections){
  for(let offset=0;offset<dates.length;offset+=7){
   const block=dates.slice(offset,offset+7),blockStart=key(block[0]);
   const groups=new Map<string,{shift:string;label:string;members:Employee[]}>();
   for(const e of section.employees){
    const label=reportRestGroup(e,block),groupKey=JSON.stringify([e.shift,label]);
    if(!groups.has(groupKey))groups.set(groupKey,{shift:e.shift,label,members:[]});
    groups.get(groupKey)!.members.push(e);
   }
   const ordered=[...groups.values()].sort((a,b)=>a.shift.localeCompare(b.shift,'pt-BR')||a.label.localeCompare(b.label,'pt-BR'));
   for(const group of ordered){
    const body:RowInput[]=[];
    const subgroupLabel=(e:Employee)=>[journeyLabel(e,blockStart),e.role||'Cargo não informado'].join(' · ');
    let previous='';
    for(const e of [...group.members].sort((a,b)=>subgroupLabel(a).localeCompare(subgroupLabel(b),'pt-BR')||a.name.localeCompare(b.name,'pt-BR'))){
     const subgroup=subgroupLabel(e);
     if(subgroup!==previous){body.push([{content:subgroup,colSpan:block.length+3,styles:{fillColor:[233,239,246],textColor:[33,64,98],fontStyle:'bold',fontSize:8,halign:'left',cellPadding:4}}]);previous=subgroup;}
     const days=block.map(d=>{const value=reportStatus(e,d,state);const primary=['Seg','Ter','Qua','Qui','Sex','Sab','Dom'][(d.getDay()+6)%7]===primaryRestDay(e,key(d));return {content:value==='REV'?'R':value,styles:{fillColor:(value==='F'?(primary?[254,226,227]:[224,235,252]):value==='A'?[255,242,204]:value==='N'||value==='V'?[235,239,244]:[255,255,255]) as [number,number,number],textColor:(value==='F'?(primary?[154,34,45]:[36,77,142]):[65,83,102]) as [number,number,number],fontStyle:value==='T'?'normal' as const:'bold' as const}};});
     const name=e.name+(isLeader(e)?' · '+leadershipLabel(e):'');
     body.push([e.id,{content:name,styles:{fontStyle:isLeader(e)?'bold':'normal'}},...days,String(block.filter(d=>reportStatus(e,d,state)==='F').length)]);
    }
    const headingRow=['Matr.','Colaborador / liderança',...block.map(d=>dateLabel(d).replace(' ','\n')),'Folgas'];
    const tableOptions=(target:jsPDF)=>{
     const w=target.internal.pageSize.getWidth(),portrait=w<target.internal.pageSize.getHeight();
     const nameWidth=portrait?190:265,matWidth=portrait?36:44,totalWidth=portrait?32:42;
     const columns:Record<number,object>={0:{cellWidth:matWidth},1:{cellWidth:nameWidth,halign:'left'},[block.length+2]:{cellWidth:totalWidth,fontStyle:'bold'}};
     const dayWidth=(w-2*margin-nameWidth-matWidth-totalWidth)/block.length;
     block.forEach((_,i)=>columns[i+2]={cellWidth:dayWidth});
     return {head:[headingRow],body,startY:95,margin:{left:margin,right:margin,top:25,bottom:28},theme:'grid' as const,tableWidth:w-margin*2,styles:{...tableStyles,fontSize:8.2,cellPadding:3,overflow:'linebreak' as const,halign:'center' as const},headStyles:{...headStyles,fontSize:8,cellPadding:2},columnStyles:columns,showHead:'everyPage' as const,rowPageBreak:'avoid' as const};
    };
    // Measure actual wrapping and pagination before choosing page orientation.
    const measure=(orientation:'landscape'|'portrait')=>{
     const probe=new jsPDF({orientation,unit:'pt',format:'a4',compress:true});
     autoTable(probe,tableOptions(probe));
     return probe.getNumberOfPages();
    };
    const landscapePages=measure('landscape');
    const orientation=landscapePages===1?'landscape':measure('portrait')<landscapePages?'portrait':'landscape';
    doc.setPage(doc.getNumberOfPages());
    doc.addPage('a4',orientation);
    heading('ESCALA 5x2 · FOLGAS',section.label+' · '+(group.shift==='Outros'?'Outros horários':group.shift+' turno')+' · '+group.members.length+' colaboradores');
    doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(37,66,99);
    doc.text('Folgas: '+group.label,margin,87);
    autoTable(doc,tableOptions(doc));

   }
  }
 }
 const pages=doc.getNumberOfPages();
 for(let page=1;page<=pages;page++){
  doc.setPage(page);const width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight();doc.setFont('helvetica','normal');doc.setFontSize(7);doc.setTextColor(80,96,112);
  if(page===1){
   doc.text('T Trabalho | F Folga: principal em vermelho, segunda em azul | A Ausência | N Aviso | V Fora vínculo | R Revisar',margin,height-31);
   doc.text(`Emitido em ${generated}${options.updatedAt?' · Base salva em '+new Date(options.updatedAt).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):''}`,margin,height-10);
  }
  if(options.suggestion)doc.text('SUGESTÃO '+options.suggestion.hours+'h · Simulação não gravada',margin,height-20);
  doc.text(`Página ${page} de ${pages}`,width-margin,height-10,{align:'right'});

 }
 return {document:doc,filename:`${options.suggestion?'Sugestao_Folgas_5x2_'+options.suggestion.hours+'h':'Planejamento_Folgas_5x2'}_${key(dates[0])}_${key(dates[dates.length-1])}.pdf`,summary:{employees:employees.length,total,absenceCount,pages}};
}

/** Browser download only: the supplied simulation or planning snapshot is never persisted. */
export function downloadFolgaReport(state:State,employees:Employee[],dates:Date[],options:FolgaReportOptions){
 const result=createFolgaReport(state,employees,dates,options);
 result.document.save(result.filename);
}
