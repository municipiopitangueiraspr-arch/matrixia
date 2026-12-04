# Território — Fase 6: segurança, migrations e limpeza controlada

**Estado:** implementação local preparada; auditoria Supabase somente leitura concluída. Nenhuma migration foi aplicada ao projeto remoto e nenhuma publicação foi feita.

## Decisões de escopo

A Fase 6 não autoriza apagar dados operacionais, migrar ownership setorial ou executar DDL manual. A inspeção confirmou que as tabelas de mapa, cadastro municipal, domicílios e Saúde/ACS têm FKs, views, RPCs e consumidores. Portanto, a limpeza profunda desta fase é conservadora: retirar privilégios desnecessários da superfície de gravação, registrar a evidência e manter as estruturas cuja remoção quebraria contratos.

| Objeto/fluxo | Decisão nesta fase | Justificativa observada |
|---|---|---|
| `census_map_imports`, `census_map_lots`, `census_map_dxf_entities`, `census_map_lot_snapshots`, `census_map_zones` | Manter | Tabelas base do fluxo versionado; entidades/lotes/importações têm consumidores ativos, e lotes recebem FKs de `municipal_lots`, domicílios e rotinas setoriais. Snapshots são gravados pela RPC de publicação. |
| `census_territory_map_imports`, `census_territory_map_lots` | Manter como views de leitura | Não são tabelas duplicadas; filtram versões publicadas e são consumidas pelo visualizador/preparador. A view de lotes tem `reloptions` nulo e requer teste autenticado de RLS antes de qualquer troca para `security_invoker`. |
| `municipal_lots`, `municipal_lot_types`, `municipal_lot_history`, `municipal_lot_registry_save` e triggers | Manter | `municipal_lots.id` é identidade estável; histórico/auditoria e `ON DELETE RESTRICT` preservam cadastro e relações. A mudança de proprietário exige migração e consumidores confirmados. |
| `census_households`, `census_families`, `census_citizens`, `census_family_members`, `pessoas`, `pessoa_identificadores`, `census_zones` e rotinas ACS/Saúde | Manter fora do visualizador | São estruturas de domínio setorial, com referências e políticas próprias. O Território atual não as consulta; o teste de isolamento já verifica esse contrato. Não apagar nem enfraquecer o fluxo ACS/Saúde. |
| Revisão de pendências | Não criar tabela/RPC | O estado “Aberta” da Fase 5 é derivado da validação e não precisa sobreviver a sessões; não há justificativa para persistir revisão agora. |
| Bucket `census-maps` | Manter | Privado e já protegido por policy administrativa. Não foram definidos limites MIME/tamanho/retenção, portanto nenhum valor presumido foi aplicado. |

## Achado e hardening proposto

A ACL direta em PostgreSQL 17 identificou que `anon` e `authenticated` tinham `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, `TRIGGER` e `MAINTAIN` sobre `public.census_map_dxf_entities`. Também existem grants diretas para `service_role` e `postgres`; a migration não as altera, e não havia grant direta a `PUBLIC` no ACL consultado. RLS e policies de linha não controlam `TRUNCATE` nem `MAINTAIN`. As policies atuais se aplicam a `authenticated`: leitura é condicionada à policy de acesso e escrita exige `app_private.current_user_is_admin()`.

O cliente atual lê e insere entidades em lotes durante a criação de um rascunho; não atualiza nem apaga entidades já gravadas. A RPC `census_map_publish_draft(uuid)` tem `SECURITY DEFINER`, `search_path` fixo, exige `auth.uid()` e `app_private.current_user_is_admin()`, faz locking/validação e mantém o fluxo transacional de publicação. A migration local `20261204110400_territory_dxf_entity_acl_hardening.sql` revoga todos os privilégios de `PUBLIC`, `anon` e `authenticated` sobre a tabela DXF, reabilita RLS idempotentemente e regranta apenas `SELECT`/`INSERT` a `authenticated`. Assim, anon fica sem acesso, e operações de leitura/inserção autenticadas continuam condicionadas às policies RLS. As grants diretas de `service_role` e `postgres` permanecem; a migration não muda a RPC, os dados, FKs, views ou Storage.

A migration valida RLS, as duas policies esperadas e cada privilégio efetivo para `anon`/`authenticated`, incluindo `MAINTAIN`; falha se o schema não corresponder ao contrato observado. Essa checagem intencional evita aplicar a mudança silenciosamente em um ambiente divergente.

**Reversibilidade avaliada:** a migration é idempotente e altera somente ACL/RLS; não reescreve nem exclui dados ou relações. Tecnicamente, as grants anteriores poderiam ser restauradas, mas isso reabriria `TRUNCATE`/`MAINTAIN` para roles expostas; por isso não há rollback automático incluído. Qualquer reversão deve ser deliberada, revisar a ameaça e preservar as grants diretas de `service_role`/`postgres`.

## Testes e validação

- `client/src/components/territorySecurityMigration.test.tsx` testa no Vitest o contrato estático da migration e que ela não contém remoção de tabelas/linhas.
- `supabase/tests/territory_security.test.sql` contém testes pgTAP de privilégios (inclusive `MAINTAIN`), RLS, policies de leitura/gestão e rejeição da RPC de publicação sem identidade autorizada. O teste usa extensão `pgtap` somente durante a transação de teste e termina com `ROLLBACK`.
- O checkout não possui `supabase/config.toml`, o Supabase CLI não está instalado e o catálogo do projeto remoto reporta `pgtap` disponível, mas não instalado. Portanto o teste pgTAP não foi executado localmente nem no banco remoto; a validação executável disponível é o Vitest estático mais os testes gerais da aplicação.
- O SQL da migration foi construído com assertivas internas de schema/privilégios, mas permanece pendente de execução em banco de teste/homologação com a migration versionada.
- Não foi criado backfill, reconciliador, rotina de limpeza de órfãos ou DROP. Os dados observados no Supabase foram classificados em inventário anterior como fixtures sintéticas; ausência de consumidores no checkout local não prova ausência fora do repositório.

## Itens deliberadamente não alterados

1. Não alterei `security_invoker` da view `census_territory_map_lots`: essa mudança pode alterar os resultados conforme permissões das tabelas subjacentes e precisa de teste com sessões autenticadas/roles consumidoras.
2. Não converti a importação DXF sequencial em uma nova RPC: upload Storage + inserts em chunks não formam uma transação única, mas substituir esse fluxo exige desenhar idempotência/retentativa, política de tamanho/encoding e autorização. A RPC de publicação existente foi mantida.
3. Não removi tabelas ou funções legadas, porque as views territoriais e tabelas base têm consumidores/FKs ativos, e os objetos de ACS/Censo continuam sendo domínio setorial.
4. Não apliquei a migration ao Supabase, não fiz DML/DDL remota, commit, push ou publicação no GitHub Pages. O documento de especificação Word não foi alterado.
