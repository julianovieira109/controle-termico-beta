"use strict";
const crypto=require("node:crypto");
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/\s+/g," ").trim();
const id=s=>String(s||"").replace(/^0+/,"");
const labels=["Relação de Admitidos - Ultimos 5 Meses.pdf","Relação de Demitidos - Ultimos 5 Meses.pdf","Relação de Colaboradores - Transzilog.pdf","ESCALA.pdf"];
const types=["ADMITIDOS","DEMITIDOS","COLABORADORES","ESCALA"];
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
function pick(files,now){
 return labels.map(label=>{
  const found=files.filter(f=>norm(f.name)===norm(label));
  if(found.length!==1)throw Error("PDF_AUSENTE_OU_DUPLICADO");
  const f=found[0],age=now-Date.parse(f.modifiedTime);
  if(!Number.isFinite(age)||age>7*86400000||age<0)throw Error("PDF_DESATUALIZADO");
  if(!/^[\w-]+$/.test(f.id)||!(+f.size>0&&+f.size<=12000000)||!f.md5Checksum)throw Error("PDF_INVALIDO");
  return f;
 });
}
async function drive(folder,account){
 if(!/^[\w-]{10,}$/.test(folder))throw Error("PASTA_INVALIDA");
 const aud="https://oauth2.googleapis.com/token";
 const assertion=require("jsonwebtoken").sign({scope:"https://www.googleapis.com/auth/drive.readonly"},account.private_key,{algorithm:"RS256",issuer:account.client_email,audience:aud,expiresIn:300});
 const token=await fetch(aud,{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(15000)});
 const access=(await token.json()).access_token;
 if(!access)throw Error("DRIVE_SEM_ACESSO");
 async function get(path){
  const r=await fetch("https://www.googleapis.com/drive/v3/files"+path,{headers:{Authorization:"Bearer "+access},signal:AbortSignal.timeout(30000)});
  if(!r.ok)throw Error("DRIVE_SEM_ACESSO");
  return r;
 }
 const files=[];let pageToken="";
 do{
  const params=new URLSearchParams({q:"'"+folder+"' in parents and trashed=false and mimeType='application/pdf'",fields:"nextPageToken,files(id,name,modifiedTime,size,md5Checksum)",pageSize:"1000",supportsAllDrives:"true",includeItemsFromAllDrives:"true"});
  if(pageToken)params.set("pageToken",pageToken);
  const page=await (await get("?"+params)).json();files.push(...page.files);pageToken=page.nextPageToken;
 }while(pageToken);
 const docs=pick(files,Date.now());
 return {docs,download:async f=>{
  const b=Buffer.from(await (await get("/"+f.id+"?alt=media&supportsAllDrives=true")).arrayBuffer());
  if(b.length!==Number(f.size)||b.toString("ascii",0,5)!=="%PDF-"||crypto.createHash("md5").update(b).digest("hex")!==f.md5Checksum)throw Error("PDF_ALTERADO");
  return b;
 }};
}
function index(rows){
 const map=new Map();
 for(const r of rows){const k=id(r.registration);map.set(k,map.has(k)?null:r);}
 return map;
}
function plan(reports,staff,shifts,day){
 const [admitted,dismissed,roster,scale]=reports.map(index),existing=index(staff),codes=index(shifts.map(r=>({...r,registration:r.senior_code})));
 const work=[],pending=[];
 const valid=d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d<=day;
 for(const k of new Set([...admitted.keys(),...dismissed.keys(),...scale.keys(),...roster.keys()])){
  const a=admitted.get(k),d=dismissed.get(k),r=roster.get(k),s=scale.get(k),old=existing.get(k);
  if(!/^\d+$/.test(k)||[admitted,dismissed,roster,scale,existing].some(m=>m.get(k)===null)){pending.push(k);continue;}
  const names=new Set([old?.full_name,a?.fullName,r?.fullName,d?.fullName,s?.pdfName].filter(Boolean).map(norm));
  if(names.size!==1){pending.push(k);continue;}
  if(d){
   if(old?.status==="DEMITIDO"&&old.termination_date===d.terminationDate)continue;
   if(!r&&!s&&old?.status==="ATIVO"&&valid(d.terminationDate)&&valid(old.admission_date)&&old.admission_date<=d.terminationDate&&norm(d.fullName)===norm(old.full_name)&&(!a||a.admissionDate===old.admission_date))
    work.push({kind:"exit",old,date:d.terminationDate});
   else pending.push(k);
   continue;
  }
  const shift=codes.get(id(s?.shiftCode));
  if(!r||!s||!shift||!norm(s.pdfName)||!valid(r.admissionDate)||!valid(s.effectiveDate)){pending.push(k);continue;}
  if(!old){
   if(!a||a.admissionDate!==r.admissionDate||!a.fullName||a.blocked){pending.push(k);continue;}
   work.push({kind:"hire",a,shift:shift.id});
  }else if(old.status!=="ATIVO"||old.admission_date!==r.admissionDate){pending.push(k);}
  else if(old.shift_id!==shift.id)work.push({kind:"shift",old,shift:shift.id});
 }
 return {work,pending};
}
async function apply(client,ctx,plan,signature){
 const {companyId,branchId,userId}=ctx;
 let hires=0,exits=0,shifts=0;
 for(const job of plan.work){
  let result;
  if(job.kind==="hire"){
   const a=job.a;
   result=await client.query("INSERT INTO employees(company_id,branch_id,registration,full_name,admission_date,job_title,point_card,shift_id,source,last_imported_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'DP_DRIVE_ADMITIDOS',now())",[companyId,branchId,a.registration,a.fullName,a.admissionDate,a.jobTitle,a.pointCard||null,job.shift]);hires++;
  }else if(job.kind==="exit"){
   result=await client.query("UPDATE employees SET status='DEMITIDO',termination_date=$4,updated_at=now() WHERE company_id=$1 AND branch_id=$2 AND id=$3 AND status='ATIVO'",[companyId,branchId,job.old.id,job.date]);exits++;
  }else{
   result=await client.query("UPDATE employees SET shift_id=$4,updated_at=now() WHERE company_id=$1 AND branch_id=$2 AND id=$3 AND status='ATIVO'",[companyId,branchId,job.old.id,job.shift]);shifts++;
  }
  if(result.rowCount!==1)throw Error("CADASTRO_DIVERGENTE");
 }
 await client.query("INSERT INTO employee_imports(user_id,company_id,branch_id,import_type,file_name,total_found,total_created,total_updated,total_not_found,details) VALUES($1,$2,$3,'DP_SEMANAL','Drive • cadastro semanal',$4,$5,$6,$7,$8::jsonb)",[userId,companyId,branchId,plan.work.length+plan.pending.length,hires,exits+shifts,plan.pending.length,JSON.stringify({signature,hires,exits,shifts,pending:plan.pending,changes:plan.work.map(x=>[x.kind,x.old?.registration||x.a.registration,x.old?.shift_id,x.shift,x.date])})]);
}
async function job(pool,reader,ctx,folder,account){
 const client=await pool.connect();
 try{
  const keys=[ctx.companyId,ctx.branchId,ctx.userId];
  const {rows:[unit]}=await client.query("SELECT b.name FROM branches b JOIN users u ON u.id=$3 JOIN user_profiles up ON up.id=u.profile_id JOIN companies c ON c.id=b.company_id WHERE b.company_id=$1 AND b.id=$2 AND b.active AND c.active AND u.active AND u.role='ADMIN' AND up.active AND up.master_admin",keys);
  if(!unit||!(/TRAN[S]?ZILOG/.test(norm(unit.name))))throw Error("FORA_ESCOPO");
  const {rows:[last]}=await client.query("SELECT details->>'signature' AS signature,created_at>now()-interval '7 days' AS recent FROM employee_imports WHERE company_id=$1 AND branch_id=$2 AND import_type='DP_SEMANAL' ORDER BY created_at DESC LIMIT 1",keys.slice(0,2));
  if(last?.recent)return;
  const {docs,download}=await drive(folder,account);
  const signature=docs.map(f=>f.md5Checksum).join("-");
  if(last?.signature===signature)throw Error("PDF_SEM_ATUALIZACAO");
  const catalog=await client.query("SELECT id,senior_code FROM shifts WHERE company_id=$1 AND active AND senior_code IS NOT NULL",[ctx.companyId]);
  const reports=[];
  for(let i=0;i<4;i++)reports.push(await reader(types[i],await download(docs[i]),catalog.rows.map(s=>s.senior_code)));
  await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",["dp-drive-"+ctx.branchId]);
  const dup=await client.query("SELECT 1 FROM employee_imports WHERE company_id=$1 AND branch_id=$2 AND import_type='DP_SEMANAL' AND details->>'signature'=$3",[ctx.companyId,ctx.branchId,signature]);
  if(!dup.rowCount){
   const staff=await client.query("SELECT id,full_name,registration,status,shift_id,admission_date::text,termination_date::text FROM employees WHERE company_id=$1 AND branch_id=$2 FOR UPDATE",keys.slice(0,2));
   await apply(client,ctx,plan(reports,staff.rows,catalog.rows,today()),signature);
  }
  await client.query("COMMIT");
 }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
}
function start(pool,reader,env=process.env){
 if(!env.DP_WEEKLY_DRIVE||!env.DP_SHEETS_SERVICE_ACCOUNT)return;
 let running=false;
 async function tick(){
  if(running)return;
  running=true;
  try{
   const ctx=JSON.parse(env.DP_WEEKLY_DRIVE);
   await job(pool,reader,ctx,ctx.folderId,JSON.parse(env.DP_SHEETS_SERVICE_ACCOUNT));
  }catch(e){console.warn("DP_SEMANAL",/^[A-Z_]+$/.test(e.message)?e.message:"FALHA_NA_CONFERENCIA");}
  finally{running=false;}
 }
 setTimeout(tick,30000).unref();setInterval(tick,7200000).unref();
}
module.exports={start,plan,pick,labels};
