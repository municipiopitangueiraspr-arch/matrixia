# Fase 1 — Fundação de linguagem e dados derivados

**Ambiente:** repositório de teste `/tmp/matrixia_repo`
**Branch:** `main`
**Data:** 02/12/2026

## Objetivo

Criar a base reutilizável para as próximas mudanças da Governança, sem redesenhar ainda o Resumo, reorganizar as abas ou alterar RPCs, RLS e contratos de backend.

## Entregas

### 1. Linguagem centralizada

Arquivo: `client/src/lib/governanceLabels.ts`

Foi criado um catálogo de linguagem amigável para:

- permissão de trabalho;
- acesso efetivo;
- todas as unidades;
- perfil antigo;
- período de validade;
- necessidade de correção;
- acesso protegido;
- status de atribuição;
- tipos de escopo;
- explicações de problemas de integridade.

O componente real já utiliza os rótulos centralizados de escopo e os tons centralizados de status, sem mudar o contrato enviado ao backend.

### 2. Dados derivados

Arquivo: `client/src/lib/governanceDerived.ts`

Foram criadas funções puras para:

- verificar atribuições que vencem dentro de uma janela configurável;
- calcular indicadores derivados do Resumo;
- contar usuários ativos sem acesso efetivo;
- contar atribuições sem módulos;
- contar atribuições inválidas;
- contar alertas de validade;
- comparar snapshots de atribuições antes/depois.

A comparação cobre:

- papel;
- unidade;
- módulos;
- estado ativo/inativo;
- validade;
- escopo.

As funções aceitam uma data de referência para que os testes não dependam do relógio do ambiente.

### 3. Contratos de filtros

Arquivo: `client/src/lib/governanceFilters.ts`

Foram definidos tipos e valores iniciais para:

- filtros da Auditoria;
- tipos de evento;
- pessoa responsável;
- pessoa afetada;
- módulo;
- unidade;
- período;
- filtros da revisão de acessos;
- situação de validade;
- janela de vencimento.

Esses contratos ainda não foram conectados à tela. A conexão ficará para a implementação da navegação e da Auditoria nas fases seguintes.

### 4. Primitivas visuais

Arquivo: `client/src/components/governance/GovernancePrimitives.tsx`

Foram criados:

- `GovernanceStatusBadge`;
- `GovernanceHelp`;
- `GovernanceImpactSummary`.

Também foram adicionados estilos acessíveis para:

- tooltip de ajuda com teclado e mouse;
- resumo de impacto em estado normal;
- resumo de impacto em estado de alerta.

Os estilos reaproveitam a identidade visual atual e os tokens existentes de `governance-pill` e `governance-impact-note`.

## Testes adicionados

- `client/src/lib/governanceLabels.test.ts` — 4 testes;
- `client/src/lib/governanceDerived.test.ts` — 4 testes.

Somados aos testes da Fase 0, os novos testes cobrem linguagem, status visual, explicação de problemas, métricas de risco, vencimentos e comparação antes/depois.

## Validações executadas

### Testes direcionados

```bash
pnpm vitest run client/src/lib/governanceAccess.test.ts client/src/lib/governanceLabels.test.ts client/src/lib/governanceDerived.test.ts client/src/lib/libraryGovernanceView.test.ts
```

Resultado: **4 arquivos, 20 testes aprovados**.

### Suíte completa

```bash
pnpm test
```

Resultado: **15 arquivos, 90 testes aprovados**.

O teste de plataforma continua exibindo o aviso já existente sobre `MANUS_OAUTH_API_URL`, mas passa normalmente.

### TypeScript

```bash
pnpm check
```

Resultado: **aprovado**.

### Build

```bash
pnpm build:static
```

Resultado: **aprovado**.

O Vite emite apenas o aviso conhecido de chunk maior que 500 kB.

## Limites deliberados desta fase

Ainda não foram implementados:

- novos cartões no Resumo;
- substituição do cartão “Eventos carregados”;
- navegação agrupada;
- preview do cadastro de atribuição;
- diálogo de confirmação de alto impacto;
- filtros visuais da Auditoria;
- tela de acessos próximos do vencimento;
- comparação visual antes/depois.

Essas mudanças utilizarão a fundação criada aqui e devem ser implementadas nas fases seguintes, preferencialmente começando pelo Resumo.

## Critério de conclusão

A Fase 1 está concluída porque a aplicação possui uma camada única e testada para linguagem, indicadores, comparação de atribuições, filtros e primitivas visuais, sem alteração de segurança ou de comportamento transacional do backend.
