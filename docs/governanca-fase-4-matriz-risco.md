# Governança MatrixIA — Fase 4: matriz de risco e correção segura

## Objetivo

Este documento consolida o comportamento esperado das operações sensíveis da Mesa de Trabalho. Ele complementa as jornadas e a Auditoria existentes sem substituir as validações, permissões ou registros das RPCs server-side.

A regra geral é: **a jornada explica e confirma; o servidor autoriza, grava, audita e recalcula o resultado efetivo**.

## Matriz de operações

| Operação | Risco | Confirmação antes da gravação | Auditoria esperada | Falha e retomada | Correção aprovada |
| --- | --- | --- | --- | --- | --- |
| Aprovar ou rejeitar convite | Alto | Pessoa, módulos, papel, unidade e tarefas válidas/ inválidas | Decisão, ator, horário, solicitação e resultado pela operação server-side | Permanecer na decisão; não exibir sucesso; permitir nova tentativa somente após revisar o erro | Reabrir a solicitação ou usar a retaguarda conforme o estado retornado; não aprovar novamente por duplicidade |
| Criar ou alterar atribuição | Alto | Estado anterior, proposta, papel, unidade, módulos, tarefas, escopos, vigência e justificativa | Atribuição afetada, operação, ator, horário, resultado e justificativa | Falha total mantém a jornada ativa com erro; falha parcial preserva o ID e permite sincronizar escopos sem recriar a atribuição | Corrigir na jornada de atribuição ou na retaguarda; não executar rollback automático sem regra server-side |
| Criar unidade durante atribuição | Alto | Nome, código, tipo, unidade superior e efeito da criação | Unidade criada e operação registrada pela RPC existente | Se a atribuição falhar depois, a unidade permanece criada e a jornada informa essa condição | Revisar a unidade na retaguarda; não excluir automaticamente a unidade criada |
| Alterar escopos de atribuição | Alto | Escopos atuais versus propostos, tipo, chave e justificativa | Inclusão/remoção de escopo e resultado por RPC protegida | Preservar o ID da atribuição; permitir retry idempotente da sincronização; bloquear retry quando o ID não for confiável | Corrigir somente os escopos divergentes, com nova confirmação |
| Ativar, inativar ou reativar usuário | Alto | Pessoa, estado atual, estado proposto, atribuições vinculadas e impacto esperado | Usuário afetado, estado anterior/novo, ator, horário e resultado da RPC | Manter confirmação se a RPC falhar; exibir erro; não mostrar “estado atualizado” | Reexecutar a jornada após recarregar o estado server-side; não alterar atribuições manualmente para simular sucesso |
| Encerrar atribuição | Alto | Atribuição, pessoa, origem do acesso e consequência sobre acesso efetivo | Atribuição afetada, operação, ator, horário e resultado | Não remover a jornada de confirmação nem afirmar encerramento antes da resposta | Reabrir uma nova atribuição, se permitido pela regra; não restaurar automaticamente o registro encerrado |
| Alterar catálogo de módulos | Médio/alto | Módulo, estado atual, novo estado e impacto nos acessos | Módulo, operação, ator, horário e resultado | Manter formulário e erro; recarregar catálogo antes de tentar novamente | Corrigir pelo editor administrativo; não alterar acessos efetivos diretamente |
| Revisar grants por tarefa | Alto | Atribuição, tarefas incluídas/removidas e justificativa quando exigida | Grant, operação, ator, horário e resultado | Manter confirmação aberta quando a RPC falhar; não informar sucesso | Repetir após recarregar a atribuição e o catálogo; não criar tarefa paralela no front-end |
| Consultar acessos efetivos ou Auditoria | Consulta | Não há confirmação de gravação | Registrar somente se o backend já registrar a consulta; não criar evento de alteração | Exibir indisponibilidade/erro sem converter em lista vazia | Corrigir o filtro ou repetir a consulta; não inferir acesso ausente |

## Contrato de confirmação

Toda alteração classificada como alto risco deve apresentar, antes da chamada server-side:

- pessoa ou recurso afetado;
- estado atual conhecido;
- estado ou resultado esperado;
- impacto sobre atribuições, escopos ou acessos;
- justificativa, quando exigida pelo contrato da operação;
- indicação de que a autorização final e a auditoria pertencem ao servidor.

Cancelar, voltar ou fechar a confirmação não chama RPC. A operação somente começa no botão de confirmação explícita.

## Contrato de auditoria

A fonte de verdade do evento é o registro server-side existente. O evento deve permitir identificar, conforme os campos disponíveis no backend:

- ator;
- horário;
- entidade e identificador afetados;
- operação;
- resultado — sucesso, falha, cancelamento ou operação parcial;
- justificativa ou contexto operacional quando aplicável.

Os eventos da jornada (`events`) servem para preservar o ciclo de vida e a retomada local. Eles não substituem a Auditoria server-side nem devem ser apresentados como prova de autorização ou de gravação concluída.

## Falha, repetição e concorrência

1. **Antes da gravação:** erros de validação bloqueiam o avanço e explicam o dado ou regra pendente.
2. **Falha total:** a jornada permanece ativa ou bloqueada com erro; nunca apresenta resultado de sucesso.
3. **Falha parcial:** a interface informa exatamente o que foi salvo e o que ficou pendente. O retry deve usar o identificador confirmado e não recriar a entidade.
4. **Resposta sem identificador confiável:** a repetição fica bloqueada para evitar duplicidade e a pessoa é encaminhada à retaguarda.
5. **Concorrência:** após falha, retomada ou retry, os dados devem ser recarregados do servidor antes de nova confirmação. O frontend não assume que o estado local continua vigente.
6. **Cancelamento:** registra o cancelamento no ciclo da jornada quando o contrato da aplicação permitir, sem chamar a operação de gravação.

## Correção segura

A Fase 4 não oferece rollback automático genérico. Quando a regra de domínio não garante reversão segura, a jornada deve encaminhar para:

- nova confirmação da operação inversa, quando houver RPC e regra aprovadas;
- manutenção de atribuições ou estado de usuário;
- consulta da Auditoria para identificar o evento original;
- procedimento administrativo aprovado pela área responsável.

A retaguarda administrativa permanece disponível até que cada jornada tenha sido validada funcionalmente.

## Critérios do checkpoint

- nenhuma alteração sensível sem confirmação explícita;
- falha nunca exibida como sucesso;
- sucesso, falha, cancelamento e parcial distinguíveis no ciclo da jornada;
- retry de atribuição parcial sem recriação;
- correção sem rollback inventado;
- Auditoria server-side preservada como fonte de verdade;
- testes cobrindo confirmação, falha, retomada e cancelamento.
