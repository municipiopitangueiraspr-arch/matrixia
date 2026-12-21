

## Registro de implementação — Lacuna 1: histórico e ocorrências paginados no servidor

**Data do registro:** 20/12/2026
**Status:** implementada, aplicada no Supabase e validada localmente.

A primeira lacuna foi resolvida. Histórico de recebimentos e pendências abertas deixaram de ser derivados do snapshot amplo em `ReceivingBackofficePage` e passaram a consultar a RPC `compras_recebimento_retaguarda_pagina`, com paginação server-side, busca por pedido/fornecedor/local, filtro de período e filtro operacional. A consulta de histórico retorna pedido, fornecedor, local, item, data, quantidade física, quantidade equivalente, tipo e observações. A consulta de ocorrências retorna somente pendências abertas, com severidade, bloqueio, descrição e contexto do pedido.

A resolução continua exclusivamente pela RPC existente `compras_resolver_ocorrencia`; após resolver, a página server-side é recarregada. Nenhum insert/update direto foi adicionado ao navegador. A fila de conferências permanece baseada na fila operacional atual, conforme o escopo desta lacuna.

### Arquivos envolvidos

- `supabase/migrations/20261221000001_compras_recebimento_retaguarda_paginada.sql` — RPC paginada, escopo municipal, `SECURITY DEFINER`, comentário e grants/revokes;
- `client/src/lib/procurementScale.ts` — tipos `ReceivingHistoryRow`/`ReceivingOccurrenceRow` e loader normalizado;
- `client/src/components/procurement/receiving/ReceivingBackofficePage.tsx` — estados de carregamento/erro/vazio, filtros, paginação e resolução pela RPC;
- `docs/plano-implementacao-recebimento-almoxarifado.md` — este registro.

### Critérios atendidos

- [x] Histórico consultado por RPC paginada server-side.
- [x] Ocorrências abertas consultadas por RPC paginada server-side.
- [x] Busca cobre número do pedido, fornecedor e local.
- [x] Histórico filtra `data_entrega`; ocorrências filtram `created_at`.
- [x] A tela possui estados de carregamento, erro e vazio.
- [x] A tela possui paginação anterior/próxima e total server-side.
- [x] Escopo municipal e grants autenticados foram preservados.
- [x] Resolução continua protegida pela RPC autorizada existente.

### Validação executada

- `pnpm check` — aprovado;
- `pnpm vitest run client/src/components/procurement/receiving --passWithNoTests` — **10 testes aprovados em 3 arquivos**;
- `pnpm build:static` — aprovado, com os avisos conhecidos de bundle grande e imports do jsPDF;
- `git diff --check` — aprovado;
- migration aplicada no projeto Supabase `qgkjnzcqjhhqdgxmvtew` como `compras_recebimento_retaguarda_paginada`.

### Limitação conhecida

`ReceivingAlmoxarifadoModule` ainda carrega o snapshot geral para a Mesa de Trabalho, consultas de pedidos e apoio da fila operacional. A lacuna desta etapa — histórico e ocorrências da retaguarda — não depende mais desse snapshot para sua listagem principal. Uma redução adicional do snapshot pode ser tratada posteriormente sem alterar o contrato da RPC criada.
