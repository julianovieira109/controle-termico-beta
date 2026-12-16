const test=require('node:test');
const assert=require('node:assert/strict');
const {loginService}=require('../src/integrations/dp360-connect/auth');
const user={role:'RH',isMasterAdmin:false,mustChangePassword:false,companyId:'company',branchIds:['branch','other'],permissions:{'roster.view':true,'roster.edit':true}};
const login=(overrides={})=>loginService({email:'test@example.invalid',password:'test',companyId:'company',branchId:'branch',fetchImpl:async()=>({ok:true,json:async()=>({token:'test-token',user:{...user,...overrides}})})});
test('existing multi-branch RH profile accepted',async()=>assert.equal(await login(),'test-token'));
test('reject missing branch',async()=>assert.rejects(login({branchIds:['other']})));
test('reject missing permission',async()=>assert.rejects(login({permissions:{}})));
test('reject master or wrong company or forced password change',async()=>{for(const x of [{isMasterAdmin:true},{companyId:'other'},{mustChangePassword:true},{role:'ADMIN'}])await assert.rejects(login(x));});
