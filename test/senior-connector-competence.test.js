"use strict";

const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {test}=require("node:test");
const vm=require("node:vm");

const source=fs.readFileSync(path.join(__dirname,"../src/senior-connector/background.js"),"utf8");
const origin="https://test.seniorcloud.com.br";
const api=origin+"/gestaoponto-backend/api";
const november=api+"/acertoPontoColaboradorPeriodo/colaborador/1?codigoCalculo=656&dataInicial=2026-10-19&dataFinal=2026-11-18";
const december=api+"/acertoPontoColaboradorPeriodo/colaborador/1?codigoCalculo=657&dataInicial=2026-11-19&dataFinal=2026-12-18";

async function bootstrap(resources){
  const calls=[];
  const event={addListener(){}};
  const context=vm.createContext({
    URL,URLSearchParams,
    chrome:{alarms:{onAlarm:event},runtime:{onInstalled:event,onStartup:event,onMessage:event}},
    location:{origin},
    window:{},
    sessionStorage:{length:0},
    localStorage:{length:0},
    document:{
      body:{innerText:"19/10 a 18/11"},
      querySelectorAll:selector=>selector.includes("[role=button]")
        ? [{innerText:"NOV\u00a02026",getClientRects:()=>[{}]}]
        : []
    },
    performance:{getEntriesByType:()=>resources.map(name=>({name}))},
    fetch:async url=>{
      calls.push(url);
      return {ok:true,json:async()=>[{colaborador:{id:"1"}}]};
    }
  });
  const result=await vm.runInContext(source+"\nseniorBootstrapInPage();",context);
  return {result,calls};
}

test("prefers the selected November calculation even when December was loaded later",async()=>{
  const novemberList=api+"/empresas/2/acerto-ponto-gestor/pendencias-colaboradores?codigoCalculo=656";
  const {result,calls}=await bootstrap([novemberList,november,december]);
  assert.equal(result.ok,true);
  assert.equal(result.meta.calculationCode,"656");
  assert.equal(result.meta.periodStart,"2026-10-19");
  assert.equal(result.meta.periodEnd,"2026-11-18");
  assert.match(calls[0],/empresas\/2\/.*codigoCalculo=656/);
});

test("stops before collecting employees when no matching calculation and period were loaded together",async()=>{
  const novemberDates=november.replace("codigoCalculo=656&","");
  const novemberCode=november.split("&")[0];
  const {result,calls}=await bootstrap([novemberDates,novemberCode,december]);
  assert.equal(result.ok,false);
  assert.match(result.error,/competência 2026-11/);
  assert.equal(calls.length,0);
});
