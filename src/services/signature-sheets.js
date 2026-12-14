"use strict";
const jwt=require("jsonwebtoken");
const tabs=["Assinaturas","Cobranças DP","Histórico de assinaturas"];
async function readSignatures(company,branch,env=process.env,request=fetch){
 const cfg=JSON.parse(env.DP_SHEETS_CONFIG||"{}");
 if(!company||!branch||company!==cfg.companyId||branch!==cfg.branchId) return {error:"Unidade sem vínculo com a planilha de assinaturas."};
 const id=env.DP_SIGNATURES_SHEET_ID;
 if(!env.DP_SHEETS_SERVICE_ACCOUNT||!id||!/^[\w-]{10,}$/.test(id))return {error:"Conexão de assinaturas pendente de configuração no servidor."};
 const account=JSON.parse(env.DP_SHEETS_SERVICE_ACCOUNT);
 const url="https://oauth2.googleapis.com/token";
 const assertion=jwt.sign({scope:"https://www.googleapis.com/auth/spreadsheets.readonly"},account.private_key,{algorithm:"RS256",issuer:account.client_email,audience:url,expiresIn:300});
 const response=await request(url,{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error("auth");
 const token=(await response.json()).access_token;
 if(!token)throw Error("auth");
 const query=new URLSearchParams();
 for(const name of tabs)query.append("ranges","'"+name+"'!A:I");
 const data=await request("https://sheets.googleapis.com/v4/spreadsheets/"+id+"/values:batchGet?"+query,{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(20000)});
 if(!data.ok)throw Error("read");
 const ranges=(await data.json()).valueRanges;
 if(ranges?.length!==3||ranges.some(r=>!Array.isArray(r.values)))throw Error("missing");
 return {tables:ranges.map(r=>r.values)};
}
module.exports={readSignatures};
