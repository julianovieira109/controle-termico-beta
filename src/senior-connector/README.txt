CONTROLE TÉRMICO — CONECTOR SENIOR 1.1.10

MONITOR 24H COM COLETA EM BLOCOS E RECONEXÃO AUTOMÁTICA
- O conector verifica a Senior a cada 2 horas, 24 horas por dia:
  00h, 02h, 04h, 06h, 08h, 10h, 12h, 14h, 16h, 18h, 20h e 22h.
- O Edge precisa permanecer em execução.
- A sessão da Senior precisa continuar válida.
- A aba do Controle Térmico não precisa ficar aberta.

RECUPERAÇÃO DA LEITURA
Se a aba estiver ausente ou em uso, o conector confere a disponibilidade até cinco vezes, a cada três minutos. Só retoma com uma única aba do Gestão do Ponto em segundo plano. Não abre sessão nem preenche credenciais. Deixe Acertos da minha equipe em Todos, filial 02, primeira página, sem filtro individual. Se a sessão expirar, entre novamente. Se o cálculo não for reconhecido, recarregue a lista, abra um cartão da competência e volte à lista antes de usar Verificar agora. A leitura completa depende de cartões e dias validados no Beta.

INSTALAÇÃO / ATUALIZAÇÃO
1. Extraia este ZIP para uma pasta fixa, por exemplo:
   C:\ControleTermico\ConectorSenior

2. No Microsoft Edge, abra:
   edge://extensions

3. Ative "Modo de desenvolvedor".

4. Se já existir uma versão anterior do Conector Senior:
   - remova ou recarregue a extensão depois de substituir os arquivos da pasta.

5. Clique em "Carregar sem compactação" e selecione a pasta extraída.

6. Mantenha a Senior aberta e autenticada em uma aba.

7. Abra o Controle Térmico Beta:
   Importações > Senior Direto

8. Ative "Monitor 24h".

SEGURANÇA
- As consultas na Senior são somente GET.
- Senha, cookie e assertion da Senior não são enviados ao Controle Térmico.
- O servidor recebe somente os dados operacionais já retornados pela Senior.
- O monitor usa uma chave própria, revogável, emitida pelo Controle Térmico.
- Ao desativar o monitor, a chave é trocada e deixa de funcionar.


1.1.10 • O Administrador Master seleciona empresa, filial e competência em Ocorrências. A Central de Conferência de Ponto consulta os cartões ao abrir. Os CSV são opcionais. Para automatizar, em Senior Direto, com permissão de importação, baixe o Conector Senior 1.1.10, atualize a extensão no Edge e ative o monitor 24h para a filial. Mantenha o navegador aberto e a sessão autenticada na primeira página de Acertos da minha equipe, Todos, filial 02 Tranzilog, competência atual, em uma única aba em segundo plano. Nas horas pares o monitor coleta o ponto e tenta percorrer os espelhos do tipo 1, empresa 1. A navegação para se a aba for ativada. A versão 1.1.10 percorre páginas em blocos, com retorno à primeira página. Se você interromper a leitura, volte a Todos e use Verificar agora. Ao esgotar o tempo do bloco, o monitor programa a continuação após um minuto, até sete rodadas na mesma sessão em 30 minutos. A retomada exige a mesma aba, período e lista. Cartões com ponto alterado são relidos. Confira o total lido no painel. Uma leitura parcial não garante a situação atual de dias anteriores. Confira horário, cobertura e leitura de cada dia. Cartões alterados exigem nova revisão. O monitor mantém revisões locais dos dias sem alteração material. As fontes externas exigem conexão própria para o cruzamento automático. O cadastro semanal depende de DP_WEEKLY_DRIVE (companyId, branchId, userId do Master e folderId) e DP_SHEETS_SERVICE_ACCOUNT configurados em ambiente privado com permissão de leitura. A pasta restrita deve conter um PDF de cada tipo, atualizado nos últimos sete dias (Relação de Admitidos - Ultimos 5 Meses, Relação de Demitidos - Ultimos 5 Meses, Relação de Colaboradores - Transzilog e ESCALA). Os quatro relatórios devem identificar a filial. A rotina roda na primeira oportunidade e respeita sete dias entre importações. Dados conflitantes ficam para conferência. A ausência de uma matrícula não indica desligamento. Após a importação, os módulos consultam a versão em até um minuto com o painel visível. Preserve alterações de escala antes de sair da tela. Verde registra a última verificação observada, sem indicar abono. Azul registra revisão local. Sem leitura indica ausência de confirmação. Revisar salva ou reabre o dia com nota. Histórico mostra os últimos 100 eventos. Reimportações podem reabrir dias. O filtro de novatos exige data de admissão inicial. Confira os cartões, a coleta e as duas fontes antes de concluir. Exporte a seleção em XML do Excel ou imprima em PDF. O painel não grava na Senior.
