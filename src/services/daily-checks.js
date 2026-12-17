"use strict";
// Revisões independentes do ponto. Um novo cartão ou uma mudança material
// invalida o estado anterior, mantendo a trilha de eventos disponível.
const stamp = alias => `md5(jsonb_build_array(${alias}.id,${alias}.import_id,${alias}.imported_at AT TIME ZONE 'UTC',
  ${alias}.markings,${alias}.point_state,${alias}.occurrence,${alias}.absence_minutes,${alias}.schedule_code)::text)`;
const join = `LEFT JOIN LATERAL (
 SELECT id,reviewed,senior_checked,note,checked_at,created_at
 FROM dp_day_checks c WHERE c.employee_id=p.employee_id AND c.company_id=p.company_id
 AND c.branch_id=p.branch_id AND c.work_date=p.work_date AND c.card_stamp=${stamp('p')}
 ORDER BY c.seq DESC LIMIT 1) dc ON true`;
function validate(items,u){
 if(!Array.isArray(items)||!items.length||items.length>500)return false;
 const keys=new Set(),uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
 return items.every(x=>{
  if(!x||!uuid.test(x.employee)||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||!(x.date>=u.start&&x.date<=u.end&&x.date<u.today)||
    !Number.isFinite(Date.parse(x.date))||new Date(x.date).toISOString().slice(0,10)!==x.date||
    !/^[0-9a-f]{32}$/.test(x.stamp)||!(x.rev===null||uuid.test(x.rev)))return false;
  const key=x.employee+x.date;
  if(keys.has(key))return false;
  keys.add(key);
  return x.source==="local"?typeof x.reviewed==="boolean"&&typeof x.note==="string"&&x.note.length<=400:
    x.source==="connector"&&typeof x.green==="boolean"&&typeof x.registration==="string"&&typeof x.name==="string";
 });
}
async function save(pool,u,user,items){
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  const result=[];
  for(const x of [...items].sort((a,b)=>(a.employee+a.date).localeCompare(b.employee+b.date))){
   const key=[u.companyId,u.branchId,x.employee,x.date];
   const {rows:[p]}=await client.query(`SELECT ${stamp('p')} stamp,e.full_name,e.registration
    FROM employee_point_days p JOIN employees e ON e.id=p.employee_id AND e.branch_id=p.branch_id AND e.company_id=p.company_id
    WHERE p.company_id=$1 AND p.branch_id=$2 AND p.employee_id=$3 AND p.work_date=$4 AND UPPER(TRIM(e.status))='ATIVO'
    FOR UPDATE OF p`,key);
   const local=x.source==="local";
   if(!p||p.stamp!==x.stamp||(!local&&(String(p.registration)!==x.registration||p.full_name!==x.name)))
    throw Object.assign(Error("Cartão alterado. Consulte novamente."),{status:409});
   const {rows:[prev]}=await client.query(`SELECT * FROM dp_day_checks WHERE company_id=$1 AND branch_id=$2
    AND employee_id=$3 AND work_date=$4 AND card_stamp=$5 ORDER BY seq DESC LIMIT 1`,[...key,x.stamp]);
   if((prev?.id??null)!==x.rev)throw Object.assign(Error("Revisão alterada. Recarregue a consulta."),{status:409});
   const {rows:[saved]}=await client.query(`INSERT INTO dp_day_checks
    (company_id,branch_id,employee_id,work_date,card_stamp,created_by,source,reviewed,note,senior_checked,checked_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $7='connector' THEN NOW() ELSE $11::timestamptz END)
    RETURNING employee_id,work_date::text AS work_date,id AS rev,reviewed,note,senior_checked,checked_at`,
    [...key,x.stamp,user,x.source,local?x.reviewed:(x.green===false&&prev?.senior_checked===true?false:prev?.reviewed??false),
     local?x.note.trim():prev?.note??"",local?prev?.senior_checked??null:x.green,prev?.checked_at??null]);
   result.push(saved);
  }
  await client.query("COMMIT");return result;
 }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
}
module.exports={stamp,join,validate,save};
