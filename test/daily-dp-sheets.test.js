"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {normalizeRows,readSources,date}=require("../src/services/daily-dp-sheets");
const src={nameHeader:"Nome",dateHeader:"Data"},allowed=new Set(["PESSOA A"]);
const rows=[{values:[["Nome"],["Pessoa Á"],["Outra Pessoa"],["Pessoa A"]]},{values:[["Data"],["08/12/2026"],["08/12/2026"],["08/10/2026"]]}];
test("fonte restringe nomes e período",()=>assert.deepEqual(normalizeRows(rows,src,allowed,"2026-11-18","2026-12-19"),[{name:"Pessoa Á",date:"2026-12-08"}]));
test("cabeçalho e datas inválidos falham fechados",()=>{assert.throws(()=>normalizeRows(rows,{...src,nameHeader:"Errado"},allowed,"2026-11-18","2026-12-19"));assert.throws(()=>normalizeRows([{values:[["Nome"],["Pessoa A"]]},{values:[["Data"],["31/02/2026"]]}],src,allowed,"2026-11-18","2026-12-19"));assert.equal(date("31/02/2026"),null);});
test("sem configuração não consulta nem declara fontes completas",async()=>assert.deepEqual(await readSources({},{},()=>{throw Error("não deve acessar");}),{state:"NOT_CONFIGURED",sources:[null,null]}));
