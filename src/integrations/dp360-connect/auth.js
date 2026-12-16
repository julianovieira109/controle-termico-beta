'use strict';
// Service login adapter for the existing Beta authentication API.
// Reuse an existing non-master Beta account; gateway tools enforce the narrower scope.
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
 user.companyId!==companyId||!Array.isArray(user.branchIds)||!user.branchIds.includes(branchId)||
 user.permissions?.['roster.view']!==true){
  throw new Error('Service account permissions or scope rejected');
 }
 return token;
}
module.exports={loginService};
