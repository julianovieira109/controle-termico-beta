'use strict';
// Fail closed until all credentials are provisioned in Render.
const required=['DP360_SERVICE_EMAIL','DP360_SERVICE_PASSWORD','DP360_COMPANY_ID','DP360_BRANCH_ID','DP360_GATEWAY_SECRET'];
if(required.every(k=>process.env[k])&&process.env.DP360_GATEWAY_SECRET.length>=32){
 require('./server');
}else{
 const http=require('node:http');
 http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type','application/json');
  if(req.method==='GET'&&req.url==='/health'){res.statusCode=200;return res.end(JSON.stringify({status:'unconfigured'}));}
  res.statusCode=503;res.end(JSON.stringify({error:'Service unavailable'}));
 }).listen(Number(process.env.PORT||3000),'0.0.0.0');
}
