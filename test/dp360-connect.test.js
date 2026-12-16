'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createClient}=require('../src/integrations/dp360-connect/client');
const baseUrl='https://controle-termico-beta.onrender.com';
const id='12345678-1234-1234-1234-123456789abc';
test('rejects non-Beta origins and missing credentials',()=>{
 assert.throws(()=>createClient({baseUrl:'https://example.com',token:'test'}));
 assert.throws(()=>createClient({baseUrl,token:''}));
});
test('only exposes read-only operations',async()=>{
 const calls=[];
 const c=createClient({baseUrl,token:'test',fetchImpl:async(url,opts)=>{calls.push([url,opts]);return {ok:true,json:async()=>({ok:true})};}});
 assert.deepEqual(Object.keys(c).sort(),['options','state']);
 await c.options();await c.state(id,id);
 assert.equal(calls[0][0].pathname,'/api/escalas-5x2/options');
 assert.equal(calls[1][0].pathname,'/api/escalas-5x2/state');
 assert.equal(calls[1][0].searchParams.get('branchId'),id);
 for(const [,opts] of calls){assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');}
 assert.throws(()=>c.state('../admin',id));
 assert.equal(calls.length,2);
});
test('propagates denied access without exposing response body',async()=>{
 const c=createClient({baseUrl,token:'test',fetchImpl:async()=>({ok:false,status:403})});
 await assert.rejects(c.options(),/HTTP 403/);
});
