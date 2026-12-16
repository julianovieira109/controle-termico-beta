'use strict';
// MCP JSON-RPC dispatcher, transport-independent. Authentication must precede dispatch.
function createDispatcher(registry){
 return async function dispatch(message){
  const id=message?.id;
  const error=(code,message)=>({jsonrpc:'2.0',id:id??null,error:{code,message}});
  if(!message||message.jsonrpc!=='2.0'||typeof message.method!=='string')return error(-32600,'Invalid Request');
  if(id===undefined)return null;
  const ok=result=>({jsonrpc:'2.0',id,result});
  switch(message.method){
   case 'initialize': return ok({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'dp360-connect',version:'0.1.0'}});
   case 'ping': return ok({});
   case 'tools/list': return ok({tools:registry.tools});
   case 'tools/call': {
    if(typeof message.params?.name!=='string')return error(-32602,'Invalid params');
    try {const result=await registry.call(message.params.name,message.params.arguments??{});return ok({content:[{type:'text',text:JSON.stringify(result)}]});}
    catch {return ok({isError:true,content:[{type:'text',text:'Consulta recusada ou indisponível.'}]});}
   }
   default:return error(-32601,'Method not found');
  }
 };
}
module.exports={createDispatcher};
