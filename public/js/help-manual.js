function hasEffectivePermission(rule=""){
  const alternatives=String(rule||"").split("|").map(item=>item.trim()).filter(Boolean);
  if(!alternatives.length)return true;
  if(alternatives.includes("master"))return currentUser?.isMasterAdmin===true;
  if(alternatives.length===1&&alternatives[0]==="occurrences.view")return currentUser?.role==="ADMIN"&&(currentUser?.isMasterAdmin===true||currentUser?.permissions?.["occurrences.view"]===true);
  if(currentUser?.role==="ADMIN")return true;
  if(alternatives.includes("admin"))return false;
  return alternatives.some(permission=>currentUser?.permissions?.[permission]===true);
}

function applyHelpScope(){
  document.querySelectorAll("[data-help-permission]").forEach(element=>{
    const allowed=hasEffectivePermission(element.dataset.helpPermission);
    element.dataset.helpAllowed=allowed?"true":"false";
    element.hidden=!allowed;
  });
  const scope=$("manual-profile-scope");
  if(scope){
    scope.textContent=currentUser?.isMasterAdmin===true
      ?"Manual completo do Administrador Master."
      :currentUser?.role==="ADMIN"
      ?"Manual adaptado ao perfil Administrador. Funções exclusivas do Master permanecem protegidas."
      :`Manual adaptado ao perfil ${currentUser?.profileName||"do usuário"}.`;
  }
}

function prepareManual(){
  applyHelpScope();
  const search=$("manual-search");
  if(search && !search.dataset.ready){
    search.dataset.ready="true";
    search.addEventListener("input",filterManualChapters);
  }
}

function normalizeManualText(value=""){
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
}

function filterManualChapters(){
  const term=normalizeManualText($("manual-search")?.value);
  let visible=0;
  document.querySelectorAll(".manual-chapter").forEach(chapter=>{
    const allowed=chapter.dataset.helpAllowed!=="false";
    const searchable=normalizeManualText(`${chapter.dataset.manualKeywords||""} ${chapter.textContent||""}`);
    const matches=allowed&&(!term||searchable.includes(term));
    chapter.hidden=!matches;
    if(matches){
      visible+=1;
      if(term)chapter.open=true;
    }
  });
  if($("manual-no-results"))$("manual-no-results").hidden=visible!==0;
}

const helpTopics=[
  {id:"central_dias_dp",label:"Como revisar o ponto por dia?",permission:"master",view:"manual",chapter:"manual",answer:"O Administrador Master seleciona empresa, filial e competência em Ocorrências. A Central de Conferência de Ponto consulta os cartões ao abrir. Os CSV são opcionais. Para automatizar, em Senior Direto, com permissão de importação, baixe o Conector Senior 1.1.8, atualize a extensão no Edge e ative o monitor 24h para a filial. Mantenha o navegador aberto e a sessão autenticada na primeira página de Acertos da minha equipe, Todos, filial 02 Tranzilog, competência atual, em uma única aba em segundo plano. Se a última coleta tiver mais de 2h15, o painel alerta sobre atraso. Em Importações → Senior Direto, use Verificar agora para testar. Se o servidor estiver ativo e a extensão local estiver desativada, Reconectar neste navegador permite substituir a conexão anterior mediante confirmação. Nas horas pares o monitor coleta o ponto e tenta percorrer os espelhos do tipo 1, empresa 1. A navegação para se a aba for ativada. Retorne à lista após uma interrupção. Confira horário, cobertura e leitura de cada dia. Cartões alterados exigem nova revisão. O monitor mantém revisões locais dos dias sem alteração material. As fontes externas exigem conexão própria para o cruzamento automático. O cadastro semanal depende de DP_WEEKLY_DRIVE (companyId, branchId, userId do Master e folderId) e DP_SHEETS_SERVICE_ACCOUNT configurados em ambiente privado com permissão de leitura. A pasta restrita deve conter um PDF de cada tipo, atualizado nos últimos sete dias (Relação de Admitidos - Ultimos 5 Meses, Relação de Demitidos - Ultimos 5 Meses, Relação de Colaboradores - Transzilog e ESCALA). Os quatro relatórios devem identificar a filial. A rotina roda na primeira oportunidade e respeita sete dias entre importações. Dados conflitantes ficam para conferência. A ausência de uma matrícula não indica desligamento. Após a importação, os módulos consultam a versão em até um minuto com o painel visível. Preserve alterações de escala antes de sair da tela. Verde registra a última verificação observada, sem indicar abono. Azul registra revisão local. Sem leitura indica ausência de confirmação. Revisar salva ou reabre o dia com nota. Histórico mostra os últimos 100 eventos. Reimportações podem reabrir dias. O filtro de novatos exige data de admissão inicial. Confira os cartões, a coleta e as duas fontes antes de concluir. Exporte a seleção em XML do Excel ou imprima em PDF. O painel não grava na Senior."},
  {id:"assinaturas_dp",label:"Como consultar assinaturas de ponto e férias?",permission:"master",view:"manual",chapter:"manual",answer:"Em Ocorrências → Assinaturas, como Administrador Master, selecione empresa e filial e clique em Consultar planilha. Escolha Ponto ou Férias e a lista desejada. A consulta inclui todos os períodos e usa filtro próprio. Para atualizar, consulte novamente. Se a conexão estiver indisponível, copie A:I com cabeçalho da aba indicada e use Prévia local. A prévia não grava nem altera importações. Uma lista vazia não confirma quitação. Nenhuma mensagem é enviada."},
  {id:"menu_settings_hidden",label:"Configurações não aparece no menu",permission:"",view:"manual",chapter:"manual-safety",answer:"No computador, passe o cursor sobre o menu lateral esquerdo e use a roda do mouse para rolar até Configurações. O menu tem rolagem independente em janelas pequenas. Se necessário, reduza temporariamente o zoom com Ctrl+- e atualize com Ctrl+F5. Para gerar o backup, acesse Configurações → Backup e dados com perfil Administrador. Caso a opção permaneça oculta após a rolagem, solicite conferência da permissão do usuário."},
  {id:"arquivo_justificativas_beta",label:"Como acessar justificativas e documentos pelo meu perfil?",permission:"",view:"justification-archive",chapter:"manual",answer:"A área Documentos recebe automaticamente a empresa e filiais da sua conta. O Administrador Master configura permissões documents.view (consulta) e documents.manage (cadastro, revisão e importação) nos perfis. Ao escolher um colaborador, o sistema identifica a filial. O CSV sem filial exige usuário autorizado a exatamente uma filial. Arquivos médicos ficam restritos aos perfis e filiais permitidos."},
  {id:"roster_executive_report",title:"Relatório 5x2 para apresentação à direção",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escalas e folgas, escolha Semana ou Mês, confira o período e os filtros e clique em Relatório PDF. O arquivo abre com resumo do período, totais por turno/área e distribuição diária da equipe. As páginas seguintes mostram matrículas, nomes, lideranças, grupos e marcações, sem repetir cargos operacionais, áreas não definidas ou horários. Trabalho, folga, ausência e revisão contam marcações no período; uma pessoa pode aparecer em vários dias. Os filtros ficam no resumo e a legenda, emissão e base salva no rodapé. Os dados de planejamento não são alterados. Gere novamente o PDF para obter o novo formato; arquivos já baixados permanecem iguais."},
    {id:"roster_compact_screen",label:"Onde ficam as opções da tela 5x2?",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"A tela destaca Escalas e folgas, Simulador 5x2 e Liderança. Mais abre Cobertura, Colaboradores, Pendências, Histórico e Importar planejamento. A unidade fica recolhida depois de carregar; Trocar / atualizar permite selecionar empresa/filial novamente. Semana/Mês, período, busca, turno/área e coordenador ficam no calendário; Situação permite consultar ativos/inativos/todos e Limpar filtros restaura o padrão. Relatório PDF usa o período exibido. Ações concentra CSV, geração de folgas, definição de folgas e jornadas em lote, conforme a permissão. Backup e dados do planejamento guarda as opções de JSON. Em Liderança, abra Revezar folgas das lideranças ou Conferir cobertura por horário para usar os detalhes. As funções permanecem disponíveis e esta mudança visual não altera escalas ou dados de RH. Após publicar, atualize com Ctrl+F5, sem reimportar dados."},
  {id:"roster_leadership_notice",label:"Liderança, Supervisor, coordenação e aviso prévio na 5x2",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escala 5x2 → Liderança, confira Líder, Encarregado, Supervisor ou Coordenador e o Coordenador na 5x2. Em Turno ou coordenação, escolha o turno ou a equipe completa do coordenador, mesmo quando os integrantes trabalham em turnos diferentes. ADM e Comercial são filtros administrativos e não limitam a cobertura de liderança. A mudança somente da área não gera perda de cobertura. A conferência por horário exige liderança disponível no período; o vínculo não equivale a cobertura presencial. Salvar identificação grava o ajuste apenas no planejamento, com roster.manage, versão e auditoria; consultar exige roster.view. O cargo oficial não é alterado. Usar vínculo do cadastro remove o ajuste de coordenação e restaura a origem. Aviso prévio tem três datas distintas: último dia de trabalho, encerramento contratual e acerto. A pessoa trabalha e cobre liderança só até o último dia de trabalho, inclusive. Depois disso, não entra nas sugestões nem cobre a equipe; o calendário mostra ausência planejada. A cobertura noturna também é limitada ao último dia civil de trabalho, sem se prolongar na madrugada seguinte. Encerramento contratual e acerto não estendem a disponibilidade. As datas aparecem na coluna Disponibilidade e ficam apenas na 5x2, sem alterar RH, ponto ou controle térmico. Atualize a unidade após a gravação para conferir os vínculos."},
  {id:"roster_clean_folga_report",label:"Relatório de folgas sem linhas de horários do turno",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escala 5x2 → Escalas e folgas, escolha Semana ou Mês e gere o Relatório de folgas (PDF). O PDF começa diretamente nas escalas, sem páginas de resumo e dimensionamento, e separa por coordenador, turno e par de folgas, colocando os grupos em sequência na mesma página. Cada coordenador tem um único cabeçalho, com todos os turnos na mesma tabela. No cabeçalho, os horários são identificados por turno; na sugestão, os horários novos são vinculados aos códigos antigos da Senior, sem listar os horários antigos. Grupos seguem a última regra do período, com asterisco para transições, sem alterar as marcações anteriores. Matrícula, nome, função e dias ficam na tabela. O calendário e PDF agrupam por turno e folgas, com linhas de separação. O início de cada turno tem faixa cinza escuro; nomes e funções têm respiro nas margens das células. O tamanho da fonte e o espaçamento são iguais em todas as páginas do relatório, e a tabela mensal destaca o início de cada semana. Na impressão, trabalho é branco, as duas folgas fixas são cinza escuro e a folga pontual é cinza claro. O PDF semanal e mensal é sempre A4 paisagem (horizontal), com todos os dias do período lado a lado. Nas continuações do mesmo grupo, aparecem somente os títulos das colunas e a numeração de página, sem repetir empresa, coordenador e título. Gere novamente para obter o formato atualizado; arquivos antigos permanecem iguais. Esta mudança é apenas visual e não altera planejamento, ponto ou controle térmico."},
  {id:"roster_launch_preview",label:"Inserir escala sugerida para revisão em Escalas e folgas",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escalas e folgas, clique em Gerar sugestão 5x2, escolha jornada e vigência, gere e selecione Inserir sugestão para revisão. O 1º e 2º turno de Reginaldo usam somente Sex/Dom e Sáb/Dom, sem folga na segunda; Patrick (6216) fica em Sex/Dom; no apoio, Adalva e Omar ficam em Sex/Dom, Maiza e Sebastião em Sáb/Dom; gere novamente a sugestão após atualizar a página. No 3º turno, carregadores e conferentes folgam Sex/Sáb, separadores e empilhadeira Sáb/Dom; liderança operacional é equilibrada entre os grupos e apoio mantém os grupos válidos. Na equipe Cirilo: Welcre Sex/Dom, Michael Qui/Sáb, Graciano e demais elegíveis Sex/Sáb; aprendiz mantém regra especial. Gere novamente para aplicar a regra à sugestão; se a semana cruzar uma mudança para grupos fixos, a data passa à primeira semana completa da nova vigência com aviso. O calendário abre os sete dias a partir da vigência, com os colaboradores selecionados e os horários e folgas sugeridos. Consulte também Mês e ajuste marcações se tiver roster.manage. Nenhum arquivo é gerado na inserção: clique em Relatório PDF quando desejar imprimir. A última sugestão e os ajustes são salvos por usuário e unidade com roster.manage. Voltar à escala atual oculta a revisão; ao reabrir, o painel mostra a escala vigente. Para abrir o rascunho, clique em Recuperar última sugestão. Se o cadastro oficial mudou, aparece um aviso. A última unidade autorizada e filtros são lembrados no navegador. O planejamento salvo e os dados oficiais não são alterados."},
  {id:"roster_repeat_rest",label:"Como repetir uma folga toda semana?",permission:"roster.manage",view:"manual",chapter:"manual-roster",answer:"Em Escalas e folgas, clique no dia da alteração, escolha a situação e marque Repetir toda semana. Selecione dois dias diferentes para as folgas, informe o motivo e clique em Salvar em todas as semanas. O novo par vale a partir da data selecionada até a próxima regra já agendada. Outras exceções por data continuam valendo. Ausências são registradas por data. Não é necessário reimportar dados."},
  {id:"roster_manual_hours",label:"Como alterar horários manualmente na escala 5x2?",permission:"roster.manage",view:"manual",chapter:"manual-roster",answer:"Em Escalas e folgas → Ações → Ajustar jornadas em lote, filtre a equipe, escolha o código de escala, a carga semanal e a vigência. Abra Horário manual e preencha entrada, saída para intervalo, retorno e saída. A carga escolhida precisa corresponder a cinco dias de trabalho em minutos de relógio. A virada da meia-noite é aceita e o intervalo precisa ter de 15 a 180 minutos. Confira o total e o escopo e clique em Salvar horário manual. A gravação vale para o planejamento a partir da vigência e preserva folgas e dados oficiais. Não é necessário reimportar a base."},
  {id:"roster_apply_hours_all",label:"Aplicar 40h, 42h ou 44h para todos na 5x2",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escala 5x2, carregue a unidade e clique em Simular escala 5x2 ou abra a aba Simulador 5x2. Escolha 40h, 42h ou 44h, a data e Gerar sugestão. A jornada vale para todos os elegíveis da unidade. O resultado mostra nomes, turnos, líder/coordenador, uma coluna de horário sugerido e a semana de trabalho/folgas. Ver turno filtra a consulta, mas salvar continua incluindo toda a unidade. Falta de cargo ou líder não bloqueia a sugestão; fica como aviso, sem atribuição inventada. Planejamentos futuros não bloqueiam uma prévia com vigência anterior e suas regras permanecem preservadas. Horários aparecem apenas como HH:mm, sem o marcador de dia seguinte; a virada de data continua nos cálculos. Entrada e intervalo atuais são a referência; folgas existentes são preservadas e o gerador sugere as que faltam. Ajustar na linha permite mudar entrada e duas folgas antes de salvar. Revisões e filtros reúne avisos e busca. Avisos não impedem guardar rascunho. Comparar as três jornadas fica recolhido. Salvar rascunho grava todos os elegíveis, independente da busca; exige roster.manage. Consulta e simulação exigem roster.view. Baixar sugestão (CSV) exporta a visualização. Gerar e ajustar não gravam; salvar altera apenas o planejamento 5x2, sem modificar ponto ou controle térmico. Aprendizes, jornadas reduzidas e horários incompletos exigem revisão individual. Limite de 400 pessoas ainda sem planejamento por prévia. Mudar carga, data ou dados exige gerar novamente; conflito ao salvar exige atualizar a unidade. As opções anteriores de folgas estão em Escalas e folgas → Ações. Não reimporte dados por esta mudança."},
  {id:"roster_hours_comparison",label:"Sugerir novos horários 5x2: 40h, 42h e 44h",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escala 5x2, carregue a unidade e clique em Simular escala 5x2 ou abra a aba Simulador 5x2. Escolha 40h, 42h ou 44h, a data e Gerar sugestão. A jornada vale para todos os elegíveis da unidade. O resultado mostra nomes, turnos, líder/coordenador, uma coluna de horário sugerido e a semana de trabalho/folgas. Ver turno filtra a consulta, mas salvar continua incluindo toda a unidade. Falta de cargo ou líder não bloqueia a sugestão; fica como aviso, sem atribuição inventada. Planejamentos futuros não bloqueiam uma prévia com vigência anterior e suas regras permanecem preservadas. Horários aparecem apenas como HH:mm, sem o marcador de dia seguinte; a virada de data continua nos cálculos. Entrada e intervalo atuais são a referência; folgas existentes são preservadas e o gerador sugere as que faltam. Ajustar na linha permite mudar entrada e duas folgas antes de salvar. Revisões e filtros reúne avisos e busca. Avisos não impedem guardar rascunho. Comparar as três jornadas fica recolhido. Salvar rascunho grava todos os elegíveis, independente da busca; exige roster.manage. Consulta e simulação exigem roster.view. Baixar sugestão (CSV) exporta a visualização. Gerar e ajustar não gravam; salvar altera apenas o planejamento 5x2, sem modificar ponto ou controle térmico. Aprendizes, jornadas reduzidas e horários incompletos exigem revisão individual. Limite de 400 pessoas ainda sem planejamento por prévia. Mudar carga, data ou dados exige gerar novamente; conflito ao salvar exige atualizar a unidade. As opções anteriores de folgas estão em Escalas e folgas → Ações. Não reimporte dados por esta mudança."},
  {id:"roster_generator_blocked",label:"Gerador: não consigo marcar ou aplicar a sugestão",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escala 5x2 → Escalas e folgas → Gerar folgas operacionais, gere uma prévia para organizar as escalas atuais. Alertas de cobertura, função e liderança são avisos para revisão e não impedem salvar propostas elegíveis. Marque a confirmação e clique em Salvar rascunho na 5x2. A sugestão e um resumo dos alertas ficam no planejamento e no histórico; ponto, controle térmico e horários oficiais não são alterados. Pessoas sem dados completos, aprendizes, jornadas reduzidas e planejamentos existentes ficam preservados, sem inventar horários ou líderes. Baixar prévia para conferência exporta sem gravar. São necessários propostas elegíveis, roster.manage e confirmação; conflitos exigem atualizar a unidade. O limite é 400 pessoas por prévia. Use Ctrl+F5; não é necessário reimportar pontos."},
  {id:"roster_operational_generator",label:"Gerar folgas por turno, função e líder",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escala 5x2 → Escalas e folgas → Gerar folgas operacionais, gere uma prévia para organizar as escalas atuais. Alertas de cobertura, função e liderança são avisos para revisão e não impedem salvar propostas elegíveis. Marque a confirmação e clique em Salvar rascunho na 5x2. A sugestão e um resumo dos alertas ficam no planejamento e no histórico; ponto, controle térmico e horários oficiais não são alterados. Pessoas sem dados completos, aprendizes, jornadas reduzidas e planejamentos existentes ficam preservados, sem inventar horários ou líderes. Baixar prévia para conferência exporta sem gravar. São necessários propostas elegíveis, roster.manage e confirmação; conflitos exigem atualizar a unidade. O limite é 400 pessoas por prévia. Use Ctrl+F5; não é necessário reimportar pontos."},
  {id:"roster_reconcile_night",label:"3º turno: recuperar folgas fixas e colaboradores antigos",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Na Transzilog, abra Escala 5x2 e carregue ou atualize a unidade com roster.manage. O sistema reconcilia os grupos fixos Sex/Sáb e Sáb/Dom da relação conferida a partir de 06/12/2026, incluindo colaboradores antigos sem folgas. Grupos válidos, histórico, jornadas especiais e exceções são preservados. No PDF, jornada e grupo de folgas aparecem em cabeçalhos coletivos. A tabela contém matrícula, nome, função e dias. O aviso de vigência permite abrir a primeira semana completa e distingue a situação histórica do grupo já gravado. Avisos identificam impedimentos; confira Pendências e Dimensionamento operacional antes de emitir o relatório."},
  {id:"roster_pending_resolution",label:"5x2: resolver pendências sem sair do sistema",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Na aba Pendências, cada linha explica o motivo e oferece a ação adequada. Definir folgas abre o planejamento da pessoa na data de referência do período consultado e permite sua inclusão na 5x2; você escolhe as duas folgas. Definir folgas da equipe pendente usa os filtros atuais e preserva pessoas já planejadas, aprendizes e jornadas reduzidas. Conferir liderança abre cargo, turno e coordenador para confirmar sem precisar desmarcar e remarcar a pessoa. Conferir lideranças da equipe reúne os pendentes; confira os nomes e salve a conferência. Isso registra a data e a auditoria no planejamento, sem alterar cargos oficiais. Definir jornada abre a proposta com a referência do período; depois de salvar, use Voltar às pendências. Os avisos são recalculados e podem revelar o próximo passo, como definir carga após escolher folgas. Código oficial ausente leva ao cadastro e à importação Senior, sem preenchimento inventado. Consulta exige roster.view; salvar exige roster.manage. Após atualizar, use Ctrl+F5 e Atualizar unidade. Não é necessário reimportar PDFs nem confirmar o backup para usar essas ações."},
  {id:"roster_rest_coordinators",label:"5x2: marcar folgas, separar coordenadores e sugerir jornadas",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Em Escala 5x2, carregue a empresa e filial. Quem ainda não tem planejamento pode usar o + de uma data ou Definir folgas ao lado do nome: escolha a segunda folga e a vigência antes de salvar. Definir folgas da equipe aplica às pessoas dos filtros atuais sem planejamento nessa data, preservando os já planejados, aprendizes e jornadas reduzidas. Dias fora do vínculo e perfis de consulta não permitem edição. Para pessoas já planejadas, clicar no dia abre Ajustar jornada; por padrão vale só na data. Regras semanais novas devem manter duas folgas. A organização segue turno, coordenador e grupo de folgas; o vínculo individual de Ocorrências → Gerenciar Equipes prevalece sobre o padrão do turno. Sem vínculo é mostrado explicitamente. O filtro de coordenador e os arquivos PDF/CSV seguem a separação. Em Jornadas, abra Sugestões 5x2 baseadas nas escalas oficiais: compare 40h, 42h e 44h em cinco dias, mantendo a entrada e o intervalo do cadastro. A recomendação inicial é 40h e duas folgas, preferencialmente consecutivas quando houver cobertura. O 3º turno segue a referência da escala 56. Horários incompletos ou contratos especiais exigem revisão, sem inventar horários. Aplicar no planejamento salva só a proposta; escala, ponto, BH e relatórios oficiais da Senior ficam preservados. Regras noturnas e convenção coletiva precisam de conferência antes da adoção. Após atualizar, use Ctrl+F5 e Atualizar unidade; não é necessário reimportar PDFs nem confirmar o backup para começar a marcar folgas."},
  {id:"roster_planning",label:"Escala 5x2: preservar Senior e migrar planejamento",permission:"roster.view",view:"manual",chapter:"manual-roster",answer:"Abra Menu principal → Escala 5x2, selecione empresa e filial e carregue a unidade. A consulta exige roster.view; salvar e migrar exigem também roster.manage. O administrador ajusta em Configurações → Perfis de usuário; entre novamente após mudar permissões. Esta área salva somente planejamento: preserva códigos e horários Senior, ponto, BH, folgas oficiais e relatórios existentes. A área utiliza abas na própria página e acompanha as cores e o tema do Beta. No celular, deslize as abas para ver as outras opções. Atualizar unidade consulta novamente os cadastros. Dados carregados — planejamento não salvo indica uma unidade ainda sem gravação. Em Escalas e folgas, abra Horários e aplicação de jornadas para usar as ferramentas de jornada. Exportar CSV e PDF seguem o período e os filtros. Em Pendências, filtre Cadastro e folgas, Jornadas ou Liderança; uma pessoa pode ter várias ocorrências. Pendências de importação e vínculo são mostradas separadamente. Colaboradores → Abrir cadastro no Beta leva ao cadastro oficial, conforme sua permissão. Para migrar, abra a aba Importar planejamento → Conferir arquivo JSON e leia o JSON de até 3 MB e confira a prévia por matrícula e nome. A leitura não aplica dados. Confirme a unidade e, se necessário, escolha explicitamente a aplicação parcial; registros sem correspondência ficam preservados e não criam pessoas. Corrija cadastros no Beta e confira pendências novamente. A prévia vale 30 minutos por usuário e unidade. Limites: 2.000 colaboradores e 20.000 exceções. Conflitos de edição exigem recarregar a unidade. O exportador desta área contém o planejamento vinculado; o backup completo em Configurações → Backup e dados inclui também pendências e os arquivos originais. Backups antigos que apagariam planejamentos existentes são recusados. Use Ctrl+F5 após a atualização; não reimporte PDFs oficiais por causa desta integração."},
  {id:"shift_pdf_pages",label:"Escalas: matrículas sem turno montado no PDF",permission:"imports.manage",view:"manual",chapter:"manual-shifts",answer:"Em Importações → Turnos, leia novamente o PDF após atualizar com Ctrl+F5. O leitor PDFium separa os fluxos de texto para evitar misturar linhas de páginas distintas. Confira cobertura, nomes, códigos e divergências antes de confirmar. A correção não altera os cadastros automaticamente e não dispensa o bloqueio quando ainda há matrículas sem turno montado. A confirmação exige a permissão de importação e acesso à empresa e filial."},
  {id:"workflow_assistant",label:"Assistente com comandos do sistema, sem IA externa",permission:"",view:"manual",chapter:"manual-workflow",answer:"Abra Menu principal → Assistente do sistema. Peça cadastrar colaborador, registrar demissão, consultar cadastro/BH, gerar repouso térmico/refeição, relação de intervalos ou colaboradores críticos. O assistente reconhece variações dos comandos e pergunta os dados que faltam; pedidos desconhecidos mostram sugestões. Escolha a matrícula correta em homônimos e confira antes de gravar. Hoje/ontem usam Brasília. Cadastro e situação exigem employees.view e employees.manage; fichas seguem reports.view e validações nativas; BH/intervalos/críticos seguem dashboard.view e as restrições do Controle de Ocorrências. Sem dados não significa zero. Importações, cargos/turnos e feriados abrem as telas próprias. Atalho Windows abre o sistema e o assistente após login. Não usa chave de API, não responde perguntas gerais e não automatiza todas as funções administrativas. Após publicar o aplicativo, use Ctrl+F5; não é preciso reimportar dados."},
  {id:"valid_filters",label:"Competência, datas ou identificador inválidos",permission:"",view:"manual",chapter:"manual-reports",answer:"Em Painel, Relatórios e Ocorrências, escolha uma competência existente no formato AAAA-MM, com mês de 01 a 12. Em Colaboradores, os filtros de demissão exigem datas existentes e início anterior ou igual ao fim; em Configurações → Feriados e folgas, informe ano com quatro dígitos. Filtros ou identificadores inválidos são recusados antes da consulta. O Controle de Ocorrências carrega os dados ao abrir a área após o login; exige Master ou administrador autorizado. Após a atualização, use Ctrl+F5 e repita a consulta. Não é necessário reimportar dados existentes."},
  {id:"coordinator_new",label:"Cadastrar coordenador interno, PJ ou externo",permission:"occurrences.view",view:"occurrences",chapter:"manual-reports",answer:"Abra Ocorrências → Gerenciar Equipes e escolha empresa e filial na própria janela. Cadastre o nome do coordenador e indique se é interno, PJ ou externo. O coordenador não precisa estar no quadro de colaboradores nem ter matrícula ou ponto importado. Se ele já for colaborador dessa filial, você pode usar esse cadastro. O acesso é do Master ou de administrador autorizado para Controle de Ocorrências. Cadastros e vínculos anteriores são preservados. Renomear mantém os vínculos; inativar preserva os existentes e impede novas atribuições. Um coordenador vinculado não pode ser excluído: transfira ou retire os vínculos primeiro."},
  {id:"coordinator_team",label:"Vincular equipe por turno, nome ou matrícula",permission:"occurrences.view",view:"occurrences",chapter:"manual-reports",answer:"Em Ocorrências → Gerenciar Equipes, selecione empresa e filial. Defina o coordenador padrão de cada turno ou procure colaboradores por nome ou matrícula, filtre por turno e selecione um ou vários para atribuir diretamente. O vínculo direto do colaborador tem prioridade sobre o responsável do turno. Para voltar ao padrão, retire o vínculo direto. Os colaboradores são carregados do cadastro da filial, mesmo sem ponto no mês. O vínculo é gerencial e vale para os períodos consultados; não muda o turno cadastrado nem os dados da Senior. Não é necessário reimportar PDFs. Se outra pessoa alterar a mesma configuração, recarregue a equipe antes de salvar novamente."},
  {id:"access",label:"Entrar, senha e menu",permission:"",view:"manual",chapter:"manual-access",answer:"Para entrar, informe o e-mail e a senha cadastrados. O ícone de olho no campo de senha permite mostrar ou ocultar o que foi digitado. Use “Minha senha” para trocar a própria senha. Se esquecer, escolha “Esqueci minha senha”, solicite o código enviado por e-mail e crie uma nova senha. O WhatsApp e o Administrador Master continuam disponíveis como alternativas."},
  {id:"dashboard",label:"Entender o Painel",permission:"dashboard.view",view:"dashboard",chapter:"manual-dashboard",answer:"O Painel mostra os totais e alertas dentro do seu acesso. Se aparecer colaborador sem turno, abra a lista indicada e regularize antes de gerar fichas."},
  {id:"employee_new",label:"Cadastrar colaborador",permission:"employees.manage",view:"employees",chapter:"manual-employees",answer:"Abra Colaboradores, clique em “+ Novo colaborador”, selecione empresa e filial, preencha matrícula, nome, admissão, cargo, turno e situação, confira a regra de ficha e salve."},
  {id:"employee_find",label:"Pesquisar ou corrigir colaborador",permission:"employees.view",view:"employees",chapter:"manual-employees",answer:"Abra Colaboradores e pesquise pelo nome ou matrícula. Use as abas Ativos, Demitidos, Afastados/Inativos ou Todos. A edição somente aparecerá se o perfil tiver permissão para alterar cadastros."},
  {id:"import",label:"Importar PDF da Senior",permission:"imports.manage",view:"imports",importTab:"employees",chapter:"manual-import",answer:"Abra Importações → Colaboradores, selecione o arquivo e clique em “Ler e conferir PDF”. Confira registros montados, não reconhecidos e o checklist. Confirme somente quando os dados estiverem corretos."},
  {id:"shifts",label:"Atualizar turnos",permission:"imports.manage",view:"imports",importTab:"shifts",chapter:"manual-shifts",answer:"Em Importações → Turnos, selecione empresa e filial, leia o PDF e confira matrícula, código e descrição. Para códigos novos, o Administrador marca Cadastrar este turno e confirma; os colaboradores são vinculados por matrícula, sem criar novos cadastros de pessoas. Turnos com dois horários, como 08:00–12:00 ou 14:00–18:00, não exigem quatro marcações nem refeição inventada. Turnos divididos aceitam quatro horários válidos. A descrição original da Senior é preservada, incluindo Aprendiz, dias e PRE. Abreviações reconhecidas com minutos ausentes podem ser cadastradas como texto de origem, com aviso e sem virar horários calculáveis; o sistema não completa os minutos. A prévia sinaliza horários não interpretados para revisão. O repouso usa somente o ponto real confirmado. Após a publicação, use Ctrl+F5, leia novamente o PDF de turnos e confirme as propostas desejadas. Códigos já cadastrados são reutilizados. Se a prévia mostrar validador indisponível, atualize a página; ela não calcula horários sem validação. Para cadastro manual e folgas padrão, use Configurações → Turnos quando liberado."},
  {id:"senior_direct",label:"Conferir a competência no Senior Direto",permission:"imports.manage",view:"imports",importTab:"senior",chapter:"manual-import",answer:"Atualize o Conector Senior no Edge para 1.1.6 ou superior. Na Senior, abra a ficha de um colaborador e selecione a competência. Em Importações → Senior Direto, selecione a empresa e a filial, clique em Ler Senior e conferir e valide as datas da prévia antes de gravar. Se o cálculo não puder ser confirmado, selecione a competência na ficha novamente e repita a leitura."},
  {id:"timecard",label:"Importar Cartão de Ponto e vários períodos",permission:"imports.manage",view:"imports",importTab:"point",chapter:"manual-import",answer:"Abra Importações → Cartão de Ponto, selecione empresa, filial e PDF original da Senior com texto selecionável (até 32 MB). A leitura preserva as datas do arquivo, inclusive vários períodos, intervalos parciais e páginas de continuação. Não exige fechamento de 19 a 18 nem mês completo: os cortes semanais, mensais e anuais são escolhidos nos relatórios gerenciais. Confira os intervalos, a conciliação e os avisos antes de confirmar. Cartões sobrepostos para a mesma matrícula e data no mesmo arquivo são bloqueados. Reimportar substitui os pontos dos períodos enviados sem duplicar os dias; datas fora desses períodos são preservadas."},
  {id:"cleanup",label:"Limpei pontos e os alertas continuam",permission:"master",view:"imports",importTab:"point",chapter:"manual-import",answer:"Limpar pontos de teste apaga somente os pontos, as importações de ponto e os acompanhamentos da empresa/filial selecionada no Beta. Empresas, filiais e colaboradores continuam cadastrados; por isso avisos de cadastro e de filiais sem ponto podem permanecer. Não use Zerar sistema para resolver esses avisos."},
  {id:"admitted_repair",label:"Corrigir nomes e dados da admissão",permission:"imports.manage",view:"imports",importTab:"employees",chapter:"manual-import",answer:"Em Importações → Colaboradores, leia novamente a Relação de Admitidos na empresa e filial corretas. A matrícula, nome, data e cargo são lidos da mesma linha do PDF. O código da coluna Filial, como 0002, não entra no nome nem no Cartão Ponto; cartão vazio preserva cartões legítimos. A correção remove somente o código de cargo comprovadamente gravado como cartão pelo leitor antigo em cadastro com nome contaminado. Para matrículas existentes, a prévia mostra Atualizar cadastro pela matrícula e os valores atuais, ou Cadastro conferido quando já estão corretos. A coluna Situação mostra a situação atual e a data de demissão, quando cadastrada; ambas são preservadas, sem reativar demitidos, afastados ou inativos. Nome igual em outra matrícula é apenas aviso para conferir um novo vínculo com a matrícula do PDF; não troca o cadastro anterior. Para corrigir uma importação anterior, baixe um backup em Configurações → Backup e dados, use Ctrl+F5 após a atualização, confira e confirme as linhas desejadas. A correção mantém o ID, situação, data de demissão, pontos, BH, turno, folgas e vínculos gerenciais existentes. A regularização de pendentes no Cartão de Ponto também preserva a situação e a demissão das matrículas existentes. Registros ausentes são cadastrados sem duplicar os já existentes. Depois leia a Escala em Importações → Turnos para atualizar os turnos pela matrícula. A prévia vale por duas horas para o usuário, empresa e filial da leitura; dados alterados ou prévia expirada exigem reler o PDF. Leitura incompleta ou com associações duvidosas bloqueia a confirmação. Em Importações → Cartão de Ponto, Regularizar cadastros e revalidar também corrige nomes divergentes usando a Relação de Admitidos, somente nas matrículas sinalizadas. A auditoria registra os campos anteriores e novos."},
  {id:"historical_dismissed",label:"Cadastrar demitidos do ponto histórico",permission:"imports.manage",view:"imports",importTab:"employees",chapter:"manual-import",answer:"Em Importações → Colaboradores, leia o relatório de Demitidos na empresa/filial correta. Habilite a opção de cadastrar não localizados como demitidos (histórico) e selecione somente os registros conferidos. Exige matrícula, nome completo e demissão válidos; a admissão fica sem data. Matrícula de outra unidade ou ambígua não é processada. Depois leia novamente o Cartão de Ponto. Reimportar atualiza a matrícula existente."},
  {id:"bh_import",label:"Importar Banco de Horas da Senior",permission:"imports.manage",view:"imports",importTab:"bh",chapter:"manual-import",answer:"Abra Importações → Banco de Horas. Selecione empresa/filial e envie Analítico HRBH008 ou Sintético HRBH009 (PDF até 32 MB). A leitura segue as datas impressas em cada bloco, sem exigir semana, mês ou fechamento. Um PDF pode conter intervalos separados do Analítico ou várias referências do Sintético. Confira Datas do registro, saldos, matrículas e filial antes de confirmar. Lacunas entre os blocos continuam sem informação. Datas inválidas, linhas não reconhecidas e blocos sobrepostos da mesma matrícula/banco no mesmo PDF bloqueiam a gravação. Repetições não duplicam; em arquivos diferentes, a confirmação mais recente substitui a cobertura sobreposta por banco/data. O BH não altera nem libera o ponto. Os BH já confirmados continuam válidos; para arquivos antes rejeitados por vários períodos, leia e confirme novamente após a atualização. Depois execute a comparação em Ocorrências, sem reimportar o ponto."},
  {id:"period_compare",label:"Comparar semanas, meses e anos com BH e Ocorrências",permission:"occurrences.view",view:"manual",chapter:"manual-import",answer:"Em Ocorrências → Comparar períodos, abra a comparação e escolha semanas, meses ou anos na seção Períodos; na seção Filtros, selecione empresa, filial ou colaborador. Clique em Comparar períodos para carregar o resultado. Fechar comparação recolhe a área e preserva a seleção. Requer autorização de Ocorrências e acesso ao painel. Semanas vão de segunda a domingo. Para meses e anos, o padrão é fechamento 19 a 18; há alternativa calendário. Esses cortes são somente gerenciais e não limitam a leitura dos PDFs. Créditos/débitos de origem A são cruzados por matrícula/data; fechamentos e outras origens ficam fora da comparação diária. Sem cobertura aparece Sem informação, sem assumir zero nos intervalos não enviados. Saldo exige Sintético na data final e não é somado entre períodos. Ocorrências seguem as categorias do Controle de Ocorrências; cada dia conta uma vez por categoria e pode ter várias categorias. O assistente explica diferenças com regras e fontes, sem atribuir causa sem evidência. O modo noturno mantém o contraste dos textos, filtros e tabelas; a impressão conserva fundo claro. O Master escolhe o tema em Configurações → Visual → Tema, sem precisar reimportar arquivos. Refaça a comparação após importar novos arquivos."},
  {id:"import_error",label:"Erro de leitura ou totais divergentes",permission:"imports.manage",view:"imports",importTab:"point",chapter:"manual-import",answer:"Um arquivo sem texto reconhecível precisa ser exportado novamente da Senior. Em arquivos grandes, aguarde a leitura. Se a resposta do servidor for interrompida, confira o histórico antes de repetir uma confirmação. Se os dias não fecharem com o rodapé, confira os valores e o formato dos totais no PDF original; o sistema não inventa horas para liberar a importação."},
  {id:"two_punches",label:"Duas marcações podem gerar repousos?",permission:"reports.view",view:"reports",chapter:"manual-reports",answer:"Sim, duas batidas reais distintas podem delimitar a jornada, mesmo em escala de quatro marcações. O planejamento usa pausas de 20 minutos e mantém cada trecho contínuo em até 100 minutos, inclusive após a última pausa; o intervalo de refeição de pelo menos 20 minutos separa os trechos, sem ser registrado como pausa térmica. Intervalos menores não reiniciam a contagem nem bloqueiam por si só a ficha: o planejamento inclui pausas térmicas separadas de 20 minutos para manter o trabalho acumulado em até 100 minutos, sem alterar a refeição. Todas as pausas necessárias aparecem, com continuação da ficha acima de quatro. Batidas iguais, relógios inválidos, mais de uma virada ou jornada de 24 horas ou mais exigem revisão. Falta, Atestado e Jornada Incompleta explícitos da Senior continuam preservados. Para rever a classificação de pontos antigos, reimporte e confirme o cartão após conferir a origem; para recalcular jornadas válidas já salvas, basta gerar as fichas novamente."},
  {id:"thermal_law",label:"Qual regra legal o repouso usa?",permission:"reports.view",view:"reports",chapter:"manual-reports",answer:"O planejamento usa a referência do art. 253 da CLT para trabalho abrangido pela proteção ao frio: 100 minutos de trabalho contínuo e 20 minutos de repouso, computados como tempo de serviço. A quantidade acompanha a jornada, sem limite fixo de quatro pausas; a impressão cria continuação quando necessário. As pausas calculadas não alteram Trabalho ou BH da Senior. O DP e a Segurança do Trabalho precisam confirmar o enquadramento da atividade, as condições de exposição, normas específicas e instrumentos coletivos aplicáveis. O cartão sozinho não fornece essas informações. Cálculo conferido significa que o planejamento passou nas verificações; não comprova pausas realizadas nem certifica cumprimento legal. Veja a referência oficial e os detalhes no Manual → Relatórios e impressão."},
  {id:"thermal_safety",label:"Como conferir o repouso térmico calculado",permission:"reports.view",view:"reports",chapter:"manual-reports",answer:"Em Relatórios, selecione colaborador e mês. Na Validação prévia, use Conferir cálculo do repouso: a conferência verifica duração de 20 minutos, encaixe na jornada, ordem, sobreposições e todos os trechos de até 100 minutos, incluindo o final. A geração fica bloqueada se o plano falhar ou se o colaborador não tiver dados de ponto na competência. Uma refeição inferior a 20 minutos não reinicia a contagem dos 100 nem bloqueia por si só a geração. O motor distribui pausas térmicas separadas de 20 minutos dentro da jornada, sem sobrepor a refeição, e verifica também o trabalho acumulado antes e depois dela. As marcações originais são preservadas. A escala prevista não substitui marcações ausentes. Dias pendentes e cobertura parcial recebem avisos; os dias sem jornada utilizável ficam sem horários. Os campos Saída calculada e Retorno calculado representam planejamento e não comprovam pausas realizadas. Confira e registre a realização. Após atualizar, use Ctrl+F5 e gere novamente as fichas; reavalie as antigas antes de usar. Configurações → Repouso automático é exclusivo do Master para modo, autorizações e fonte; o cálculo permanece fixo em 100/20, sem variação aleatória nem teto diário de três/quatro pausas."},
  {id:"occurrence_print",label:"Totais e período do relatório de Ocorrências",permission:"reports.view",view:"manual",chapter:"manual-reports",answer:"O resumo, o cabeçalho dos gráficos e a tabela impressa devem usar os mesmos filtros e categorias. Um dia pode conter várias ocorrências; o total não é uma contagem de dias únicos. Confira a cobertura do mês e o aviso de relatório parcial. Ajustes do ponto são feitos na Senior e retornam por nova importação."},
  {id:"reports",label:"Gerar e imprimir fichas",permission:"reports.view",view:"reports",chapter:"manual-reports",answer:"Abra Relatórios, selecione empresa, filial, colaborador ou todos, turno se desejar e mês. A exclusão das fichas segue a situação do cadastro em Colaboradores: somente Ativo pode gerar relatórios, respeitadas as regras de cargo e turno. Falta, atestado, licença e folga/BH importados continuam identificados na ficha térmica automática, mesmo quando abrangem todo o mês; não mudam o cadastro automaticamente. BH positivo ou negativo em dia trabalhado mantém o cálculo pelas marcações reais. Para auxílio-doença vigente, atualize o cadastro para Afastado em Colaboradores, com permissão de edição; a ausência de marcações sozinha não altera a situação. Use Ctrl+F5 e gere novamente para aplicar aos dados já importados. Clique em Gerar ficha. Afastamentos, licenças e atestados confirmados no ponto importado recebem aviso na Validação prévia e ficam sem repousos nesses dias; auxílio-doença é identificado na ficha quando consta da ocorrência. Dias sem informação continuam pendentes. Para registros antigos, importe e confirme o cartão com as ocorrências na Central de Importações, conforme sua permissão; use Ctrl+F5 e gere novamente. Afastamento parcial não dispensa a auditoria dos dias trabalhados. A Validação prévia acompanha o tema visual, com texto e cores de status: verde para apto, amarelo para aviso e vermelho para bloqueio. Para carregar a correção de cores, use Ctrl+F5; não é necessário reimportar dados. O Repouso Térmico automático exige dados do próprio colaborador no Cartão de Ponto confirmado da competência e passa por conferência completa antes de imprimir. As pausas não são cortadas para caber: acima de quatro, a ficha recebe continuação. Horários calculados são planejamento e precisam de conferência da realização. Alterar filtros, configurações ou iniciar nova geração invalida as fichas anteriores. A ficha de Refeição mantém a assinatura manual e apresenta DSR, faltas, férias, atestados, folgas e demais ausências identificadas no ponto."},
  {id:"missing_report",label:"Colaborador não aparece ou não gera ficha",permission:"reports.view",view:"reports",chapter:"manual-reports",answer:"Confira se o colaborador está Ativo, pertence à empresa e filial selecionadas e estava admitido no mês. Se ele aparece mas não gera ficha, confira turno e a regra do cargo/função. Regras Pendentes ou “Não gerar” bloqueiam a ficha."},
  {id:"calendar",label:"Feriados e folgas",permission:"calendar.manage",view:"settings",chapter:"manual-settings",answer:"Abra Configurações → Feriados e folgas. Escolha o ano, gere os feriados e cadastre ajustes ou folgas individuais. Essas informações serão refletidas nas fichas."},
  {id:"settings",label:"Configurar cargos e o sistema",permission:"settings.view",view:"settings",chapter:"manual-settings",answer:"Abra Configurações e escolha a área disponível no seu perfil. Cargos novos importados ficam Pendentes até que a regra de relatórios seja conferida."},
  {id:"companies",label:"Empresas e filiais",permission:"admin",view:"companies",chapter:"manual-companies",answer:"Abra Empresas para cadastrar ou editar a empresa e suas filiais. Confira CNPJ, código interno e vínculos antes de inativar qualquer registro."},
  {id:"users",label:"Usuários e perfis",permission:"admin",view:"users",chapter:"manual-users",answer:"Abra Usuários para cadastrar acessos e vincular filiais. Em Configurações → Perfis de usuário, libere somente as funções necessárias. O conteúdo de ajuda seguirá essas permissões."},
  {id:"backup_history",label:"Backup do ponto, BH e acompanhamentos",permission:"admin",view:"settings",chapter:"manual-settings",answer:"Em Configurações → Backup e dados, gere um novo backup após atualizar. Ele preserva dias e marcações do ponto, valores de BH, acompanhamentos de revisão e relatórios de BH. Arquivos antigos sem esses históricos não conseguem recuperá-los: reimporte os PDFs originais e refaça acompanhamentos ausentes. Restaurar é exclusivo do Master, substitui os dados atuais e exige baixar primeiro um backup de segurança. Depois da restauração, confira os históricos e execute os testes do sistema."},
  {id:"night_mode",label:"Modo noturno e leitura das telas",permission:"",view:"manual",chapter:"manual-safety",answer:"O modo noturno usa contraste próprio nos textos, números, filtros, tabelas, listas e avisos de todos os módulos. Sucesso, atenção e bloqueio mantêm cores distintas. O Master escolhe Claro, Escuro ou Sistema em Configurações → Visual → Tema; os demais perfis usam a aparência definida. Não é necessário reimportar arquivos e os dados não mudam. A impressão das fichas e relatórios conserva o fundo claro para papel."},
  {id:"safety",label:"Duplicidade, readmissão ou erro",permission:"",view:"manual",chapter:"manual-safety",answer:"Compare sempre as matrículas. Matrículas diferentes podem indicar readmissão; matrícula igual pode ser duplicidade. Não exclua histórico válido e não confirme importações incompletas."}
];

let activeHelpTopic=null;
let activeHelpCategory=null;

const helpCategories=[
  {id:"overview",label:"Painel, acesso e segurança",topics:["access","dashboard","night_mode","safety","valid_filters"]},
  {id:"employees",label:"Colaboradores",topics:["employee_new","employee_find"]},
  {id:"teams",label:"Coordenadores e equipes",topics:["coordinator_new","coordinator_team"]},
  {id:"imports",label:"Importação Senior e turnos",topics:["timecard","import","admitted_repair","shifts","shift_pdf_pages","cleanup","historical_dismissed","bh_import","period_compare","import_error"]},
  {id:"reports",label:"Relatórios e fichas",topics:["reports","thermal_safety","missing_report","two_punches","occurrence_print"]},
  {id:"settings",label:"Configurações e calendário",topics:["calendar","settings"]},
  {id:"admin",label:"Administração do sistema",topics:["companies","users","backup_history"]}
];

function allowedHelpTopics(){
  return helpTopics.filter(topic=>hasEffectivePermission(topic.permission));
}

function appendHelpMessage(text,type="bot"){
  const message=document.createElement("div");
  message.className=`help-message ${type}`;
  message.textContent=text;
  $("help-conversation").appendChild(message);
  $("help-conversation").scrollTop=$("help-conversation").scrollHeight;
}

function renderHelpStart(resetConversation=true){
  activeHelpTopic=null;
  activeHelpCategory=null;
  if(resetConversation){
    $("help-conversation").innerHTML="";
    appendHelpMessage(currentUser?.isMasterAdmin===true
      ?"Olá! Você está no suporte completo do Administrador Master. Em que posso ajudar?"
      :currentUser?.role==="ADMIN"
      ?"Olá! Preparei a ajuda para o perfil Administrador, respeitando as proteções do Master. Em que posso ajudar?"
      :`Olá! Preparei a ajuda de acordo com o perfil ${currentUser?.profileName||"do seu usuário"}. Em que posso ajudar?`);
  }
  const options=$("help-options");
  options.innerHTML="";
  const allowedIds=new Set(allowedHelpTopics().map(topic=>topic.id));
  helpCategories.filter(category=>category.topics.some(topicId=>allowedIds.has(topicId))).forEach(category=>{
    const button=document.createElement("button");
    button.type="button";
    button.className="help-option";
    button.textContent=category.label;
    button.onclick=()=>openHelpCategory(category.id,true);
    options.appendChild(button);
  });
  $("help-back").hidden=true;
  $("help-whatsapp").hidden=true;
}

function openHelpCategory(categoryId,addMessage=false){
  const allowedById=new Map(allowedHelpTopics().map(topic=>[topic.id,topic]));
  const category=helpCategories.find(item=>item.id===categoryId);
  if(!category)return;
  const topics=category.topics.map(topicId=>allowedById.get(topicId)).filter(Boolean);
  if(!topics.length)return;
  activeHelpCategory=category;
  activeHelpTopic=null;
  if(addMessage){
    appendHelpMessage(category.label,"user");
    appendHelpMessage("Certo. Qual é a sua dúvida nesse assunto?");
  }
  const options=$("help-options");
  options.innerHTML="";
  topics.forEach(topic=>{
    const button=document.createElement("button");
    button.type="button";
    button.className="help-option";
    button.textContent=topic.label;
    button.onclick=()=>openHelpTopic(topic.id);
    options.appendChild(button);
  });
  $("help-back").hidden=false;
  $("help-whatsapp").hidden=true;
}

function openHelpTopic(topicId){
  const topic=allowedHelpTopics().find(item=>item.id===topicId);
  if(!topic)return;
  activeHelpTopic=topic;
  appendHelpMessage(topic.label,"user");
  appendHelpMessage(topic.answer);
  const options=$("help-options");
  options.innerHTML="";
  const actions=[
    ["Ir para essa tela",async()=>{navigate(topic.view);if(topic.importTab&&typeof window.setImportModule==="function")await window.setImportModule(topic.importTab);}],
    ["Ver no Manual",()=>{navigate("manual");setTimeout(()=>$(topic.chapter)?.scrollIntoView({behavior:"smooth",block:"start"}),50);}],
    ["Minha dúvida foi resolvida",()=>{appendHelpMessage("Que bom! Se precisar, escolha outro assunto.");renderHelpStart(false);}],
    ["Ainda preciso de ajuda",()=>showHelpContact(topic)]
  ];
  actions.forEach(([label,handler])=>{
    const button=document.createElement("button");
    button.type="button";
    button.className="help-option";
    button.textContent=label;
    button.onclick=handler;
    options.appendChild(button);
  });
  $("help-back").hidden=false;
}

function showHelpContact(topic=activeHelpTopic){
  appendHelpMessage("Se a orientação não resolveu, escolha um dos canais de suporte disponíveis. Revise a mensagem antes de enviar.");
  if(visualSettings?.supportHours)appendHelpMessage(`Horário informado: ${visualSettings.supportHours}.`);
  $("help-options").innerHTML="";
  const whatsapp=String(visualSettings?.supportWhatsapp||"").replace(/\D/g,"");
  const email=String(visualSettings?.supportEmail||"").trim();
  $("help-whatsapp").hidden=!whatsapp;
  $("help-email").hidden=!email;
  if(!whatsapp&&!email){
    appendHelpMessage("O Administrador ainda não cadastrou WhatsApp ou e-mail de suporte. Consulte o responsável pelo sistema.");
  }
  $("help-back").hidden=false;
}

async function loadSupportUserContext(){
  if(!currentUser||!token)return;
  const identity=await api("/api/auth/me");
  currentUser={
    ...currentUser,
    companyName:identity?.company_name||null,
    branchNames:Array.isArray(identity?.branch_names)?identity.branch_names.filter(Boolean):[]
  };
  sessionStorage.setItem("user",JSON.stringify(currentUser));
}

function supportAccessIdentity(){
  const isAdmin=currentUser?.role==="ADMIN";
  const companyFromCache=companies.find(company=>String(company.id)===String(currentUser?.companyId));
  const company=currentUser?.companyName||companyFromCache?.trade_name||companyFromCache?.legal_name||
    (isAdmin?"Acesso administrativo geral":"Não identificada");
  const cachedBranches=Array.isArray(currentUser?.branchNames)?currentUser.branchNames.filter(Boolean):[];
  const branchIds=new Set((currentUser?.branchIds||[]).map(String));
  const branchesFromCache=branches
    .filter(branch=>branchIds.has(String(branch.id)))
    .map(branch=>branch.name)
    .filter(Boolean);
  const branchNames=cachedBranches.length?cachedBranches:branchesFromCache;
  return {
    company,
    branches:isAdmin?"Todas as filiais":(branchNames.join(", ")||"Não identificada")
  };
}

function supportSelectionPath(channel="WhatsApp"){
  return [
    activeHelpCategory?.label,
    activeHelpTopic?.label,
    "Ainda preciso de ajuda",
    channel==="E-mail"?"Enviar e-mail ao suporte":"Falar pelo WhatsApp"
  ].filter(Boolean);
}

function supportRequestDetails(channel="WhatsApp"){
  const profile=currentUser?.profileName||(currentUser?.role==="ADMIN"?"Administrador":currentUser?.role||"Usuário");
  const access=supportAccessIdentity();
  const selection=supportSelectionPath(channel);
  return {
    subject:`Ajuda no Controle Térmico — ${activeHelpTopic?.label||"Dúvida no sistema"}`,
    message:[
      `Olá${visualSettings?.supportName?`, ${visualSettings.supportName}`:""}! Meu nome é ${currentUser?.name||"Usuário"} e preciso de suporte no Controle Térmico.`,
      "",
      "Dados do acesso:",
      `Usuário: ${currentUser?.name||"Não identificado"}`,
      `Perfil: ${profile}`,
      `Empresa: ${access.company}`,
      `Filial: ${access.branches}`,
      "",
      "Opções selecionadas no Assistente:",
      ...selection.map((label,index)=>`${index+1}. ${label}`),
      "",
      `Assunto: ${activeHelpTopic?.label||"Dúvida no sistema"}`,
      `Versão: V1.0.26 Beta`,
      "",
      "Descreva aqui o que aconteceu: "
    ].join("\n")
  };
}

function prepareHelpAssistant(){
  if(!$("help-conversation").children.length)renderHelpStart(true);
}

const HELP_WIDGET_POSITION_KEY="controle_termico_help_position";
let helpDragState=null;

function helpWidgetCanDrag(){
  return window.innerWidth>650;
}

function clampHelpWidgetPosition(left,top){
  const widget=$("help");
  const margin=8;
  const width=widget?.offsetWidth||410;
  const height=widget?.offsetHeight||650;
  return {
    left:Math.min(Math.max(margin,left),Math.max(margin,window.innerWidth-width-margin)),
    top:Math.min(Math.max(margin,top),Math.max(margin,window.innerHeight-height-margin))
  };
}

function applyHelpWidgetPosition(position){
  const widget=$("help");
  if(!widget)return;
  if(!helpWidgetCanDrag()){
    widget.style.removeProperty("left");
    widget.style.removeProperty("top");
    widget.style.removeProperty("right");
    widget.style.removeProperty("bottom");
    return;
  }
  const left=Number(position?.left);
  const top=Number(position?.top);
  const next=clampHelpWidgetPosition(Number.isFinite(left)?left:20,Number.isFinite(top)?top:16);
  widget.style.left=`${next.left}px`;
  widget.style.top=`${next.top}px`;
  widget.style.right="auto";
  widget.style.bottom="auto";
}

function restoreHelpWidgetPosition(){
  if(!helpWidgetCanDrag())return applyHelpWidgetPosition(null);
  try{
    const saved=JSON.parse(localStorage.getItem(HELP_WIDGET_POSITION_KEY)||"null");
    if(Number.isFinite(saved?.left)&&Number.isFinite(saved?.top))applyHelpWidgetPosition(saved);
  }catch(error){}
}

function saveHelpWidgetPosition(){
  const widget=$("help");
  if(!widget||!helpWidgetCanDrag())return;
  const rect=widget.getBoundingClientRect();
  try{
    localStorage.setItem(HELP_WIDGET_POSITION_KEY,JSON.stringify({left:Math.round(rect.left),top:Math.round(rect.top)}));
  }catch(error){}
}

function openHelpWidget(){
  const widget=$("help");
  if(!widget)return;
  prepareHelpAssistant();
  widget.hidden=false;
  widget.classList.add("open");
  $("help-floating-launcher")?.classList.add("active");
  $("help-floating-launcher")?.setAttribute("aria-label","Fechar Assistente Virtual");
  restoreHelpWidgetPosition();
}

function closeHelpWidget(){
  const widget=$("help");
  if(!widget)return;
  widget.classList.remove("open");
  widget.hidden=true;
  $("help-floating-launcher")?.classList.remove("active");
  $("help-floating-launcher")?.setAttribute("aria-label","Abrir Assistente Virtual");
}

function toggleHelpWidget(){
  if($("help")?.hidden)openHelpWidget();
  else closeHelpWidget();
}

if($("help-floating-launcher"))$("help-floating-launcher").onclick=toggleHelpWidget;
if($("help-close"))$("help-close").onclick=closeHelpWidget;

const helpDragHandle=$("help-drag-handle");
if(helpDragHandle){
  helpDragHandle.addEventListener("pointerdown",event=>{
    if(!helpWidgetCanDrag()||event.button!==0||event.target.closest("button"))return;
    const widget=$("help");
    const rect=widget.getBoundingClientRect();
    helpDragState={pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,left:rect.left,top:rect.top};
    widget.classList.add("dragging");
    widget.style.left=`${rect.left}px`;
    widget.style.top=`${rect.top}px`;
    widget.style.right="auto";
    widget.style.bottom="auto";
    helpDragHandle.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  });
  helpDragHandle.addEventListener("pointermove",event=>{
    if(!helpDragState||helpDragState.pointerId!==event.pointerId)return;
    const next=clampHelpWidgetPosition(
      helpDragState.left+event.clientX-helpDragState.startX,
      helpDragState.top+event.clientY-helpDragState.startY
    );
    $("help").style.left=`${next.left}px`;
    $("help").style.top=`${next.top}px`;
    event.preventDefault();
  });
  const finishHelpDrag=event=>{
    if(!helpDragState||helpDragState.pointerId!==event.pointerId)return;
    helpDragHandle.releasePointerCapture?.(event.pointerId);
    helpDragState=null;
    $("help")?.classList.remove("dragging");
    saveHelpWidgetPosition();
  };
  helpDragHandle.addEventListener("pointerup",finishHelpDrag);
  helpDragHandle.addEventListener("pointercancel",finishHelpDrag);
}

window.addEventListener("resize",()=>{
  if(!$("help")?.hidden){
    if(helpWidgetCanDrag())restoreHelpWidgetPosition();
    else applyHelpWidgetPosition(null);
  }
});

document.addEventListener("keydown",event=>{
  if(event.key==="Escape"&&!$("help")?.hidden)closeHelpWidget();
});

if($("help-restart"))$("help-restart").onclick=()=>renderHelpStart(true);
if($("help-back"))$("help-back").onclick=()=>{
  if(activeHelpTopic&&activeHelpCategory)openHelpCategory(activeHelpCategory.id,false);
  else renderHelpStart(false);
};
if($("help-whatsapp"))$("help-whatsapp").onclick=()=>{
  let whatsapp=String(visualSettings?.supportWhatsapp||"").replace(/\D/g,"");
  if(whatsapp.length===10||whatsapp.length===11)whatsapp=`55${whatsapp}`;
  if(!whatsapp){toast("WhatsApp de suporte não configurado.","warning");return;}
  const {message}=supportRequestDetails("WhatsApp");
  window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`,"_blank","noopener,noreferrer");
};

if($("help-email"))$("help-email").onclick=()=>{
  const email=String(visualSettings?.supportEmail||"").trim().replace(/[\r\n?&#]/g,"");
  if(!email){toast("E-mail de suporte não configurado.","warning");return;}
  const {subject,message}=supportRequestDetails("E-mail");
  window.location.href=`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
};

if($("manual-expand-all")){
  $("manual-expand-all").onclick=()=>{
    const visibleChapters=Array.from(document.querySelectorAll(".manual-chapter:not([hidden])"));
    const shouldOpen=visibleChapters.some(chapter=>!chapter.open);
    visibleChapters.forEach(chapter=>chapter.open=shouldOpen);
    $("manual-expand-all").textContent=shouldOpen?"Fechar todos":"Abrir todos";
  };
}

function prepareManualForPrint(){
  document.querySelectorAll(".manual-chapter:not([hidden])").forEach(chapter=>chapter.open=true);
  document.body.classList.add("printing-manual");
}

function finishManualPrint(){
  document.body.classList.remove("printing-manual");
}

function escapeManualPrintHtml(value=""){
  return String(value)
    .replace(/&/g,"&amp;")
    .replace(/</g,"&lt;")
    .replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;")
    .replace(/'/g,"&#039;");
}

window.addEventListener("beforeprint",()=>{
  if($("manual")?.classList.contains("active"))prepareManualForPrint();
});
window.addEventListener("afterprint",finishManualPrint);

if($("manual-print")){
  $("manual-print").onclick=()=>{
    const printWindow=window.open("","_blank","width=1100,height=820");
    if(!printWindow){
      toast("O navegador bloqueou a janela de impressão. Permita pop-ups para este sistema.","error");
      return;
    }

    const source=$("manual-content").cloneNode(true);
    source.querySelector("#manual-no-results")?.remove();
    source.querySelectorAll(".manual-chapter[hidden]").forEach(chapter=>chapter.remove());
    source.querySelectorAll(".manual-chapter").forEach(chapter=>{
      chapter.open=true;
      chapter.removeAttribute("hidden");
    });

    const title=visualSettings?.systemName||"Controle Térmico";
    const printedAt=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short"}).format(new Date());
    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Manual do Sistema — ${escapeManualPrintHtml(title)}</title>
      <style>
        @page{size:A4 portrait;margin:12mm}
        *{box-sizing:border-box}body{margin:0;background:#fff;color:#1f2937;font-family:Arial,sans-serif;font-size:12px;line-height:1.45}
        .print-actions{position:sticky;top:0;z-index:5;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 18px;background:#0e3554;color:#fff}
        .print-actions button{border:0;border-radius:8px;padding:9px 15px;background:#fff;color:#0e3554;font-weight:800;cursor:pointer}
        .print-cover{padding:24px;margin-bottom:12px;border-radius:14px;background:#0e3554;color:#fff}.print-cover h1{margin:0 0 6px;font-size:25px}.print-cover p{margin:0;color:#e6f1f8}
        .manual-content{display:block}.manual-no-results{display:none!important}.manual-chapter{display:block!important;margin:0 0 12px;border:1px solid #cfd8df;border-radius:11px;overflow:hidden;break-inside:auto;box-shadow:none}
        .manual-chapter summary{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#f4f8fb;border-bottom:1px solid #d9e0e7;list-style:none}.manual-chapter summary::-webkit-details-marker{display:none}.manual-chapter summary::after{display:none!important}
        .manual-chapter summary>span:last-child{display:grid;gap:2px}.manual-chapter summary strong{font-size:15px;color:#173a55}.manual-chapter summary small{color:#5f6b75}
        .manual-number{display:grid;place-items:center;min-width:30px;height:30px;border-radius:8px;background:#dcebf5;color:#154c79;font-weight:900}
        .manual-body{display:block!important;padding:13px 15px}.manual-body h4{margin:12px 0 4px;color:#0e3554}.manual-body p{margin:4px 0 8px}.manual-body li{margin-bottom:3px}
        .manual-note{margin-top:9px;padding:9px 11px;border-radius:7px;border-left:4px solid}.manual-note.info{background:#edf7ff;border-color:#1976a8}.manual-note.warning{background:#fff8e7;border-color:#d28b00}.manual-note.danger{background:#fff0f0;border-color:#bd2c2c}
        .manual-illustration,.manual-flow,.manual-mini-dashboard,.manual-permission-illustration,.manual-status-grid,.manual-import-types,.manual-settings-grid,.manual-record-card,.manual-shift-clock,.manual-report-preview,.manual-checklist{margin:0 0 10px;padding:11px;border:1px solid #d9e0e7;border-radius:8px;background:#f8fafc}
        .illustration-window{width:260px;max-width:100%;margin:auto;display:grid;gap:5px;padding:10px;background:#fff;border:1px solid #d9e0e7}.illustration-logo{display:grid;place-items:center;width:34px;height:34px;margin:auto;border-radius:8px;background:#0e3554;color:#fff;font-weight:900}.illustration-window i,.illustration-window b{padding:5px;border:1px solid #d9e0e7;font-style:normal}.illustration-window b{background:#154c79;color:#fff;text-align:center}
        .manual-flow,.manual-shift-clock{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap}.manual-flow span{padding:6px 9px;border:1px solid #bfcfd9;border-radius:6px;background:#fff;font-weight:800}.manual-flow i{font-style:normal}
        .manual-mini-dashboard,.manual-permission-illustration,.manual-status-grid,.manual-import-types,.manual-settings-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:7px}.manual-mini-dashboard span,.manual-permission-illustration span,.manual-status-grid span,.manual-import-types article,.manual-settings-grid article{display:grid;gap:2px;padding:7px;border:1px solid #d9e0e7;border-radius:6px;background:#fff}.manual-mini-dashboard b{font-size:18px}.manual-import-types span,.manual-settings-grid span{color:#5f6b75;font-size:10px}
        .manual-record-card{position:relative;display:grid}.manual-record-card span{color:#5f6b75}.manual-record-card em{position:absolute;right:10px;top:10px;color:#137333;font-weight:900;font-style:normal}.manual-shift-clock{background:#0e3554;color:#fff}.manual-shift-clock i{width:24px;height:2px;background:#79b6dd}
        .manual-report-preview{text-align:center}.manual-report-preview>*{display:block}.manual-report-preview i{height:14px;margin-top:4px;border:1px solid #aab3ba}.manual-checklist{display:grid;gap:3px;background:#edf8f1}.manual-checklist label{display:block}.manual-status-grid{grid-template-columns:repeat(4,1fr)}
        .print-footer{margin-top:14px;padding-top:8px;border-top:1px solid #d9e0e7;color:#6b7280;text-align:center;font-size:10px}
        @media print{.print-actions{display:none!important}.print-cover{-webkit-print-color-adjust:exact;print-color-adjust:exact}.manual-chapter{break-inside:avoid}.manual-note,.manual-shift-clock{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
      </style></head><body>
      <div class="print-actions"><strong>Pré-visualização do Manual</strong><button id="manual-print-action" type="button">Imprimir</button></div>
      <header class="print-cover"><h1>Manual do Sistema</h1><p>${escapeManualPrintHtml(title)} — instruções completas de utilização</p></header>
      ${source.outerHTML}
      <footer class="print-footer">Manual gerado em ${escapeManualPrintHtml(printedAt)}</footer>
      </body></html>`);
    printWindow.document.close();
  const manualPrintButton=printWindow.document.getElementById("manual-print-action");
  if(manualPrintButton)manualPrintButton.onclick=()=>printWindow.print();
    printWindow.focus();
    setTimeout(()=>printWindow.print(),350);
  };
}
