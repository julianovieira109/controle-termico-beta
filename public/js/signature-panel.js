"use strict";
(function(){
 const headers=[
 "Matrícula|Colaborador|Coordenador|Turno|Documento|Competência ou período|Situação|Conferido em|Ciclo",
 "Ciclo|Coordenador|Turno|Documento|Situação|Envios|Último envio|Link do Gmail|Conferido em",
 "Ciclo|Matrícula|Colaborador|Documento|Competência ou período|Assinado em|Encerrado em|Link do Gmail|Coordenador"
 ];
 function selectRows(table,index,kind){
  if(!table?.length||table[0].join("|")!==headers[index])throw Error("Cabeçalho incorreto. Confira a aba e copie as colunas A até I.");
  const rows=[],col=[4,3,3][index];
  let unknown=0;
  for(const row of table.slice(1)){
   if(!row.some(Boolean))continue;
   const label=String(row[col]||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
   const point=/\b(ponto|espelho)\b/.test(label),vac=/\bferias\b/.test(label);
   if(point===vac||row.length>9){unknown++;continue;}
   if(kind===(point?"Ponto":"Férias"))rows.push(row);
  }
  return {rows,unknown};
 }
 if(typeof module!=="undefined"){module.exports={selectRows,headers};return;}
 const box=document.getElementById("signature-panel");
 if(!box)return;
 const el=id=>document.getElementById("sig-"+id);
 const unit=()=>["company","branch"].map(k=>document.getElementById("occurrences-"+k).value);
 let tables=[],sequence=0,source="";
 function clear(){
  sequence++;tables=[];source="";el("paste").value="";el("filter").value="";
  el("results").replaceChildren();el("status").textContent="Selecione empresa e filial e consulte a planilha.";
 }
 function draw(){
  const i=Number(el("view").value),out=el("results");out.replaceChildren();
  if(!tables[i]){el("status").textContent="Consulte a planilha ou cole a aba selecionada.";return;}
  try{
   const {rows,unknown}=selectRows(tables[i],i,el("kind").value);
   const needle=el("filter").value.trim().toLowerCase();
   const shown=rows.filter(r=>r.join(" ").toLowerCase().includes(needle));
   el("status").textContent=source+" · "+shown.length+" de "+rows.length+" registros. "+(unknown?unknown+" sem classificação segura. ":"")+(!shown.length?"Sem linhas nesta seleção. Isso não confirma quitação.":"");
   if(!shown.length)return;
   const table=document.createElement("table"),head=table.createTHead().insertRow(),body=table.createTBody();
   const names=headers[i].split("|");
   for(const name of names)head.appendChild(document.createElement("th")).textContent=name;
   for(const r of shown){
    const tr=body.insertRow();
    names.forEach((name,j)=>{
     const cell=tr.insertCell(),value=String(r[j]||"—");
     cell.textContent=value;
     if(name==="Link do Gmail"&&/^https:\/\/mail\.google\.com\//.test(value)){
      const link=document.createElement("a");link.href=value;link.rel="noopener noreferrer";link.target="_blank";link.textContent="Abrir conversa";cell.replaceChildren(link);
     }
    });
   }
   out.append(table);
  }catch(e){el("status").textContent=e.message;}
 }
 el("load").onclick=async()=>{
  clear();const [companyId,branchId]=unit(),ticket=sequence;
  if(!companyId||!branchId)return;
  el("status").textContent="Consultando a planilha…";
  try{
   const result=await api("/api/dashboard/occurrences/signatures?"+new URLSearchParams({companyId,branchId}));
   if(ticket!==sequence||unit().join()!==[companyId,branchId].join())return;
   if(result.error){el("status").textContent=result.error;return;}
   tables=result.tables;source="Planilha consultada às "+new Date().toLocaleTimeString("pt-BR");draw();
  }catch{if(ticket===sequence)el("status").textContent="Consulta indisponível. Confira o acesso à planilha.";}
 };
 el("preview").onclick=()=>{
  const data=el("paste").value.trimEnd().split(/\r?\n/).map(line=>line.split("\t"));
  clear();tables[Number(el("view").value)]=data;source="Prévia local sem gravação";draw();
 };
 for(const k of ["company","branch"])document.getElementById("occurrences-"+k).addEventListener("change",clear);
 for(const k of ["view","kind"])el(k).onchange=()=>{el("filter").value="";el("paste").value="";draw();};
 el("filter").oninput=draw;
 box.ontoggle=()=>{if(!box.open)clear();};
 window.addEventListener("pagehide",clear);
})();
