const express=require("express");
const pool=require("../db/pool");
const {authenticate,applyScope,requirePermission,requireOccurrencesAccess}=require("../middleware/auth");
const DashboardAlerts=require("../lib/dashboard-alerts");
const OccurrencesManagement=require("../lib/occurrences-management");
const audit=require("../db/audit");
const {readSources:readDpSources}=require("../services/daily-dp-sheets");
const router=express.Router();
router.use(authenticate,applyScope,requirePermission("dashboard.view"));
router.use(require("../middleware/validate-filters").validateFilters);

function parseBhBreakdown(occurrence){
  const text=String(occurrence||"").split(" | ")[0].trim();
  if(!/(^|[^A-Z])BH([^A-Z]|$)/i.test(text))return {positive:0,negative:0,net:0};
  const times=[...text.matchAll(/(?:^|\s)((?:[01]\d|2[0-3]):[0-5]\d)(?=\s|$)/g)].map(m=>m[1]);
  const toMinutes=value=>{const [h,m]=String(value||"00:00").split(":").map(Number);return (h||0)*60+(m||0);};
  let positive=0,negative=0;

  // O Cartão Senior imprime as colunas nesta ordem:
  // Trabalho | BH - | BH + | HE 100% | Falta | Ad. Not | Viagem.
  // A ocorrência armazenada perde os espaços das colunas, portanto a posição
  // dos totais precisa respeitar essa ordem: o primeiro total é o total trabalhado.
  // Em BH 50%, quando existem quatro ou mais totais, o segundo é BH - e o
  // terceiro é BH +. Com dois/três totais, o segundo é o BH + (o terceiro,
  // quando "Noturnas", é adicional noturno). Quando a ocorrência traz apenas
  // um único total após "BH 50%" é somente a coluna Trabalho. Sem uma segunda
  // duração não existe valor de BH+ a lançar. Essa trava evita transformar jornadas
  // como 06:51/07:20/08:00 em banco positivo. Em BH (-), o segundo total é BH -;
  // em Folga BH há somente o próprio saldo.
  if(/BH\s*\(-\)/i.test(text)){
    if(times.length===1)negative=toMinutes(times[0]);
    else if(times.length>=2)negative=toMinutes(times[1]);
  }else{
    if(times.length>=4){
      negative=toMinutes(times[1]);
      positive=toMinutes(times[2]);
    }else if(times.length>=2){
      positive=toMinutes(times[1]);
    }else if(times.length===1){
      // Senior: único total = Trabalho; BH+ está vazio.
      positive=0;
    }
  }
  return {positive,negative,net:positive-negative};
}

function parseBhMinutes(occurrence){
  return parseBhBreakdown(occurrence).net;
}

function formatBhMinutes(minutes){
  const value=Math.round(Number(minutes)||0);
  const sign=value>0?"+":value<0?"-":"";
  const abs=Math.abs(value);
  return `${sign}${String(Math.floor(abs/60)).padStart(2,"0")}:${String(abs%60).padStart(2,"0")}`;
}

router.get("/summary",async(req,res,next)=>{
  try{
    if(req.scope.isAdmin){
      const [employees,companies,branches,users,missingShift]=await Promise.all([
        pool.query("SELECT COUNT(*)::int total FROM employees WHERE status='ATIVO'"),
        pool.query("SELECT COUNT(*)::int total FROM companies WHERE active=TRUE"),
        pool.query("SELECT COUNT(*)::int total FROM branches WHERE active=TRUE"),
        pool.query("SELECT COUNT(*)::int total FROM users WHERE active=TRUE"),
        pool.query("SELECT COUNT(*)::int total FROM employees WHERE status='ATIVO' AND shift_id IS NULL")
      ]);
      return res.json({
        employees:employees.rows[0].total,
        companies:companies.rows[0].total,
        branches:branches.rows[0].total,
        users:users.rows[0].total,
        missingShift:missingShift.rows[0].total
      });
    }
    const params=[req.scope.companyId,req.scope.branchIds];
    const [employees,branches,missingShift]=await Promise.all([
      pool.query("SELECT COUNT(*)::int total FROM employees WHERE status='ATIVO' AND company_id=$1 AND branch_id=ANY($2::uuid[])",params),
      pool.query("SELECT COUNT(*)::int total FROM branches WHERE active=TRUE AND company_id=$1 AND id=ANY($2::uuid[])",params),
      pool.query("SELECT COUNT(*)::int total FROM employees WHERE status='ATIVO' AND shift_id IS NULL AND company_id=$1 AND branch_id=ANY($2::uuid[])",params)
    ]);
    res.json({
      employees:employees.rows[0].total,
      companies:req.scope.companyId?1:0,
      branches:branches.rows[0].total,
      users:1,
      missingShift:missingShift.rows[0].total
    });
  }catch(error){next(error);}
});

router.get("/alerts",async(req,res,next)=>{
  try{
    const month=String(req.query.month||"");
    if(!/^\d{4}-\d{2}$/.test(month)){
      return res.status(400).json({error:"Informe o mês no formato AAAA-MM."});
    }

    const employeeParams=[];
    let employeeScope="";
    if(!req.scope.isAdmin){
      employeeParams.push(req.scope.companyId,req.scope.branchIds);
      employeeScope=" AND e.company_id=$1 AND e.branch_id=ANY($2::uuid[])";
    }

    const {rows:employees}=await pool.query(`
      SELECT
        e.id,e.company_id,e.branch_id,e.full_name,e.registration,
        c.trade_name company_name,b.name branch_name,
        s.name shift_name,
        COALESCE(e.report_policy_override,jbp.report_policy,j.report_policy,'PENDING') report_policy
      FROM employees e
      JOIN companies c ON c.id=e.company_id
      JOIN branches b ON b.id=e.branch_id
      LEFT JOIN shifts s ON s.id=e.shift_id AND s.active=TRUE
      LEFT JOIN job_roles j ON j.id=e.job_role_id
      LEFT JOIN job_role_branch_report_policies jbp
        ON jbp.job_role_id=e.job_role_id AND jbp.branch_id=e.branch_id
      WHERE UPPER(TRIM(COALESCE(e.status,'')))='ATIVO'
        ${employeeScope}
      ORDER BY c.trade_name,b.name,e.full_name
    `,employeeParams);

    const importParams=[month];
    let importScope="";
    if(!req.scope.isAdmin){
      importParams.push(req.scope.companyId,req.scope.branchIds);
      importScope=" AND i.company_id=$2 AND i.branch_id=ANY($3::uuid[])";
    }
    const {rows:imports}=await pool.query(`
      SELECT DISTINCT i.company_id,i.branch_id
      FROM employee_imports i
      WHERE i.import_type='PONTO_SENIOR'
        AND COALESCE(i.details->'period'->>'start','') ~ '^\\d{4}-\\d{2}-\\d{2}$'
        AND COALESCE(i.details->'period'->>'end','') ~ '^\\d{4}-\\d{2}-\\d{2}$'
        AND EXISTS (
          SELECT 1 FROM employee_point_days coverage
          WHERE coverage.import_id=i.id
            AND coverage.work_date>=($1 || '-01')::date
            AND coverage.work_date<(($1 || '-01')::date + INTERVAL '1 month')
        )
        ${importScope}
    `,importParams);

    const pointParams=[`${month}-01`];
    let pointScope="";
    if(!req.scope.isAdmin){
      pointParams.push(req.scope.companyId,req.scope.branchIds);
      pointScope=" AND p.company_id=$2 AND p.branch_id=ANY($3::uuid[])";
    }
    const {rows:pointRows}=await pool.query(`
      SELECT DISTINCT p.employee_id
      FROM employee_point_days p
      WHERE p.work_date>=($1::date - INTERVAL '1 day')
        AND p.work_date<($1::date + INTERVAL '1 month')
        ${pointScope}
    `,pointParams);

    const {rows:thermalRows}=await pool.query(`
      SELECT setting_value
      FROM system_settings
      WHERE setting_key='thermal-rest' AND company_id IS NULL AND branch_id IS NULL
      ORDER BY updated_at DESC,id DESC
      LIMIT 1
    `);
    const thermalConfig=thermalRows[0]?.setting_value||{};
    const alerts=DashboardAlerts.classify({
      employees,
      imports,
      pointRows,
      thermalConfig
    });
    res.json({month,...alerts});
  }catch(error){next(error);}
});

router.get("/operations",async(req,res,next)=>{
  try{
    const month=String(req.query.month||"");
    if(!/^\d{4}-\d{2}$/.test(month)){
      return res.status(400).json({error:"Informe o mês no formato AAAA-MM."});
    }

    const params=[month];
    let scope="";
    if(!req.scope.isAdmin){
      params.push(req.scope.companyId,req.scope.branchIds);
      scope=" AND i.company_id=$2 AND i.branch_id=ANY($3::uuid[])";
    }

    const {rows:imports}=await pool.query(`
      SELECT i.id,i.file_name,i.total_found,i.total_updated,i.total_not_found,
             i.details,i.created_at,c.trade_name company_name,b.name branch_name
      FROM employee_imports i
      LEFT JOIN companies c ON c.id=i.company_id
      LEFT JOIN branches b ON b.id=i.branch_id
      WHERE i.import_type='PONTO_SENIOR'
        AND COALESCE(i.details->'period'->>'start','') ~ '^\\d{4}-\\d{2}-\\d{2}$'
        AND COALESCE(i.details->'period'->>'end','') ~ '^\\d{4}-\\d{2}-\\d{2}$'
        AND EXISTS (
          SELECT 1 FROM employee_point_days coverage
          WHERE coverage.import_id=i.id
            AND coverage.work_date>=($1 || '-01')::date
            AND coverage.work_date<(($1 || '-01')::date + INTERVAL '1 month')
        )
        ${scope}
      ORDER BY i.created_at DESC
    `,params);

    const pointParams=[`${month}-01`];
    let pointScope="";
    if(!req.scope.isAdmin){
      pointParams.push(req.scope.companyId,req.scope.branchIds);
      pointScope=" AND p.company_id=$2 AND p.branch_id=ANY($3::uuid[])";
    }
    const {rows:pointSummary}=await pool.query(`
      SELECT
        COUNT(DISTINCT p.employee_id)::int employees_with_point,
        COUNT(*)::int point_days,
        COUNT(*) FILTER(WHERE p.eligible_for_automatic_rest=TRUE)::int eligible_days,
        COUNT(*) FILTER(WHERE p.point_state='REVIEW')::int review_days
      FROM employee_point_days p
      WHERE p.work_date>=($1::date - INTERVAL '1 day')
        AND p.work_date<($1::date + INTERVAL '1 month')
        ${pointScope}
    `,pointParams);

    const latest=imports[0]||null;
    res.json({
      month,
      point:{
        imports:imports.length,
        employees:pointSummary[0]?.employees_with_point||0,
        days:pointSummary[0]?.point_days||0,
        eligibleDays:pointSummary[0]?.eligible_days||0,
        reviewDays:pointSummary[0]?.review_days||0,
        lastImport:latest?{
          fileName:latest.file_name,
          createdAt:latest.created_at,
          companyName:latest.company_name||"-",
          branchName:latest.branch_name||"-",
          found:latest.total_found||0,
          located:latest.total_updated||0,
          notFound:latest.total_not_found||0
        }:null
      }
    });
  }catch(error){next(error);}
});

router.get("/competence-compare",async(req,res,next)=>{
  try{
    const months=[String(req.query.monthA||""),String(req.query.monthB||"")];
    if(months.some(month=>!/^\d{4}-\d{2}$/.test(month))){
      return res.status(400).json({error:"Informe as duas competências no formato AAAA-MM."});
    }

    async function snapshot(month){
      const importParams=[month];
      let importScope="";
      if(!req.scope.isAdmin){
        importParams.push(req.scope.companyId,req.scope.branchIds);
        importScope=" AND i.company_id=$2 AND i.branch_id=ANY($3::uuid[])";
      }
      const {rows:imports}=await pool.query(`
        SELECT DISTINCT i.company_id,i.branch_id
        FROM employee_imports i
        WHERE i.import_type='PONTO_SENIOR'
          AND EXISTS (
          SELECT 1 FROM employee_point_days coverage
          WHERE coverage.import_id=i.id
            AND coverage.work_date>=($1 || '-01')::date
            AND coverage.work_date<(($1 || '-01')::date + INTERVAL '1 month')
        )
          ${importScope}
      `,importParams);

      const pointParams=[`${month}-01`];
      let pointScope="";
      if(!req.scope.isAdmin){
        pointParams.push(req.scope.companyId,req.scope.branchIds);
        pointScope=" AND p.company_id=$2 AND p.branch_id=ANY($3::uuid[])";
      }
      const {rows:summary}=await pool.query(`
        SELECT
          COUNT(DISTINCT p.employee_id)::int employees,
          COUNT(*)::int days,
          COUNT(*) FILTER(WHERE p.eligible_for_automatic_rest=TRUE)::int eligible_days,
          COUNT(*) FILTER(WHERE p.point_state='REVIEW')::int review_days,
          COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('FALTA','ABSENT'))::int absence_days,
          COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('FERIAS','FÉRIAS','VACATION'))::int vacation_days,
          COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('ATESTADO','MEDICAL'))::int medical_days
        FROM employee_point_days p
        WHERE p.work_date>=($1::date - INTERVAL '1 day')
          AND p.work_date<($1::date + INTERVAL '1 month')
          ${pointScope}
      `,pointParams);

      const {rows:states}=await pool.query(`
        SELECT UPPER(COALESCE(p.point_state,'OUTRO')) state,COUNT(*)::int total
        FROM employee_point_days p
        WHERE p.work_date>=($1::date - INTERVAL '1 day')
          AND p.work_date<($1::date + INTERVAL '1 month')
          ${pointScope}
        GROUP BY UPPER(COALESCE(p.point_state,'OUTRO'))
        ORDER BY total DESC
      `,pointParams);

      return {
        month,
        imports:imports.length,
        employees:summary[0]?.employees||0,
        days:summary[0]?.days||0,
        eligibleDays:summary[0]?.eligible_days||0,
        reviewDays:summary[0]?.review_days||0,
        absenceDays:summary[0]?.absence_days||0,
        vacationDays:summary[0]?.vacation_days||0,
        medicalDays:summary[0]?.medical_days||0,
        states
      };
    }

    const [a,b]=await Promise.all(months.map(snapshot));
    res.json({a,b});
  }catch(error){next(error);}
});

router.get("/occurrences",requireOccurrencesAccess,async(req,res,next)=>{
  try{
    const month=String(req.query.month||"");
    const companyId=String(req.query.companyId||"").trim();
    const branchId=String(req.query.branchId||"").trim();
    if(!/^\d{4}-\d{2}$/.test(month))return res.status(400).json({error:"Informe a competência no formato AAAA-MM."});

    const params=[`${month}-01`];
    const filters=[];
    if(!req.scope.isAdmin){
      params.push(req.scope.companyId); filters.push(`p.company_id=$${params.length}`);
      params.push(req.scope.branchIds); filters.push(`p.branch_id=ANY($${params.length}::uuid[])`);
    }
    if(companyId){params.push(companyId);filters.push(`p.company_id=$${params.length}::uuid`);}
    if(branchId){params.push(branchId);filters.push(`p.branch_id=$${params.length}::uuid`);}
    const pointFilter=filters.length?` AND ${filters.join(" AND ")}`:"";

    const {rows}=await pool.query(`
      SELECT
        e.id employee_id,e.full_name,e.registration,e.shift_id,
        c.id company_id,c.trade_name company_name,b.id branch_id,b.name branch_name,
        s.name shift_name,s.senior_code shift_senior_code,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,''))='FOLGA')::int days_off,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('FALTA','ABSENT'))::int absences,
        COUNT(*) FILTER(WHERE COALESCE(p.bh_positive_minutes,0)>0 OR COALESCE(p.bh_negative_minutes,0)>0)::int bank_hours,
        COALESCE(SUM(CASE WHEN p.bh_validated THEN COALESCE(p.bh_positive_minutes,0) ELSE 0 END),0)::int bh_positive_minutes,
        COALESCE(SUM(CASE WHEN p.bh_validated THEN COALESCE(p.bh_negative_minutes,0) ELSE 0 END),0)::int bh_negative_minutes,
        COUNT(*) FILTER(WHERE p.bh_validated=FALSE)::int bh_unvalidated_days,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('ATESTADO','MEDICAL'))::int medical,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('FERIAS','FÉRIAS','VACATION'))::int vacations,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,''))='DSR')::int dsr,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('LICENCA','LICENÇA','LICENSE'))::int licenses,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('AFASTAMENTO','LEAVE'))::int leaves,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,''))='COMPENSADO')::int compensated,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,''))='CURSO')::int courses,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('OBITO','ÓBITO'))::int bereavement,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,'')) IN ('REVIEW','NO_MARKINGS'))::int review_days,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.occurrence,'')) ~ 'SA[ÍI]DA[[:space:]]+ANTECIPADA')::int early_exits,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,''))='WORKED')::int worked_days,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,''))='WORKED' AND jsonb_array_length(COALESCE(p.markings,'[]'::jsonb)) IN (2,4))::int complete_work_days,
        COUNT(*) FILTER(WHERE UPPER(COALESCE(p.point_state,''))='WORKED' AND jsonb_array_length(COALESCE(p.markings,'[]'::jsonb))=4)::int interval_days
      FROM employee_point_days p
      JOIN employees e ON e.id=p.employee_id
      JOIN companies c ON c.id=p.company_id JOIN branches b ON b.id=p.branch_id
      LEFT JOIN shifts s ON s.id=e.shift_id
      WHERE p.work_date >= $1::date AND p.work_date < ($1::date + INTERVAL '1 month') ${pointFilter}
      GROUP BY e.id,e.full_name,e.registration,e.shift_id,c.id,c.trade_name,b.id,b.name,s.name,s.senior_code
      ORDER BY c.trade_name,b.name,COALESCE(s.name,''),e.full_name
    `,params);

    const settingParams=[]; const settingFilters=["ss.setting_key='occurrences-management'"];
    if(companyId){settingParams.push(companyId);settingFilters.push(`ss.company_id=$${settingParams.length}::uuid`);}
    if(branchId){settingParams.push(branchId);settingFilters.push(`ss.branch_id=$${settingParams.length}::uuid`);}
    const {rows:settingRows}=await pool.query(`SELECT ss.company_id,ss.branch_id,ss.setting_value FROM system_settings ss WHERE ${settingFilters.join(" AND ")} ORDER BY ss.updated_at DESC`,settingParams);
    const configs=new Map();
    for(const item of settingRows){
      const unitKey=`${item.company_id||""}|${item.branch_id||""}`;
      if(!configs.has(unitKey))configs.set(unitKey,item.setting_value||{});
    }
    const coordinatorEmployeeIds=[...new Set(settingRows.flatMap(item=>[
      ...(Array.isArray(item.setting_value?.coordinators)?item.setting_value.coordinators.map(coordinator=>coordinator.employeeId):[]),
      ...Object.values(item.setting_value?.shiftCoordinators||{}).map(coordinator=>coordinator?.id),
      ...Object.values(item.setting_value?.employeeCoordinators||{}).map(coordinator=>coordinator?.id)
    ]).filter(value=>OccurrencesManagement.UUID.test(String(value||""))))];
    const coordinatorEmployees=coordinatorEmployeeIds.length?await pool.query("SELECT id,full_name,company_id,branch_id FROM employees WHERE id=ANY($1::uuid[])",[coordinatorEmployeeIds]):{rows:[]};
    for(const row of rows){
      const cfg=configs.get(`${row.company_id}|${row.branch_id}`)||{};
      const localEmployees=coordinatorEmployees.rows.filter(employee=>employee.company_id===row.company_id&&employee.branch_id===row.branch_id);
      const employeeCoordinator=OccurrencesManagement.resolveCoordinator(cfg,cfg.employeeCoordinators?.[row.employee_id],localEmployees);
      const shiftCoordinator=row.shift_id?OccurrencesManagement.resolveCoordinator(cfg,cfg.shiftCoordinators?.[row.shift_id],localEmployees):null;
      row.coordinator=employeeCoordinator||shiftCoordinator||null;
      row.coordinator_source=employeeCoordinator?"COLABORADOR":shiftCoordinator?"TURNO":null;
      const absences=Number(row.absences||0);
      const bankHours=Number(row.bank_hours||0);
      const bhPositiveMinutes=Number(row.bh_positive_minutes||0);
      const bhNegativeMinutes=Number(row.bh_negative_minutes||0);
      const bhNetMinutes=bhPositiveMinutes-bhNegativeMinutes;
      row.bh_validated=Number(row.bh_unvalidated_days||0)===0;
      row.bh_net_minutes=bhNetMinutes;
      row.bh_positive_minutes=bhPositiveMinutes;
      row.bh_negative_minutes=bhNegativeMinutes;
      row.bh_net=formatBhMinutes(bhNetMinutes);
      row.bh_positive=formatBhMinutes(bhPositiveMinutes);
      row.bh_negative=bhNegativeMinutes?`-${formatBhMinutes(bhNegativeMinutes).replace(/^[-+]/,'')}`:'00:00';
      const reviews=Number(row.review_days||0);
      const earlyExits=Number(row.early_exits||0);
      const workedDays=Number(row.worked_days||0);
      const completeWorkDays=Number(row.complete_work_days||0);
      const incompleteDays=Math.max(0,workedDays-completeWorkDays);
      // Semáforo gerencial calibrado: ocorrências justificadas continuam
      // informativas. BH passa a ser analisado pelo tempo real acumulado, e
      // não pela simples quantidade de dias em que a Senior escreveu "BH".
      // Tolerância inicial: até 30 min líquidos não agrava o indicador.
      // Positivo: atenção acima de 30 min e crítico a partir de 10h.
      // Negativo: atenção acima de 30 min e crítico a partir de 4h.
      const critical=[]; const attention=[];
      if(absences>=2)critical.push(`${absences} faltas`); else if(absences===1)attention.push('1 falta');
      if(earlyExits>=3)critical.push(`${earlyExits} saídas antecipadas`); else if(earlyExits>0)attention.push(`${earlyExits} saída${earlyExits===1?'':'s'} antecipada${earlyExits===1?'':'s'}`);
      if(reviews>=3)critical.push(`${reviews} dias para revisão`); else if(reviews>0)attention.push(`${reviews} dia${reviews===1?'':'s'} para revisão`);
      if(incompleteDays>=3)critical.push(`${incompleteDays} jornadas incompletas`); else if(incompleteDays>0)attention.push(`${incompleteDays} jornada${incompleteDays===1?'':'s'} incompleta${incompleteDays===1?'':'s'}`);
      if(bhNegativeMinutes>=240)critical.push(`BH negativo ${row.bh_negative}`);
      else if(bhPositiveMinutes>=600)critical.push(`BH positivo ${row.bh_positive}`);
      else if(Math.abs(bhNetMinutes)>30||bhPositiveMinutes>30||bhNegativeMinutes>30)attention.push(`BH ${row.bh_net}`);
      row.indicator_status=critical.length?'RED':attention.length?'YELLOW':'GREEN';
      row.indicator_reasons=critical.length?critical:attention;
      row.incomplete_days=incompleteDays;
      row.green_eligible=row.indicator_status==='GREEN';
    }

    const summary=rows.reduce((acc,row)=>{
      for(const key of ["days_off","absences","bank_hours","medical","vacations","dsr","licenses","leaves","compensated","courses","bereavement","review_days"])acc[key]=(acc[key]||0)+Number(row[key]||0);
      acc.bh_positive_minutes=(acc.bh_positive_minutes||0)+Number(row.bh_positive_minutes||0);
      acc.bh_negative_minutes=(acc.bh_negative_minutes||0)+Number(row.bh_negative_minutes||0);
      acc.bh_net_minutes=(acc.bh_net_minutes||0)+Number(row.bh_net_minutes||0);
      return acc;
    },{});
    summary.bh_positive=formatBhMinutes(summary.bh_positive_minutes||0);
    summary.bh_negative=(summary.bh_negative_minutes||0)?`-${formatBhMinutes(summary.bh_negative_minutes).replace(/^[-+]/,'')}`:'00:00';
    summary.bh_net=formatBhMinutes(summary.bh_net_minutes||0);

    // Beta.56 — relação oficial de turnos ativos no escopo selecionado.
    // Não depende de existir BH+/BH-/outra ocorrência na competência.
    const shiftParams=[]; const shiftFilters=["UPPER(TRIM(COALESCE(e.status,'')))='ATIVO'","e.shift_id IS NOT NULL"];
    if(!req.scope.isAdmin){
      shiftParams.push(req.scope.companyId); shiftFilters.push(`e.company_id=$${shiftParams.length}::uuid`);
      shiftParams.push(req.scope.branchIds); shiftFilters.push(`e.branch_id=ANY($${shiftParams.length}::uuid[])`);
    }
    if(companyId){shiftParams.push(companyId);shiftFilters.push(`e.company_id=$${shiftParams.length}::uuid`);}
    if(branchId){shiftParams.push(branchId);shiftFilters.push(`e.branch_id=$${shiftParams.length}::uuid`);}
    const {rows:availableShifts}=await pool.query(`
      SELECT DISTINCT s.id,s.name
      FROM employees e
      JOIN shifts s ON s.id=e.shift_id
      WHERE ${shiftFilters.join(' AND ')}
      ORDER BY s.name
    `,shiftParams);

    const importParams=[month]; const importFilters=[];
    if(!req.scope.isAdmin){importParams.push(req.scope.companyId);importFilters.push(`i.company_id=$${importParams.length}`);importParams.push(req.scope.branchIds);importFilters.push(`i.branch_id=ANY($${importParams.length}::uuid[])`);}
    if(companyId){importParams.push(companyId);importFilters.push(`i.company_id=$${importParams.length}::uuid`);}
    if(branchId){importParams.push(branchId);importFilters.push(`i.branch_id=$${importParams.length}::uuid`);}
    const importFilter=importFilters.length?` AND ${importFilters.join(" AND ")}`:"";
    const {rows:imports}=await pool.query(`
      SELECT DISTINCT i.company_id,i.branch_id,c.trade_name company_name,b.name branch_name,
        ip.period->>'start' period_start,ip.period->>'end' period_end
      FROM employee_imports i LEFT JOIN companies c ON c.id=i.company_id LEFT JOIN branches b ON b.id=i.branch_id
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(i.details->'periods')='array' THEN i.details->'periods'
        ELSE jsonb_build_array(i.details->'period') END
      ) ip(period)
      WHERE i.import_type='PONTO_SENIOR'
        AND COALESCE(ip.period->>'start','') ~ '^\\d{4}-\\d{2}-\\d{2}$'
        AND COALESCE(ip.period->>'end','') ~ '^\\d{4}-\\d{2}-\\d{2}$'
        AND LEFT(ip.period->>'start',7)<=$1 AND LEFT(ip.period->>'end',7)>=$1
        AND EXISTS (
          SELECT 1 FROM employee_point_days coverage
          WHERE coverage.import_id=i.id
            AND coverage.work_date>=($1 || '-01')::date
            AND coverage.work_date<(($1 || '-01')::date + INTERVAL '1 month')
        )
        ${importFilter} ORDER BY company_name,branch_name
    `,importParams);
    res.json({month,companyId:companyId||null,branchId:branchId||null,summary,employees:rows,available_shifts:availableShifts,imports});
  }catch(error){next(error);}
});

router.get("/occurrences/journey",requireOccurrencesAccess,async(req,res,next)=>{
  try{
    const month=String(req.query.month||""); const employeeId=String(req.query.employeeId||"").trim();
    if(!/^\d{4}-\d{2}$/.test(month)||!employeeId)return res.status(400).json({error:"Informe competência e colaborador."});
    const params=[employeeId,`${month}-01`];
    let scope="";
    if(!req.scope.isAdmin){params.push(req.scope.companyId,req.scope.branchIds);scope=` AND p.company_id=$3 AND p.branch_id=ANY($4::uuid[])`;}
    const {rows}=await pool.query(`
      SELECT p.work_date,p.schedule_code,p.markings,p.point_state,p.occurrence,p.eligible_for_automatic_rest,
             p.work_minutes,p.bh_positive_minutes,p.bh_negative_minutes,p.he_100_minutes,p.absence_minutes,p.night_additional_minutes,p.travel_minutes,p.bh_source,p.bh_validated,
             e.full_name,e.registration,s.name shift_name,s.description shift_description
      FROM employee_point_days p JOIN employees e ON e.id=p.employee_id LEFT JOIN shifts s ON s.id=e.shift_id
      WHERE p.employee_id=$1::uuid AND p.work_date >= $2::date AND p.work_date < ($2::date + INTERVAL '1 month') ${scope}
      ORDER BY p.work_date
    `,params);
    for(const row of rows){
      const positive=row.bh_validated?Number(row.bh_positive_minutes||0):0;
      const negative=row.bh_validated?Number(row.bh_negative_minutes||0):0;
      const net=positive-negative;
      row.bh_positive_minutes=positive;
      row.bh_negative_minutes=negative;
      row.bh_net_minutes=net;
      row.bh_positive=formatBhMinutes(positive);
      row.bh_negative=negative?`-${formatBhMinutes(negative).replace(/^[-+]/,'')}`:'00:00';
      row.bh_net=formatBhMinutes(net);
      row.bh_confidence=row.bh_validated?'VALIDATED':'UNVERIFIED';
    }
    res.json({month,employeeId,days:rows});
  }catch(error){next(error);}
});

router.get("/occurrences/journeys",requireOccurrencesAccess,async(req,res,next)=>{
  try{
    const month=String(req.query.month||"");
    const companyId=String(req.query.companyId||"").trim();
    const branchId=String(req.query.branchId||"").trim();
    if(!/^\d{4}-\d{2}$/.test(month))return res.status(400).json({error:"Informe a competência no formato AAAA-MM."});
    const params=[`${month}-01`];
    const filters=[];
    if(!req.scope.isAdmin){
      params.push(req.scope.companyId); filters.push(`p.company_id=$${params.length}`);
      params.push(req.scope.branchIds); filters.push(`p.branch_id=ANY($${params.length}::uuid[])`);
    }
    if(companyId){params.push(companyId);filters.push(`p.company_id=$${params.length}::uuid`);}
    if(branchId){params.push(branchId);filters.push(`p.branch_id=$${params.length}::uuid`);}
    const scope=filters.length?` AND ${filters.join(" AND ")}`:"";
    const {rows}=await pool.query(`
      SELECT p.employee_id,p.work_date,p.schedule_code,p.markings,p.point_state,p.occurrence,p.eligible_for_automatic_rest,
             p.work_minutes,p.bh_positive_minutes,p.bh_negative_minutes,p.he_100_minutes,p.absence_minutes,p.night_additional_minutes,p.travel_minutes,p.bh_source,p.bh_validated,
             e.full_name,e.registration,e.shift_id,s.name shift_name,s.description shift_description
      FROM employee_point_days p
      JOIN employees e ON e.id=p.employee_id
      LEFT JOIN shifts s ON s.id=e.shift_id
      WHERE p.work_date >= $1::date AND p.work_date < ($1::date + INTERVAL '1 month') ${scope}
      ORDER BY e.full_name,p.work_date
    `,params);
    for(const row of rows){
      const positive=row.bh_validated?Number(row.bh_positive_minutes||0):0;
      const negative=row.bh_validated?Number(row.bh_negative_minutes||0):0;
      const net=positive-negative;
      row.bh_positive_minutes=positive;
      row.bh_negative_minutes=negative;
      row.bh_net_minutes=net;
      row.bh_positive=formatBhMinutes(positive);
      row.bh_negative=negative?`-${formatBhMinutes(negative).replace(/^[-+]/,'')}`:'00:00';
      row.bh_net=formatBhMinutes(net);
      row.bh_confidence=row.bh_validated?'VALIDATED':'UNVERIFIED';
    }
    res.json({month,days:rows});
  }catch(error){next(error);}
});

async function assertManagementUnit(req,companyId,branchId,db=pool,lock=false){
  if(!OccurrencesManagement.UUID.test(companyId)||!OccurrencesManagement.UUID.test(branchId)){
    throw Object.assign(new Error("Selecione empresa e filial válidas para gerenciar as equipes."),{status:400});
  }
  if(!req.scope.isAdmin&&(companyId!==String(req.scope.companyId).toLowerCase()||!req.scope.branchIds.map(value=>String(value).toLowerCase()).includes(branchId))){
    throw Object.assign(new Error("Filial fora do seu escopo."),{status:403});
  }
  const {rows}=await db.query(`SELECT b.id FROM branches b JOIN companies c ON c.id=b.company_id
    WHERE c.id=$1::uuid AND b.id=$2::uuid ${lock?'FOR UPDATE OF b':''}`,[companyId,branchId]);
  if(!rows.length)throw Object.assign(new Error("A filial não pertence à empresa selecionada."),{status:400});
}

async function managementCatalog(db,companyId,branchId){
  const [employees,shifts]=await Promise.all([
    db.query(`SELECT e.id,e.full_name,e.registration,e.shift_id,e.status,s.name shift_name
      FROM employees e LEFT JOIN shifts s ON s.id=e.shift_id
      WHERE e.company_id=$1::uuid AND e.branch_id=$2::uuid ORDER BY e.full_name,e.id`,[companyId,branchId]),
    db.query("SELECT id,name,senior_code,active FROM shifts WHERE company_id=$1::uuid ORDER BY name,id",[companyId])
  ]);
  return {employees:employees.rows,shifts:shifts.rows};
}

router.get("/occurrences/management",requireOccurrencesAccess,async(req,res,next)=>{
  try{
    const companyId=String(req.query.companyId||"").trim().toLowerCase(),branchId=String(req.query.branchId||"").trim().toLowerCase();
    if(!companyId&&!branchId)return res.json({...OccurrencesManagement.empty(),employees:[],shifts:[],companyId:null,branchId:null});
    await assertManagementUnit(req,companyId,branchId);
    const [settings,catalog]=await Promise.all([
      pool.query("SELECT setting_value FROM system_settings WHERE company_id=$1 AND branch_id=$2 AND setting_key='occurrences-management' ORDER BY updated_at DESC,id DESC LIMIT 1",[companyId,branchId]),
      managementCatalog(pool,companyId,branchId)
    ]);
    res.json({...OccurrencesManagement.normalizeState(settings.rows[0]?.setting_value||{},catalog.employees),...catalog,companyId,branchId});
  }catch(error){next(error);}
});

router.put("/occurrences/management",requireOccurrencesAccess,async(req,res,next)=>{
  let client,committed=false;
  try{
    client=await pool.connect();
    const companyId=String(req.body?.companyId||"").trim().toLowerCase(),branchId=String(req.body?.branchId||"").trim().toLowerCase();
    await client.query('BEGIN');
    // Locking the branch also serializes the initial save, before a settings
    // row exists. Every mutation checks the version read by the browser.
    await assertManagementUnit(req,companyId,branchId,client,true);
    const existing=await client.query("SELECT id,setting_value FROM system_settings WHERE company_id=$1 AND branch_id=$2 AND setting_key='occurrences-management' ORDER BY updated_at DESC,id DESC LIMIT 1 FOR UPDATE",[companyId,branchId]);
    const catalog=await managementCatalog(client,companyId,branchId);
    const current=OccurrencesManagement.normalizeState(existing.rows[0]?.setting_value||{},catalog.employees);
    const requestedRegistry=Object.prototype.hasOwnProperty.call(req.body||{},'coordinators')?req.body.coordinators:current.coordinators;
    const candidateIds=(Array.isArray(requestedRegistry)?requestedRegistry:[]).map(entry=>String(entry?.id||'').toLowerCase()).filter(value=>OccurrencesManagement.UUID.test(value));
    const [foreignRegistry,foreignEmployees]=await Promise.all([
      client.query(`SELECT setting_value->'coordinators' coordinators FROM system_settings
        WHERE setting_key='occurrences-management' AND (company_id IS DISTINCT FROM $1::uuid OR branch_id IS DISTINCT FROM $2::uuid)`,[companyId,branchId]),
      client.query(`SELECT id FROM employees WHERE id=ANY($1::uuid[])
        AND (company_id IS DISTINCT FROM $2::uuid OR branch_id IS DISTINCT FROM $3::uuid)`,[candidateIds,companyId,branchId])
    ]);
    const forbiddenCoordinatorIds=[...foreignEmployees.rows.map(employee=>employee.id),...foreignRegistry.rows.flatMap(row=>Array.isArray(row.coordinators)?row.coordinators.map(entry=>entry.id):[])];
    const value=OccurrencesManagement.prepareUpdate(current,req.body||{},{...catalog,forbiddenCoordinatorIds});
    if(existing.rows[0])await client.query("UPDATE system_settings SET setting_value=$1::jsonb,updated_at=NOW() WHERE id=$2",[JSON.stringify(value),existing.rows[0].id]);
    else await client.query("INSERT INTO system_settings(company_id,branch_id,setting_key,setting_value) VALUES($1,$2,'occurrences-management',$3::jsonb)",[companyId,branchId,JSON.stringify(value)]);
    await client.query('COMMIT');committed=true;
    await audit(req,"UPDATE_OCCURRENCES_MANAGEMENT","system_settings",existing.rows[0]?.id||null,{companyId,branchId,version:value.version,coordinators:value.coordinators.length,shiftAssignments:Object.keys(value.shiftCoordinators).length,employeeAssignments:Object.keys(value.employeeCoordinators).length});
    res.json({ok:true,...value,...catalog,companyId,branchId});
  }catch(error){
    if(client&&!committed){try{await client.query('ROLLBACK');}catch{/* Preserve the original failure if the connection is already gone. */}}
    next(error);
  }finally{client?.release();}
});


/* Conferência DP: leitura restrita ao Master e a uma única unidade.
 * Não altera ponto, cadastros, configurações nem folha. */
const dayChecks=require("../services/daily-checks");
router.post("/occurrences/daily-review/checks",requireOccurrencesAccess,async(req,res,next)=>{
 try{
  const u=await dailyHistoryScope(req,res);if(!u)return;
  const items=req.body?.items;
  if(!dayChecks.validate(items,u))return res.status(400).json({error:"Revisão inválida ou fora do período."});
  res.set("Cache-Control","no-store");
  res.json({saved:await dayChecks.save(pool,u,req.user.sub,items)});
 }catch(e){next(e);}
});
router.get("/occurrences/daily-review/checks",requireOccurrencesAccess,async(req,res,next)=>{
 try{
  const u=await dailyHistoryScope(req,res);if(!u)return;
  const {rows}=await pool.query(`SELECT c.created_at,c.source,c.reviewed,c.note,c.senior_checked
   FROM dp_day_checks c JOIN employees e ON e.id=c.employee_id AND e.company_id=c.company_id AND e.branch_id=c.branch_id
   WHERE c.company_id=$1 AND c.branch_id=$2 AND c.employee_id::text=$3 AND c.work_date::text=$4
   AND c.work_date BETWEEN $5 AND $6 AND c.work_date<$7 ORDER BY c.seq DESC LIMIT 100`,
   [u.companyId,u.branchId,String(req.query.employee),String(req.query.date),u.start,u.end,u.today]);
  res.set("Cache-Control","no-store");res.json({history:rows});
 }catch(e){next(e);}
});
router.get("/occurrences/daily-review",requireOccurrencesAccess,async(req,res,next)=>{
  try{
    if(req.user?.role!=="ADMIN"||req.user?.isMasterAdmin!==true)return res.status(403).json({error:"Conferência integrada disponível exclusivamente ao Administrador Master durante a homologação."});
    const companyId=String(req.query.companyId||"").trim().toLowerCase(),branchId=String(req.query.branchId||"").trim().toLowerCase();
    const month=String(req.query.month||"");
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return res.status(400).json({error:"Competência inválida."});
    await assertManagementUnit(req,companyId,branchId);
    const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    const [year,mm]=month.split("-").map(Number);
    const start=new Date(Date.UTC(year,mm-2,19)).toISOString().slice(0,10);
    const end=new Date(Date.UTC(year,mm-1,18)).toISOString().slice(0,10);
    if(start>=today)return res.status(400).json({error:"Competência sem dias encerrados."});
    const [catalog,settings,points]=await Promise.all([
      pool.query(`SELECT e.id,e.full_name,e.registration,e.shift_id,e.status,e.admission_date::text admission,
        s.name shift_name,s.senior_code shift_senior_code,s.description shift_description FROM employees e LEFT JOIN shifts s ON s.id=e.shift_id
        WHERE e.company_id=$1::uuid AND e.branch_id=$2::uuid AND UPPER(TRIM(e.status))='ATIVO' ORDER BY e.full_name,e.id`,[companyId,branchId]),
      pool.query("SELECT setting_value FROM system_settings WHERE company_id=$1 AND branch_id=$2 AND setting_key='occurrences-management' ORDER BY updated_at DESC,id DESC LIMIT 1",[companyId,branchId]),
      pool.query(`SELECT p.employee_id,p.imported_at,p.work_date::text work_date,p.schedule_code,p.markings,p.point_state,p.occurrence,
        p.absence_minutes,p.bh_positive_minutes,p.bh_negative_minutes,p.bh_validated,
        ${dayChecks.stamp('p')} AS stamp,dc.id AS rev,dc.reviewed,dc.note,dc.senior_checked,dc.checked_at
        FROM employee_point_days p JOIN employees e ON e.id=p.employee_id ${dayChecks.join}
        WHERE p.company_id=$1::uuid AND p.branch_id=$2::uuid AND e.company_id=$1::uuid AND e.branch_id=$2::uuid
        AND UPPER(TRIM(e.status))='ATIVO' AND p.work_date BETWEEN $3::date AND $4::date AND p.work_date<$5::date
        ORDER BY p.employee_id,p.work_date`,[companyId,branchId,start,end,today])
    ]);
    const cfg=settings.rows[0]?.setting_value||{};
    const employees=catalog.rows.map(e=>{
      const coordinator=OccurrencesManagement.resolveCoordinator(cfg,cfg.employeeCoordinators?.[e.id],catalog.rows)||
        OccurrencesManagement.resolveCoordinator(cfg,cfg.shiftCoordinators?.[e.shift_id],catalog.rows);
      return {id:e.id,registration:e.registration,name:e.full_name,shift:e.shift_name||"Sem turno",coordinator:coordinator?.name||"Sem coordenador",admission:e.admission||null,shiftCode:e.shift_senior_code||null,shiftDescription:e.shift_description||null};
    });
    res.set("Cache-Control","no-store");
    const shiftDate=(value,offset)=>{const t=new Date(value+"T00:00:00Z");t.setUTCDate(t.getUTCDate()+offset);return t.toISOString().slice(0,10);};
    const sheetResult=await readDpSources({companyId,branchId,names:employees.map(e=>e.name),start:shiftDate(start,-1),end:shiftDate(end,1)});
    const {rows:[monitor]}=await pool.query(`SELECT active,last_success_at,last_status,last_summary->>'checkScan' AS scan
      FROM senior_monitor_configs WHERE company_id=$1 AND branch_id=$2 AND user_id=$3 LIMIT 1`,[companyId,branchId,req.user.sub]);
    const {rows:[weekly]}=await pool.query("SELECT created_at,total_not_found FROM employee_imports WHERE company_id=$1 AND branch_id=$2 AND import_type='DP_SEMANAL' ORDER BY created_at DESC LIMIT 1",[companyId,branchId]);
    let weeklyReady=false;
    try{const cfg=JSON.parse(process.env.DP_WEEKLY_DRIVE||"{}");weeklyReady=Boolean(process.env.DP_SHEETS_SERVICE_ACCOUNT&&cfg.companyId===companyId&&cfg.branchId===branchId&&cfg.userId&&cfg.folderId);}catch{}
    res.json({weeklyReady,weekly:weekly||null,monitor:monitor||null,month,start,end,today,employees,days:points.rows,source:"CARTAO_IMPORTADO",sourceCoverage:"UNVERIFIED",sheetState:sheetResult.state,sheetSources:sheetResult.sources});
  }catch(error){next(error);}
});


router.get("/occurrences/signatures",requireOccurrencesAccess,async(req,res,next)=>{
 res.set("Cache-Control","private, no-store");
 if(req.user?.role!=="ADMIN"||req.user.isMasterAdmin!==true)return res.sendStatus(403);
 const {companyId,branchId}=req.query;
 if(!companyId||!branchId)return res.sendStatus(400);
 try{await assertManagementUnit(req,companyId,branchId);}catch(error){return next(error);}
 try{return res.json(await require("../services/signature-sheets").readSignatures(companyId,branchId));}
 catch{return res.status(502).json({error:"Planilha de assinaturas indisponível."});}
});

async function dailyHistoryScope(req,res){
 if(req.user?.role!=="ADMIN"||req.user?.isMasterAdmin!==true){res.status(403).json({error:"Histórico restrito ao Administrador Master."});return null;}
 const companyId=String(req.query.companyId||"").trim().toLowerCase(),branchId=String(req.query.branchId||"").trim().toLowerCase(),month=String(req.query.month||"");
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)){res.status(400).json({error:"Competência inválida."});return null;}
 await assertManagementUnit(req,companyId,branchId);
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const [y,m]=month.split("-").map(Number),start=new Date(Date.UTC(y,m-2,19)).toISOString().slice(0,10),end=new Date(Date.UTC(y,m-1,18)).toISOString().slice(0,10);
 if(start>=today){res.status(400).json({error:"Competência sem dias encerrados."});return null;}
 return {companyId,branchId,month,today,start,end};
}
router.get("/occurrences/daily-review/history",requireOccurrencesAccess,async(req,res,next)=>{
 try{const u=await dailyHistoryScope(req,res);if(!u)return;
 const {rows}=await pool.query(`SELECT id,competence,period_start::text,period_end::text,reference_day::text,active_count,imported_count,created_at
 FROM dp_daily_review_history WHERE company_id=$1::uuid AND branch_id=$2::uuid AND competence=$3 ORDER BY created_at DESC LIMIT 50`,[u.companyId,u.branchId,u.month]);
 res.set("Cache-Control","no-store");res.json({history:rows});
 }catch(e){next(e);}
});
router.post("/occurrences/daily-review/history",requireOccurrencesAccess,async(req,res,next)=>{
 try{const u=await dailyHistoryScope(req,res);if(!u)return;
 const {rows}=await pool.query(`WITH counts AS (
 SELECT COUNT(*)::int active_count,COUNT(*) FILTER (WHERE EXISTS (
 SELECT 1 FROM employee_point_days p WHERE p.employee_id=e.id AND p.company_id=$1::uuid AND p.branch_id=$2::uuid
 AND p.work_date BETWEEN $4::date AND $5::date AND p.work_date<$6::date))::int imported_count
 FROM employees e WHERE e.company_id=$1::uuid AND e.branch_id=$2::uuid AND UPPER(TRIM(e.status))='ATIVO')
 INSERT INTO dp_daily_review_history(company_id,branch_id,competence,period_start,period_end,reference_day,active_count,imported_count,created_by)
 SELECT $1::uuid,$2::uuid,$3,$4::date,$5::date,$6::date,active_count,imported_count,$7::uuid FROM counts
 RETURNING id,competence,active_count,imported_count,created_at`,[u.companyId,u.branchId,u.month,u.start,u.end,u.today,req.user.sub]);
 await audit(req,"DP_REVIEW_COVERAGE_SAVED","dp_daily_review_history",rows[0].id,{companyId:u.companyId,branchId:u.branchId,competence:u.month});
 res.set("Cache-Control","no-store");res.status(201).json(rows[0]);
 }catch(e){next(e);}
});


function emailMaster(req,res){if(req.user?.role!=="ADMIN"||req.user?.isMasterAdmin!==true){res.status(403).json({error:"Central de e-mails restrita ao Administrador Master."});return false;}return true;}
const emailUUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emailDate=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
router.get("/occurrences/email-signature",requireOccurrencesAccess,async(req,res,next)=>{
 try{if(!emailMaster(req,res))return;const {rows}=await pool.query("SELECT signature FROM dp_email_signature WHERE user_id=$1::uuid",[req.user.sub]);res.set("Cache-Control","no-store");res.json({signature:rows[0]?.signature||""});}catch(e){next(e);}
});
router.put("/occurrences/email-signature",requireOccurrencesAccess,async(req,res,next)=>{
 try{if(!emailMaster(req,res))return;const signature=req.body?.signature;if(typeof signature!=="string"||signature.length>600)return res.status(400).json({error:"Assinatura inválida."});
 await pool.query("INSERT INTO dp_email_signature(user_id,signature) VALUES($1::uuid,$2) ON CONFLICT(user_id) DO UPDATE SET signature=EXCLUDED.signature,updated_at=NOW()",[req.user.sub,signature.trim()]);
 res.set("Cache-Control","no-store");res.json({signature:signature.trim()});}catch(e){next(e);}
});
router.get("/occurrences/email-history",requireOccurrencesAccess,async(req,res,next)=>{
 try{const u=await dailyHistoryScope(req,res);if(!u)return;const {rows}=await pool.query(`SELECT id,kind,team,subject,recipient,signature,intro,closing,cutoff::text,candidate_keys,parent_id,created_at,sent_at FROM dp_email_history WHERE company_id=$1::uuid AND branch_id=$2::uuid AND competence=$3 AND sent_at IS NOT NULL ORDER BY sent_at DESC LIMIT 100`,[u.companyId,u.branchId,u.month]);res.set("Cache-Control","no-store");res.json({history:rows});}catch(e){next(e);}
});
router.post("/occurrences/email-history",requireOccurrencesAccess,async(req,res,next)=>{
 try{const u=await dailyHistoryScope(req,res);if(!u)return;
 const b=req.body||{};if(b.confirmed!==true)return res.status(400).json({error:"Confirme o envio manual já realizado."});
 const kind=b.kind,team=b.team,subject=b.subject,intro=b.intro||"",closing=b.closing||"",cutoff=b.cutoff||null,keys=b.keys,parent=b.parentId||null,recipient=b.recipient||"",signature=b.signature||"",recordToken=b.recordToken;
 if(!["faltas","novatos","pendencias","gerencial"].includes(kind)||typeof team!=="string"||!team.trim()||team.length>200||typeof subject!=="string"||!subject.trim()||subject.length>200||typeof intro!=="string"||intro.length>2000||typeof closing!=="string"||closing.length>2000||typeof recipient!=="string"||recipient.length>500||typeof signature!=="string"||signature.length>600||!emailUUID.test(String(recordToken||""))||!Array.isArray(keys)||keys.length>3000||(cutoff&&!emailDate(cutoff))||(parent&&!emailUUID.test(parent)))return res.status(400).json({error:"Metadados do rascunho inválidos."});
 if(kind==="gerencial"?(keys.length!==0||team!=="Gerência"):(!keys.length||team==="Sem coordenador"||(kind==="novatos"&&!cutoff)))return res.status(400).json({error:"Selecione registros de uma equipe válida."});
 const parsed=keys.map(k=>typeof k==="string"?k.split("|"):[]);
 if(new Set(keys).size!==keys.length||parsed.some(v=>v.length!==2||!emailUUID.test(v[0])||!emailDate(v[1])||v[1]<u.start||v[1]>u.end||v[1]>=u.today))return res.status(400).json({error:"Referências de ocorrências inválidas."});
 if(parent){const prev=await pool.query("SELECT id FROM dp_email_history WHERE id=$1::uuid AND company_id=$2::uuid AND branch_id=$3::uuid AND competence=$4 AND kind=$5 AND team=$6 AND sent_at IS NOT NULL",[parent,u.companyId,u.branchId,u.month,kind,team]);if(!prev.rows.length)return res.status(400).json({error:"Rascunho anterior não pertence ao mesmo recorte."});}
 if(parsed.length){
 const [catalog,settings,points]=await Promise.all([
 pool.query("SELECT id,full_name,shift_id,admission_date::text admission FROM employees WHERE company_id=$1::uuid AND branch_id=$2::uuid AND UPPER(TRIM(status))='ATIVO'",[u.companyId,u.branchId]),
 pool.query("SELECT setting_value FROM system_settings WHERE company_id=$1 AND branch_id=$2 AND setting_key='occurrences-management' ORDER BY updated_at DESC,id DESC LIMIT 1",[u.companyId,u.branchId]),
 pool.query(`SELECT DISTINCT p.employee_id::text||'|'||p.work_date::text AS point_key FROM employee_point_days p JOIN unnest($3::uuid[],$4::date[]) AS x(employee_id,work_date) ON p.employee_id=x.employee_id AND p.work_date=x.work_date WHERE p.company_id=$1::uuid AND p.branch_id=$2::uuid`,[u.companyId,u.branchId,parsed.map(x=>x[0]),parsed.map(x=>x[1])])]);
 const cfg=settings.rows[0]?.setting_value||{},valid=new Set(points.rows.map(x=>x.point_key)),employees=new Map(catalog.rows.map(e=>[e.id,e]));
 if(parsed.some(([id,day])=>{const e=employees.get(id);if(!e||!valid.has(id+"|"+day))return true;const coord=OccurrencesManagement.resolveCoordinator(cfg,cfg.employeeCoordinators?.[e.id],catalog.rows)||OccurrencesManagement.resolveCoordinator(cfg,cfg.shiftCoordinators?.[e.shift_id],catalog.rows);return coord?.name!==team||(kind==="novatos"&&(!e.admission||e.admission<cutoff||e.admission>u.today));}))return res.status(400).json({error:"Uma referência não pertence mais ao recorte. Atualize e confira novamente."});
 }
 const {rows}=await pool.query(`INSERT INTO dp_email_history(company_id,branch_id,competence,kind,team,subject,intro,closing,cutoff,candidate_keys,parent_id,created_by,sent_at,sent_by,recipient,signature,record_token) VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9::date,$10::jsonb,$11::uuid,$12::uuid,NOW(),$12::uuid,$13,$14,$15::uuid) ON CONFLICT(record_token) DO NOTHING RETURNING id,created_at,sent_at`,[u.companyId,u.branchId,u.month,kind,team,subject,intro,closing,cutoff,JSON.stringify(keys),parent,req.user.sub,recipient.trim(),signature,recordToken]);
 if(!rows.length)return res.status(409).json({error:"Este envio já foi registrado; consulte o histórico."});
 await audit(req,"DP_EMAIL_MANUAL_SEND_RECORDED","dp_email_history",rows[0].id,{companyId:u.companyId,branchId:u.branchId,competence:u.month,kind,count:keys.length});res.set("Cache-Control","no-store");res.status(201).json(rows[0]);
 }catch(e){next(e);}
});

module.exports=router;
