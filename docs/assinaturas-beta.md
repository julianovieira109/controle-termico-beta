# Assinaturas no DP360 Beta

Em Ocorrências, o Administrador Master seleciona empresa e filial e abre Assinaturas.
Cada consulta busca as três abas em A:I sem alterar dados. A prévia local não envia dados ao servidor.

No ambiente do Beta, confirme companyId e branchId em DP_SHEETS_CONFIG para a unidade exclusiva da planilha. Configure DP_SIGNATURES_SHEET_ID e DP_SHEETS_SERVICE_ACCOUNT (JSON da conta de serviço) apenas no servidor. Conceda leitura privada da planilha à conta autorizada. Não publique a planilha nem inclua credenciais no código. A conta é a mesma da conferência diária e deve conservar acesso às fontes existentes.

As abas Assinaturas, Cobranças DP e Histórico de assinaturas devem preservar os nove cabeçalhos originais. Documento deve identificar Ponto ou Férias. Valores ambíguos são contados à parte. A rotina agendada alimenta a planilha. A consulta mostra o último conteúdo gravado, sem executar a rotina nem enviar e-mail.
