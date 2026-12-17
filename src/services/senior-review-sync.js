"use strict";
const checks=require("./daily-checks");
const clean=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g," ").toUpperCase();
const reg=s=>String(s??"").replace(/^0+/,"");
function verifiedRows(cards,matched,start,end){
 const rows=[];
 if(!Array.isArray(cards))return rows;
 const index=new Map();
 for(const {system} of matched){
  const id=reg(system.registration);
  index.set(id,index.has(id)?null:system);
 }
 const seen=new Set(),dup=new Set();
 for(const c of cards){
  const id=reg(c?.registration);
  if(seen.has(id))dup.add(id);
  seen.add(id);
 }
 for(const c of cards){
  const id=reg(c?.registration),e=index.get(id);
  if(!e||!id||dup.has(id)||!clean(c.name)||clean(c.name)!==clean(e.full_name)||!Array.isArray(c.days)||c.days.length>40)continue;
  if(new Set(c.days.map(d=>d?.date)).size!==c.days.length)continue;
  for(const d of c.days){
   if(typeof d?.green!=="boolean"||typeof d.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||
      d.date<start||d.date>end||!Number.isFinite(Date.parse(d.date))||new Date(d.date).toISOString().slice(0,10)!==d.date)continue;
   rows.push({employee:e.id,day:d.date,green:d.green});
  }
 }
 return rows;
}
const material=`jsonb_build_array(p.schedule_code,p.markings,p.point_state,p.occurrence,p.absence_minutes,
 p.work_minutes,p.bh_negative_minutes,p.bh_positive_minutes,p.bh_validated,p.he_100_minutes,p.travel_minutes,p.night_additional_minutes)`;
async function before(client,ids,company,branch,start,end){
 const scope=[ids,company,branch,start,end];
 const where="p.employee_id=ANY($1::uuid[]) AND p.company_id=$2 AND p.branch_id=$3 AND p.work_date BETWEEN $4 AND $5";
 await client.query("SELECT p.id FROM employee_point_days p WHERE "+where+" ORDER BY employee_id,work_date FOR UPDATE",scope);
 await client.query(`CREATE TEMP TABLE prior_review ON COMMIT DROP AS
 SELECT p.employee_id,p.work_date,${material} AS material,dc.reviewed,dc.note,dc.senior_checked,dc.checked_at
 FROM employee_point_days p ${checks.join} WHERE ${where} AND dc.id IS NOT NULL`,scope);
}
async function after(client,importId,company,branch,user,rows){
 await client.query(`WITH observed AS (
 SELECT * FROM jsonb_to_recordset($5::jsonb) AS d(employee uuid,day date,green boolean)
 )
 INSERT INTO dp_day_checks(company_id,branch_id,employee_id,work_date,card_stamp,created_by,source,reviewed,note,senior_checked,checked_at)
 SELECT p.company_id,p.branch_id,p.employee_id,p.work_date,${checks.stamp("p")},$4,'connector',
 CASE WHEN old.senior_checked IS TRUE AND o.green IS FALSE THEN false ELSE COALESCE(old.reviewed,false) END,
 COALESCE(old.note,''),COALESCE(o.green,old.senior_checked),CASE WHEN o.green IS NOT NULL THEN NOW() ELSE old.checked_at END
 FROM employee_point_days p
 LEFT JOIN prior_review old ON old.employee_id=p.employee_id AND old.work_date=p.work_date AND old.material=${material}
 LEFT JOIN observed o ON o.employee=p.employee_id AND o.day=p.work_date
 WHERE p.import_id=$1 AND p.company_id=$2 AND p.branch_id=$3
 AND p.work_date<(NOW() AT TIME ZONE 'America/Sao_Paulo')::date
 AND (old.senior_checked IS NOT NULL OR old.reviewed IS TRUE OR COALESCE(old.note,'')<>'' OR
 (o.green IS NOT NULL AND (p.absence_minutes>0 OR p.point_state IN ('FALTA','ABSENT','REVIEW','NO_MARKINGS') OR p.occurrence ~* 'falta')))
 `,[importId,company,branch,user,JSON.stringify(rows)]);
 const {rows:[coverage]}=await client.query(`SELECT count(*)::int AS total,
 COUNT(*) FILTER(WHERE dc.checked_at=NOW() AND dc.senior_checked IS NOT NULL)::int AS fresh
 FROM employee_point_days p ${checks.join}
 WHERE p.import_id=$1 AND p.company_id=$2 AND p.branch_id=$3
 AND p.work_date<(NOW() AT TIME ZONE 'America/Sao_Paulo')::date
 AND (p.absence_minutes>0 OR p.point_state IN ('FALTA','ABSENT','REVIEW','NO_MARKINGS') OR p.occurrence ~* 'falta')`,[importId,company,branch]);
 return coverage;
}
module.exports={before,after,verifiedRows};
