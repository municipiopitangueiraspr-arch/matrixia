# Fase 0 — Governança MatrixIA

**Ambiente:** repositório de teste `/tmp/matrixia_repo`
**Branch:** `main`
**Data:** 02/12/2026

## Resultado executivo

A Fase 0 foi concluída para o código disponível neste ambiente:

- o branch iniciou sem alterações pendentes;
- as regras de status, vigência e efetividade foram extraídas para um módulo puro e passaram a ser usadas pelo componente real;
- foram adicionados testes determinísticos para as regras de acesso;
- a suíte completa passou;
- o type-check passou;
- o build estático passou;
- não foram encontradas alterações não relacionadas ao escopo.

Foi identificada uma lacuna de rastreabilidade: as RPCs institucionais de Governança são chamadas pelo front-end, mas as migrações completas que definem essas RPCs e suas tabelas-base não estão presentes neste clone. O único SQL institucional de Governança versionado aqui é o pacote de Informativos.

## Inventário das chamadas de Governança no front-end

O componente `client/src/components/GovernanceModule.tsx` chama as seguintes operações:

### Leitura de contexto e dados

- `municipal_governance_get_my_context`
- `municipal_governance_list_users_v2`
- `municipal_governance_list_org_units`
- `municipal_governance_list_roles`
- `municipal_governance_list_pending_invite_requests`
- `municipal_governance_list_audit`
- `municipal_governance_list_assignment_scopes`
- `municipal_governance_list_effective_access`
- `municipal_governance_list_internal_notices`
- consulta direta de `municipal_modules`, limitada a 200 registros e ordenada por `sort_order`.

### Escrita e alteração

- `municipal_governance_set_user_active`
- `municipal_governance_review_invite_request`
- Edge Function `invite-municipal-user`
- `municipal_governance_validate_assignment`
- `municipal_governance_save_assignment`
- `municipal_governance_delete_assignment`
- `municipal_governance_save_module`
- `municipal_governance_save_assignment_scope`
- `municipal_governance_delete_assignment_scope`
- `municipal_governance_save_org_unit`
- `municipal_governance_save_internal_notice`

## Migrações encontradas

O arquivo `sql/20261127_informativos_institucionais.sql` foi lido integralmente. Ele define:

- tabela `public.municipal_internal_notices`;
- vigência de informativos por `valid_from` e `valid_until`;
- RLS da tabela;
- bucket e políticas de Storage;
- `municipal_governance_list_internal_notices`;
- `municipal_governance_list_active_internal_notices`;
- `municipal_governance_save_internal_notice`;
- auditoria das alterações de informativos em `municipal_access_audit`;
- revogação de execução pública e concessão apenas para `authenticated`.

Também existem dois ajustes SQL relacionados aos Informativos:

- `sql/20261127_informativos_institucionais_image_validation_fix.sql`;
- `sql/20261127_informativos_institucionais_security_hardening.sql`.

As demais migrações versionadas encontradas tratam principalmente de Biblioteca, Saúde e Compras. Não há, neste clone, uma migração nomeada ou contendo as definições completas das RPCs centrais de usuários, unidades, papéis, atribuições, escopos, acessos efetivos e convites.

## Alterações realizadas

### Novo módulo de regras

Arquivo: `client/src/lib/governanceAccess.ts`

Foram centralizadas as seguintes regras puras:

- `isAssignmentWithinValidity`: atribuição ativa, com início já alcançado e fim ainda não ultrapassado;
- `isEffectiveAssignment`: ausência de problemas de integridade;
- `getAssignmentStatus`: classificação em `Vigente`, `Programada`, `Expirada`, `Inativa` ou `Inconsistente`;
- `daysUntilAssignmentExpiry`: cálculo determinístico de dias até o vencimento.

As funções aceitam uma data de referência opcional para evitar testes dependentes do relógio do ambiente.

### Testes

Arquivo: `client/src/lib/governanceAccess.test.ts`

Foram cobertos:

- vigência no dia inicial e no dia final;
- início futuro;
- fim anterior ao dia de referência;
- atribuição inativa;
- ausência de data final;
- inconsistência de papel ou estrutura;
- efetividade apenas quando não há problemas.

### Integração com o componente real

Arquivo: `client/src/components/GovernanceModule.tsx`

O cálculo real de `assignmentViews` agora usa:

- `isEffectiveAssignment(issues)`;
- `getAssignmentStatus(assignment, issues)`.

Não foram alteradas RPCs, tabelas, payloads, permissões, RLS ou regras de backend.

## Validações executadas

### Testes direcionados

Comando:

```bash
pnpm vitest run client/src/lib/governanceAccess.test.ts client/src/lib/libraryGovernanceView.test.ts
```

Resultado: **2 arquivos, 12 testes aprovados**.

### Suíte completa

Comando:

```bash
pnpm test
```

Resultado: **13 arquivos, 82 testes aprovados**.

Os logs de `server/platform.test.ts` mostram apenas o aviso já existente de que `MANUS_OAUTH_API_URL` não está configurada no ambiente de teste. O teste passou.

### TypeScript

Comando:

```bash
pnpm check
```

Resultado: **aprovado**.

### Build estático

Comando:

```bash
pnpm build:static
```

Resultado: **aprovado**.

O Vite emitiu somente o aviso já conhecido de chunk acima de 500 kB; não houve falha de build.

### Integridade do diff

Comandos:

```bash
git diff --check
git status --short --branch
```

Resultado no encerramento:

```text
## main...origin/main
 M client/src/components/GovernanceModule.tsx
?? client/src/lib/governanceAccess.test.ts
?? client/src/lib/governanceAccess.ts
?? docs/governanca-fase-0.md
```

Os quatro arquivos modificados ou adicionados pertencem diretamente à Fase 0. A instalação local de dependências não alterou o `package.json` nem o lockfile.

## Pendência recomendada antes da Fase 1

Para permitir auditoria completa e futuras alterações seguras, o próximo passo técnico deve ser obter ou versionar, em arquivo SQL/migração separado, as definições reais de:

- tabelas de usuários municipais, papéis, unidades, atribuições, escopos, módulos e auditoria;
- função `municipal_governance_is_admin`;
- RPCs de leitura e escrita listadas neste documento;
- políticas RLS e grants correspondentes;
- contratos de retorno usados pelo `GovernanceModule`.

Essa pendência não bloqueia os testes front-end criados nesta Fase 0, mas impede afirmar que o repositório contém a fonte completa da autorização institucional. A agente responsável pela Fase 1 não deve criar uma migração substituta sem primeiro localizar a fonte Supabase usada pelo ambiente de teste.
