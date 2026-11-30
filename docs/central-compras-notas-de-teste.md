# MatrixIA — Central de compras: notas para teste

Este registro acompanha a Central operacional e o fluxo transacional de solicitações e aprovações publicado para homologação.

## O que mudou nesta etapa

O rascunho e seus itens agora são gravados em uma única chamada `compras_criar_pedido_rascunho_com_itens`; uma falha na validação dos itens desfaz também o cabeçalho. Salvar um rascunho não cria reserva.

A RPC `compras_aprovar_pedido` revalida acesso, ação granular, estado, saldo disponível e concorrência; cria ou atualiza uma reserva ativa por item e registra o evento. A aprovação não insere consumo nem reduz o saldo de `itens_ata`. Devolução, reprovação e cancelamento liberam reservas ativas. Ajustes de itens durante a análise não criam reserva fora da RPC de aprovação.

O encerramento exige agora entrega integral, consumo conciliado por item, ausência de pendência bloqueante e nenhuma reserva ativa. A nova RPC de conciliação registra consumo com `pedido_id`, `item_pedido_id`, `entrega_id` e `entrega_item_id`; consumos legados continuam sem backfill. A tela de pedidos oferece a conciliação após o recebimento e a operação permanece autoritativa no Supabase.

## Cautelas de homologação

Use apenas pedidos novos, identificáveis e acordados como teste. A aprovação cria uma reserva oficial no ambiente; não execute a ação em pedido real. Nenhuma aprovação, entrega ou consumo foi executada durante a implementação desta etapa.

Os pedidos de homologação existentes foram deixados intactos. No momento da inspeção, o pedido 29 estava `ENVIADO_PARA_ANALISE`, o pedido 30 estava `APROVADO`, e não havia linhas em `pedidos_reservas`. O pedido 30 pode refletir a regra anterior, que consumia saldo na aprovação; não o reaprovar nem reprocessar seu recebimento sem reconciliação específica.

O diretório local de migrations não contém a migration canônica já registrada no histórico remoto e também está incompleto em relação a migrations remotas anteriores de compras/RBAC. A migration desta etapa é forward-only e aditiva; não faz backfill nem altera registros existentes. Essa divergência histórica permanece aberta e deve ser reconciliada separadamente antes de usar o clone como baseline de criação de um projeto novo.

## Roteiro de teste

1. Criar um pedido novo de teste pela Central e confirmar que cabeçalho e itens surgem juntos, em `RASCUNHO`, sem reserva.
2. Enviar o pedido para aprovação e confirmar o estado `ENVIADO_PARA_ANALISE` e os eventos da trilha.
3. Aprovar somente o pedido de teste autorizado; confirmar estado `APROVADO`, reserva ativa por item e evento `SALDO_RESERVADO`. O saldo de quantidade/valor da ata e a tabela `consumos` devem permanecer sem baixa causada pela aprovação.
4. Exercitar rejeição/devolução/cancelamento apenas no registro de teste e confirmar a liberação da reserva nos casos permitidos.
5. Registrar entrega integral e confirmar o estado `RECEBIDO`; conciliar o consumo por item e verificar que a reserva passa a `CONSUMIDA` e que surge o evento `CONSUMO_CONCILIADO` com referências de pedido/entrega.
6. Tentar encerrar antes da conciliação e confirmar a recusa; depois conciliar todos os itens e confirmar `ENCERRADO`. Manter uma pendência bloqueante aberta deve continuar impedindo o encerramento.

## Evidência esperada para revisão pelo banco

Para o pedido de teste, consultar `pedidos.estado_fluxo`, `itens_pedido`, `pedidos_reservas` (incluindo `status`, `quantidade` e item correspondente), `itens_ata.saldo_quantidade/saldo_valor`, `consumos` e `pedidos_eventos`. Comparar o saldo antes/depois da aprovação; a diferença esperada é zero. Não use o pedido 29 ou 30 para repetir esse roteiro sem autorização da equipe.

## Relatórios e permissões das RPCs (29/11/2026)
Implementado: as RPCs `compras_relatorios_catalogo`, `compras_alternar_relatorio_favorito` e `compras_relatorio`; a tela de Relatórios com índice, favoritos por usuário, filtros (período, ata, órgão), resumo, bloco "Como este relatório é calculado", aviso de truncamento e exportação CSV/PDF. O EXECUTE das funções de compras foi revogado de `anon`.
Validado: testes SQL transacionais com rollback, personificando o administrador. Os 13 relatórios executam; EXECUCAO fecha com a soma da view canônica (R$ 26.491.514,18); favoritos ligam e desligam; id inválido, período invertido e ata inexistente dão `22023` e `P0002`; usuário sem vínculo e `anon` dão `42501`; `p_limite=1` marca `truncado`. APROVACOES, HISTORICO e AUDITORIA foram testados com dados temporários, desfeitos por rollback. No front-end passaram `pnpm check`, `pnpm test` (36 testes) e `pnpm build:static`.
Pendente: homologação autenticada no navegador, com o seu usuário, passando por cada relatório e conferindo os PDFs e CSVs gerados. Os relatórios de recebimentos e pendências estão cobertos só em parte por DIVERGENCIAS.
Achado de dados: 516 dos 928 itens têm saldo armazenado diferente do saldo derivado (`reconciliacao_status` = PENDENTE_VALIDACAO). O saldo importado já considera consumo anterior ao sistema, que o saldo derivado não conhece. Os relatórios mostram as duas colunas e a divergência. O sistema não corrige isso sozinho; a correção passa por `gestao_atas_ajustar_saldo`, com justificativa.
Fora do escopo desta etapa, mas apontado pelo advisor de segurança: funções SECURITY DEFINER de outros módulos (bib_*, census_*, fleet_*, inteligencia_*, saude_*, pessoas_fundir, municipal_governance_save_module) ainda executáveis por `anon`; 14 tabelas com RLS ativo e sem policy; 3 views SECURITY DEFINER; 4 funções com `search_path` mutável.

## Item 13 — ACL da staging de importação (29/11/2026)

Achado: embora as policies RLS da tabela `compras_atas_importacoes` fossem destinadas a `authenticated`, o catálogo ainda concedia a `anon` e `authenticated` privilégios diretos amplos, inclusive `TRUNCATE`; para `authenticated`, a policy `FOR ALL` permitia escrita fora dos guards transacionais das RPCs.

Aplicada `20261129231903_compras_item13_importacoes_acl.sql`: revogados os privilégios de `anon`; para `authenticated`, mantido apenas `SELECT` com a policy municipal `compras_atas_importacoes_read`; removida a policy de escrita direta. As RPCs SECURITY DEFINER de criação, revisão, análise e publicação continuam executáveis por `authenticated` e não por `anon`. A migration inclui verificações de regressão dos privilégios/policy/grants. Nenhuma linha foi criada ou alterada.

Validado no catálogo remoto após a migration: `anon` sem SELECT/DML/TRUNCATE; `authenticated` apenas com SELECT; `service_role` preservado; policy efetiva somente para SELECT em `authenticated` e município; quatro RPCs permanecem disponíveis a `authenticated`, vedadas a `anon`. Ainda falta teste autenticado ponta a ponta e matriz de municípios/papéis; a verificação SQL de grants não substitui essa homologação.

## Próximo incremento

Produzir snapshot de execução consistente e reconciliar a árvore de migrations remotas com a fonte versionada.


## Item 2 — auditoria da staging e idempotência (30/11/2026)

Implementada em `supabase/migrations/20261130093116_compras_item2_auditoria_idempotencia.sql` e aplicada ao projeto de testes, com registro remoto `20261130093116 / compras_item2_auditoria_idempotencia`. A política da staging é: INSERT/DELETE e mudanças reais de conteúdo ou relacionamento entram na trilha canônica; mudança apenas de `status` permanece em `atas_historico`; quando conteúdo e status mudam juntos, o histórico legado não repete o evento canônico.

As seis mutações previstas (criar/revisar/publicar importação, receber entrega, conciliar consumo e encerrar pedido) agora expõem wrappers idempotentes. A chave UUID é escopada por município/usuário/operação, guarda hash do payload e resultado na mesma transação, devolve o resultado em retry idêntico e recusa payload divergente com a mesma chave. O cliente mantém uma chave por payload durante a sessão e tenta no máximo uma vez novamente, somente para status 0/5xx ou falha de transporte reconhecida; erros de validação/programação não são repetidos automaticamente.

A inspeção somente de catálogo confirmou os dois triggers canônicos da staging ativos; wrappers `SECURITY DEFINER` com `EXECUTE` para `authenticated` e sem `EXECUTE` para `anon`; RPCs-base revogadas de `authenticated`/`anon`; ledger privado com RLS ativo, nenhuma policy e nenhum privilégio direto para `authenticated`/`anon`. Os seis contratos-base remotos (argumentos e retornos) foram conferidos antes da aplicação. Nenhuma RPC operacional foi chamada e nenhum registro de compras foi criado ou alterado.

Validação local após os ajustes: `pnpm check`, `pnpm test` (40 testes), `pnpm build:static` e `git diff --check` passaram. O build mantém o aviso existente de chunk acima de 500 kB. Homologação com contas, chamadas concorrentes, timeout pós-commit e verificação funcional de auditoria permanecem pendentes para a rodada final. Sem commit, push ou publicação nesta etapa.
