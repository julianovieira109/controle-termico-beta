"use strict";
// Google Sheets read-only, configured only through private server environment.
const jwt=require("jsonwebtoken");
const TOKEN="https://oauth2.googleapis.com/token";
const API="https://sheets.googleapis.com/v4/spreadsheets/";
const SCOPE="https://www.googleapis.com/auth/spreadsheets.readonly";
const uuid=/^[0-9a-f-]{36}$/i;
const norm=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toUpperCase();
function date(v){
 const x=String(v||"").trim(),m=x.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/),y=m?m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0"):x;
 return /^\d{4}-\d{2}-\d{2}$/.test(y)&&!isNaN(Date.parse(y))&&new Date(y).toISOString().slice(0,10)===y?y:null;
}
function config(env=process.env){
 if(!env.DP_SHEETS_CONFIG||!env.DP_SHEETS_SERVICE_ACCOUNT)return null;
 const c=JSON.parse(env.DP_SHEETS_CONFIG),a=JSON.parse(env.DP_SHEETS_SERVICE_ACCOUNT);
 if(!uuid.test(c.companyId)||!uuid.test(c.branchId)||!Array.isArray(c.sources)||c.sources.length!==2||!a.client_email||!a.private_key)throw Error("Configuração de fontes inválida.");
 for(const s of c.sources)if(!/^[A-Za-z0-9_-]{10,}$/.test(s.id)||typeof s.tab!=="string"||!s.tab.trim()||!s.nameHeader||!s.dateHeader||!/^[A-Z]{1,2}$/.test(s.nameColumn)||!/^[A-Z]{1,2}$/.test(s.dateColumn)||s.nameColumn===s.dateColumn)throw Error("Configuração de coluna inválida.");
 if(c.sources[0].id===c.sources[1].id&&c.sources[0].tab===c.sources[1].tab)throw Error("As fontes devem ser distintas.");
 return {c,a};
}
function normalizeRows(columns,source,allowedNames,start,end){
 if(!Array.isArray(columns)||columns.length!==2)throw Error("Resposta incompleta.");
 const n=columns[0]?.values?.map(r=>r[0])||[],d=columns[1]?.values?.map(r=>r[0])||[];
 if(norm(n[0])!==norm(source.nameHeader)||norm(d[0])!==norm(source.dateHeader))throw Error("Cabeçalho não confere.");
 const result=[];let invalid=0;
 for(let i=1;i<Math.max(n.length,d.length);i++){const name=String(n[i]||"").trim(),raw=d[i];if(!name&&!raw)continue;const dt=date(raw);if(!name||!dt){invalid++;continue;}if(allowedNames.has(norm(name))&&dt>=start&&dt<=end)result.push({name,date:dt});}
 if(invalid)throw Error("Fonte com linhas inválidas; revisão necessária.");
 return result;
}
async function readSources({companyId,branchId,names,start,end},env=process.env,fetcher=fetch){
 let cfg;try{cfg=config(env);}catch{return {state:"CONFIG_INVALID",sources:[null,null]};}
 if(!cfg)return {state:"NOT_CONFIGURED",sources:[null,null]};
 const {c,a}=cfg;if(c.companyId.toLowerCase()!==companyId||c.branchId.toLowerCase()!==branchId)return {state:"UNIT_NOT_CONFIGURED",sources:[null,null]};
 const allowedNames=new Set(names.map(norm).filter(Boolean));let token;
 try{
 const assertion=jwt.sign({scope:SCOPE},a.private_key,{algorithm:"RS256",issuer:a.client_email,audience:TOKEN,expiresIn:300});
 const response=await fetcher(TOKEN,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("Token indisponível.");token=(await response.json()).access_token;if(!token)throw Error("Token vazio.");
 }catch{return {state:"AUTH_FAILED",sources:[null,null]};}
 const sources=await Promise.all(c.sources.map(async s=>{try{
 const tab="'"+s.tab.replace(/'/g,"''")+"'",q=new URLSearchParams({valueRenderOption:"FORMATTED_VALUE"});q.append("ranges",tab+"!"+s.nameColumn+":"+s.nameColumn);q.append("ranges",tab+"!"+s.dateColumn+":"+s.dateColumn);
 const r=await fetcher(API+encodeURIComponent(s.id)+"/values:batchGet?"+q,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error("Fonte indisponível.");
 return normalizeRows((await r.json()).valueRanges,s,allowedNames,start,end);
 }catch{return null;}}));
 return {state:sources.every(Array.isArray)?"READ_OK":"PARTIAL",sources};
}
module.exports={readSources,normalizeRows,date,config,norm};
