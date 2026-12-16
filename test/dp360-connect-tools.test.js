'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createTools}=require('../src/integrations/dp360-connect/tools');
const companyId='12345678-1234-1234-1234-123456789abc';
const branchId='12345678-1234-1234-1234-123456789abd';
test('registry restricts unit and rejects arbitrary arguments',async()=>{
 const calls=[];
 const client={options:async()=>({companies:[{id:companyId},{id:'other'}],branches:[{id:branchId,company_id:companyId},{id:'other',company_id:companyId}],canEdit:true}),state:async(...args)=>{calls.push(args);return {version:1};}};
 const registry=createTools({client,companyId,branchId});
 const options=await registry.call('dp360_roster_options');
 assert.equal(options.companies.length,1);assert.equal(options.branches.length,1);assert.equal(options.canEdit,false);
 await registry.call('dp360_roster_state');
 assert.deepEqual(calls,[[companyId,branchId]]);
 await assert.rejects(registry.call('dp360_roster_state',{branchId:'other'}));
 await assert.rejects(registry.call('delete'));
 assert.equal(calls.length,1);
});
