'use strict';
// Service login adapter for the existing Beta authentication API.
// Provision a dedicated non-admin account before enabling this adapter.
const ORIGIN='https://controle-termico-beta.onrender.com';
async function loginService({email,password,companyId,branchId,fetchImpl=globalThis.fetch}){
 if(!email||!password||!companyId||!branchId)throw new Error('Missing service configuration');
 const response=await fetchImpl(ORIGIN+'/api/auth/login',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
  headers:{'Content-Type':'application/json',Accept:'application/json'},
  body:JSON.stringify({email,password})
 });
 if(!response.ok)throw new Error('Service authentication failed: '+response.status);
 const {token,user}=await response.json();
 if(typeof token!=='string'||!user||user.role!=='RH'||user.isMasterAdmin!==false||user.mustChangePassword!==false||
 user.companyId!==companyId||!Array.isArray(user.branchIds)||user.branchIds.length!==1||user.branchIds[0]!==branchId||
 user.permissions?.['roster.view']!==true||
 Object.entries(user.permissions).some(([key,value])=>value===true&&key!=='roster.view')){
  throw new Error('Service account permissions or scope rejected');
 }
 return token;
}
module.exports={loginService};
