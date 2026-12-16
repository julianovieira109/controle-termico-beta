'use strict';
const express=require('express');
const rateLimit=require('express-rate-limit');
const {loginService}=require('./auth');
const {createClient}=require('./client');
const {createTools}=require('./tools');
const {createHandler}=require('./http');
const env=process.env;
const config={email:env.DP360_SERVICE_EMAIL,password:env.DP360_SERVICE_PASSWORD,companyId:env.DP360_COMPANY_ID,branchId:env.DP360_BRANCH_ID};
if(Object.values(config).some(v=>!v))throw new Error('Missing service configuration');
const clientForRequest=async()=>createClient({baseUrl:'https://controle-termico-beta.onrender.com/',token:await loginService(config)});
const registry=createTools({companyId:config.companyId,branchId:config.branchId,client:{
 options:async()=>(await clientForRequest()).options(),
 state:async(...args)=>(await clientForRequest()).state(...args)
}});
const app=express();
app.disable('x-powered-by');
app.get('/health',(_req,res)=>res.json({status:'ok'}));
app.use('/mcp',rateLimit({windowMs:60000,limit:30}),express.json({limit:'32kb'}),createHandler({registry,secret:env.DP360_GATEWAY_SECRET}));
app.listen(Number(env.PORT||3000),'0.0.0.0',()=>{require('./smoke').smoke(config);});
