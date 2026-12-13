# Governança MatrixIA — Fase 6

## Resultado desta rodada

A Fase 6 foi tratada como fase de ativação de enforcement granular, não como uma mudança visual. O plano exige que a ativação ocorra somente depois da confirmação da matriz, dos contratos server-side, das policies, dos grants e dos testes negativos. Neste clone, as definições centrais de Governança continuam ausentes: as RPCs são chamadas pelo frontend, mas não há migrações versionadas suficientes para afirmar o schema, os vínculos de tarefa, o cálculo de acesso efetivo ou a configuração server-side do enforcement.

Por esse motivo, nenhum bloqueio por tarefa foi ativado e o modo amplo provisório permanece preservado. Não foi criada uma migration substituta, não foi inventado nome ou assinatura de RPC e não foi colocado um flag apenas no frontend como se fosse uma barreira de segurança.

## Gate local criado

Foi criado `client/src/lib/governanceEnforcement.ts` com uma função de avaliação de prontidão. Ela é um **release gate documental/testável**, não uma autorização e não deve ser usada para proteger páginas, RPCs, tabelas ou Storage.

O gate só retorna `pronto-para-aprovacao` quando todas as evidências estão presentes:

- contratos server-side confirmados;
- catálogo de tarefas persistido;
- vínculos de tarefas nas atribuições persistidos;
- acesso efetivo calculado com tarefas;
- DML direto revogado onde necessário;
- usuários anônimos negados;
- testes negativos das RPCs aprovados;
- aprovação explícita para ativação.

Na ausência de qualquer item, o resultado é `amplo-provisorio` com os bloqueios enumerados.

## Testes

`client/src/lib/governanceEnforcement.test.ts` cobre tanto a retenção do modo amplo quando os contratos estão ausentes quanto a elegibilidade somente quando todos os gates são satisfeitos.

## O que ainda precisa ser localizado antes da ativação real

A implementação server-side da Fase 6 exige localizar a fonte real do Supabase e confirmar, com testes diretos, o catálogo de tarefas, os grants módulo–tarefa, a resolução de lotação e hierarquia, o cálculo de `list_effective_access`, a revogação/invalidação transacional de tarefas órfãs, a proteção contra DML direto, as policies, os grants, Storage, jobs, atalhos e auditoria.

Também são obrigatórios testes negativos com usuário autenticado sem tarefa, usuário anônimo, tarefa inativa, módulo ausente, vínculo expirado, unidade inválida, acesso cruzado indevido e chamadas diretas às RPCs. Sem esses contratos e evidências, ativar enforcement poderia bloquear usuários válidos ou criar uma falsa sensação de segurança.

## Segurança e operações não realizadas

Nenhuma migration remota foi aplicada. Não houve alteração remota de RLS, policies, grants ou feature flag. Não houve commit, push ou publicação. Usuários autenticados continuam no modo amplo provisório e usuários anônimos continuam sujeitos às proteções existentes.

## Validação esperada desta entrega

A validação deve incluir `pnpm check`, testes unitários, build estático e `git diff --check`. A ativação real ficará pendente de autorização específica após a confirmação da fonte backend e da matriz final de permissões.
