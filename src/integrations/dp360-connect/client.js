'use strict';
// Read-only API client. Credentials supplied by trusted runtime, never by tool arguments.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function createClient({baseUrl,token,fetchImpl=globalThis.fetch}){
 const base=new URL(baseUrl);
 if(base.origin!=='https://controle-termico-beta.onrender.com'||base.pathname!=='/'||base.username||base.password||base.search||base.hash)throw new Error('Invalid Beta origin');
 if(typeof token!=='string'||!token.trim())throw new Error('Missing service credential');
 async function get(path,params){
  const url=new URL(path,base);
  for(const [key,value] of Object.entries(params||{}))url.searchParams.set(key,value);
  const response=await fetchImpl(url,{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('DP360 HTTP '+response.status);
  return response.json();
 }
 return Object.freeze({
  options:()=>get('/api/escalas-5x2/options'),
  state:(companyId,branchId)=>{
   if(typeof companyId!=='string'||typeof branchId!=='string'||!UUID.test(companyId)||!UUID.test(branchId))throw new Error('Invalid unit');
   return get('/api/escalas-5x2/state',{companyId,branchId});
  }
 });
}
module.exports={createClient};
