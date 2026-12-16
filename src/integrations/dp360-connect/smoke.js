'use strict';
const {loginService}=require('./auth');
const {createClient}=require('./client');
const {createTools}=require('./tools');
async function smoke(config){
 let stage='login';
 try{
 const token=await loginService(config);
 stage='options';
 const client=createClient({baseUrl:'https://controle-termico-beta.onrender.com/',token});
 const registry=createTools({client,companyId:config.companyId,branchId:config.branchId});
 const options=await registry.call('dp360_roster_options');
 if(options.companies.length!==1||options.branches.length!==1)throw new Error('scope mismatch');
 stage='state';
 const state=await registry.call('dp360_roster_state');
 if(!state||typeof state!=='object')throw new Error('invalid state');
 console.info('[dp360-smoke] PASS login options state');
 return true;
 }catch{console.warn('[dp360-smoke] FAIL stage='+stage);return false;}
}
module.exports={smoke};
