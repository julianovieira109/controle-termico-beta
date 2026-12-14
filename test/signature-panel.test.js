const test=require("node:test"),assert=require("node:assert/strict");
const {selectRows,headers}=require("../public/js/signature-panel");
const {readSignatures}=require("../src/services/signature-sheets");
for(const [i,col] of [4,3,3].entries()) test("Separação de documentos na lista "+i,()=>{
 const rows=["Espelho de ponto","Aviso de Férias","Ponto e férias","Outro"].map(x=>{const r=Array(9).fill("");r[col]=x;return r;});
 const table=[headers[i].split("|"),...rows];
 assert.deepEqual(selectRows(table,i,"Ponto"),{rows:[rows[0]],unknown:2});
 assert.deepEqual(selectRows(table,i,"Férias"),{rows:[rows[1]],unknown:2});
 assert.throws(()=>selectRows(table,(i+1)%3,"Ponto"));
});
test("Unidade divergente e conexão incompleta não consultam o Google",async()=>{
 const env={DP_SHEETS_CONFIG:JSON.stringify({companyId:"a",branchId:"b"})};
 for(const key of ["b","c"])assert.ok((await readSignatures("a",key,env,()=>assert.fail())).error);
});
test("Lê as três abas privadas em uma chamada somente leitura",async()=>{
 const env={DP_SHEETS_CONFIG:JSON.stringify({companyId:"a",branchId:"b"}),DP_SIGNATURES_SHEET_ID:"exampleSheet",DP_SHEETS_SERVICE_ACCOUNT:JSON.stringify({client_email:"test@example.org",private_key:require("node:crypto").generateKeyPairSync("rsa",{modulusLength:2048}).privateKey.export({type:"pkcs8",format:"pem"})})};
 const data=await readSignatures("a","b",env,async(url,opts)=>{
 if(opts.method==="POST")return {ok:true,json:async()=>({access_token:"mock"})};
 assert.equal(new URL(url).searchParams.getAll("ranges").length,3);
 return {ok:true,json:async()=>({valueRanges:headers.map(h=>({values:[h.split("|")]}))})};
 });
 assert.equal(data.tables.length,3);
});
