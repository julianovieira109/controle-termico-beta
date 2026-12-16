# DP360 Connect — V0.1.0

## Escopo inicial
Integração de consulta ao DP360 Beta, sem alteração de dados oficiais.
Primeiro módulo: escalas 5x2, opções de empresa/filial e estado do planejamento.
APIs existentes: GET /api/escalas-5x2/options e GET /api/escalas-5x2/state.
O estado exige companyId e branchId válidos.

## Segurança
- Identidade de serviço não administrativa, com roster.view e escopo explícito de filial.
- Não reutilizar JWT_SECRET, conta Master ou senha pessoal no conector.
- Credenciais em armazenamento seguro, nunca no Git.
- Lista explícita de operações; nenhuma URL arbitrária ou método de escrita.
- Revogação, expiração, limitação de requisições e auditoria sem registrar dados pessoais ou tokens.
- Verificar permissões e escopo no servidor a cada consulta.
- Não chamar POST /auto-rest: essa operação pode gravar planejamento.

## Critérios de aceite
- Consulta autorizada retorna opções e planejamento.
- Sem credencial, credencial revogada ou expirada: acesso negado.
- Outra filial: acesso negado.
- Operações de escrita: indisponíveis.
- Nenhuma alteração de dados em consultas.
- Testes automatizados e revisão antes de publicação no Beta.
- Conexão ChatGPT depende de transporte MCP e autenticação compatíveis, ainda a validar.

## Estado
Especificação inicial; implementação, testes e publicação pendentes.
