'use strict';
const {createHash,timingSafeEqual}=require('node:crypto');
const {createDispatcher}=require('./protocol');
function createHandler({registry,secret}){
 if(typeof secret!=='string'||secret.length<32)throw new Error('Missing strong gateway secret');
 const hash=s=>createHash('sha256').update(s).digest();
 const expected=hash('Bearer '+secret);
 const dispatch=createDispatcher(registry);
 return async(req,res)=>{
  res.set('Cache-Control','no-store');
  if(!timingSafeEqual(hash(req.headers.authorization||''),expected))return res.status(401).end();
  if(req.method!=='POST')return res.status(405).end();
  if(req.headers.origin)return res.status(403).end();
  if(!req.is('application/json'))return res.status(415).end();
  const result=await dispatch(req.body);
  return result===null?res.status(202).end():res.json(result);
 };
}
module.exports={createHandler};
