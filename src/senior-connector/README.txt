CONTROLE TÉRMICO — CONECTOR SENIOR BETA.116

MONITOR 24H COM COLETA EM BLOCOS E RECONEXÃO AUTOMÁTICA
- O conector verifica a Senior a cada 2 horas, 24 horas por dia:
  00h, 02h, 04h, 06h, 08h, 10h, 12h, 14h, 16h, 18h, 20h e 22h.
- O Edge precisa permanecer em execução.
- A sessão da Senior precisa continuar válida.
- A aba do Controle Térmico não precisa ficar aberta.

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


1.1.7 • Em Ocorrências → Central de Conferência de Ponto, o Administrador Master escolhe empresa, filial e competência e clica em Consultar filial e competência. Atualize os cartões pela importação habitual. No Beta, atualize a extensão Conector Senior para 1.1.7, recarregue o DP360 e clique em Ler ✓ da Senior. Mantenha um único espelho aberto na Senior e percorra os colaboradores, aguardando a leitura de cada um. Pare a leitura ao terminar. Funciona para empresa 1, tipo 1, com nome e matrícula coincidentes. Verde registra a última verificação observada, sem indicar abono. Azul registra revisão local. Sem leitura indica ausência de confirmação. Revisar salva ou reabre o dia com nota. Histórico mostra os últimos 100 eventos. Reimportações podem reabrir dias. O filtro de novatos exige data de admissão inicial. Confira os cartões, a coleta e as duas fontes antes de concluir. Exporte a seleção em XML do Excel ou imprima em PDF. O painel não grava na Senior.
