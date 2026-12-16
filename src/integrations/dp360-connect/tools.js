'use strict';
// Transport-independent tool registry; not a deployed MCP server.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function createTools({client,companyId,branchId}){
 if(!UUID.test(companyId||'')||!UUID.test(branchId||''))throw new Error('Invalid configured scope');
 const tools=[
 {name:'dp360_roster_options',description:'List permitted Beta company and branch',inputSchema:{type:'object',properties:{},additionalProperties:false}},
 {name:'dp360_roster_state',description:'Read roster planning for the configured Beta unit',inputSchema:{type:'object',properties:{},additionalProperties:false}}
 ];
 async function call(name,args={}){
  if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length)throw new Error('Unexpected arguments');
  if(name==='dp360_roster_options'){
   const data=await client.options();
   return {companies:(data.companies||[]).filter(x=>x.id===companyId),branches:(data.branches||[]).filter(x=>x.id===branchId&&x.company_id===companyId),canEdit:false};
  }
  if(name==='dp360_roster_state')return client.state(companyId,branchId);
  throw new Error('Unknown tool');
 }
 return {tools,call};
}
module.exports={createTools};
