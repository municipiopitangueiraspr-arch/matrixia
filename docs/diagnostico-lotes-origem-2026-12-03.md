# Diagnóstico de origem e vínculo dos dados de Lotes

**Data da consulta:** 03/12/2026. **Projeto Supabase ativo:** `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`). Este registro não contém nomes, endereços nem texto literal extraído do DXF.

## Versão publicada consultada

A versão atual é `Pitangueiras_2026_DXF (1).dxf`, importação `1f938703-6c46-4a77-b958-a3a9e1a3e6df`, `PUBLISHED` e `is_current=true`. O banco informa 12.931 feições totais, 1.567 geometrias válidas e 11.364 feições problemáticas/ignoradas no resumo da importação. As 1.567 geometrias publicadas têm polígono válido.

## Campos cadastrais e conteúdo DXF preservado

Na tabela `census_map_lots` da versão atual havia 1.567 registros; a cobertura consultada foi:

| Campo persistido na geometria publicada | Registros preenchidos |
|---|---:|
| `label` | 0 / 1.567 |
| `cadastral_label` | 0 / 1.567 |
| `street_name` | 0 / 1.567 |
| `block_reference` | 0 / 1.567 |
| `neighborhood_name` | 324 / 1.567 |
| Geometria poligonal | 1.567 / 1.567 |

As entidades brutas continuam preservadas em `census_map_dxf_entities`. A versão contém 55 entidades `MTEXT` em `Sistema_Viario`, 57 `MTEXT` em `Quadras_Point` e 2.726 `MTEXT` em `Edificacoes`; a camada `Lotes_Urbanos` tem 1.567 `HATCH` e 1.567 `LWPOLYLINE`, sem `MTEXT`. Portanto, rótulos cadastrais não estão presentes como texto nessa camada de lotes, mas a existência de textos viários/de quadra em outras camadas impede concluir que todo “Não identificado” seja ausência total de texto na origem.

A distância entre os centroides médios dos polígonos e a entidade textual mais próxima foi medida com as coordenadas JSON reais (`{x,y}`): para textos de `Sistema_Viario`, mediana de aproximadamente 62,3 m; para `Quadras_Point`, aproximadamente 49,3 m. Apenas 1 lote ficou a até 10 m de um texto viário e 56 ficaram a até 10 m de um texto de quadra. Essas medidas não provam correspondência semântica; “texto mais próximo” não é base segura para atribuir logradouro, número ou quadra a todos os lotes.

O `raw_metadata` da importação atual não informa `parser`, `preparation_stage` ou `layer_summary`. Assim, o banco não permite confirmar qual versão exata do parser/exportador gravou os campos vazios. Conclusão operacional: o rótulo cadastral está ausente na camada de lotes; textos de outras camadas estão preservados, mas os campos de logradouro e quadra não foram ligados de modo verificável aos 1.567 registros publicados. Esses campos devem ser tratados como **não associados/pendentes de conferência**, sem preenchimento automático por proximidade.

## Vínculo de domicílios

A base consultada tinha 265 domicílios ativos, distribuídos por 259 IDs de geometria em `census_households.lot_id`. Nenhum dos 265 IDs correspondia diretamente à geometria da versão atual publicada. A interface atual faz junção por ID exato; portanto, ela não deve adivinhar vínculos entre as geometrias históricas e a versão atual. A auditoria municipal de apoio orienta criar/atualizar domicílios somente após conferência do lote, endereço e tipo de imóvel, sem criá-los pela importação DXF.

## Segurança e modelagem

A geometria versionada permanece em `census_map_lots`; a view `census_territory_map_lots` seleciona somente os lotes válidos da versão publicada atual. O RPC `census_map_publish_draft` preserva IDs de lotes com correspondência geométrica exata; geometrias novas/alteradas podem ter novos IDs. A policy de escrita direta em `census_map_lots` permite gestão apenas ao administrador. Por isso, a nova gestão cadastral deve ter identidade persistente própria, ligar-se opcionalmente a um ID de geometria publicado, e usar RPC autorizada/auditada sem alterar a origem DXF.

A classificação de uso definida na migração é **catálogo operacional interno** com as opções listadas no documento de apoio e “Prédio público” (pedido explícito do usuário). Não é um código ou layout oficial de exportação. `census_households.property_type` e `occupancy_status` permanecem no domínio do domicílio e não são substituídos pela classificação do lote.

## Fontes consultadas

- Banco Supabase, projeto `qgkjnzcqjhhqdgxmvtew`, consultas read-only executadas em 03/12/2026 às 10:09–10:24 (horário local da sessão). As consultas usaram agregações e contagens; nenhum texto DXF ou dado pessoal foi coletado para este relatório.
- `docs/auditoria-compatibilidade-esus-aps.md`, itens “O que já existe no banco”, “Decisão técnica para a importação DXF” e “Situação e condições de moradia”. O documento explicita que os atributos DXF são sujeitos a conferência e que domicílios não devem ser criados pela importação.
- `client/src/components/mapLogic.ts`, `parseDxfLotBoundaries`: a versão local tenta associar textos das camadas de vias e pontos de quadra pelo vizinho mais próximo, sem limiar de distância, o que não é seguro como classificação cadastral automática.


## Complemento da revisão remota de segurança

Em 03/12/2026, uma segunda inspeção somente-leitura confirmou que os objetos `municipal_lot_types`, `municipal_lots` e `municipal_lot_history` ainda não existiam e que a migration de lotes não aparecia entre as migrations aplicadas. Nenhum DDL foi executado nesta inspeção.

`census_households` concede `SELECT`, `INSERT` e `UPDATE` ao papel autenticado, com policies de leitura/alteração por domicílio e lote (`census_households_select_assigned`, `census_households_update_assigned` e `census_households_insert_assigned`). Por isso, a RPC cadastral não atualiza essas linhas nem infere `municipal_lot_id` a partir de `lot_id`; a alteração da coluna nova exige associação explícita e permissão de gestão. A geometria em `census_map_lots` também concede DML ao papel autenticado, mas as policies de gravação são restritas a administradores. O novo cadastro mantém DML autenticado revogado e usa RPC autorizada.

A RPC de publicação existente, `census_map_publish_draft`, trava a versão publicada corrente com `FOR UPDATE` antes de arquivar/promover versões. A validação de uma nova associação cadastral usa bloqueio compatível `FOR SHARE` na geometria e na importação corrente. Se uma nova publicação gerar um ID diferente para aquela geometria, o cadastro municipal não é reescrito automaticamente: o vínculo histórico é mantido como fora da versão atual, apresentado para conferência e somente pode ser substituído por ação explícita, desde que não existam domicílios municipais vinculados que exijam um fluxo próprio.

A inspeção confirmou os helpers `app_private.current_user_is_admin`, `municipal_user_has_module('census')`, `municipal_user_has_role(...)` e a RPC `census_map_publish_draft`. A gestão do cadastro permanece condicionada à autorização municipal de gestão do módulo; permissões e linhas históricas de domicílios não são reconciliadas por esta entrega.

### Confirmação da identidade geométrica e da publicação

A definição remota de `census_territory_map_lots` confirmou que a view seleciona diretamente `lot.id` de `census_map_lots` e filtra geometrias válidas na importação corrente/publicada com divisão salva. Assim, o identificador que a UI escolhe para uma associação é o mesmo UUID da geometria referenciada pela FK proposta em `municipal_lots.map_lot_id`; a amostra read-only também encontrou IDs válidos da importação corrente na tabela-base. As views aplicam helpers de acesso do usuário, portanto uma consulta SQL sem contexto JWT pode retornar vazio; isso não foi interpretado como ausência de publicação.

A definição de `census_map_publish_draft` confirmou `FOR UPDATE` no rascunho e na importação corrente. Na publicação, geometria correspondida transfere a importação mantendo o ID do lote corrente; o ID do lote rascunho correspondente é removido. Geometrias novas publicadas usam os IDs do rascunho. O RPC do cadastro trava com `FOR SHARE` o lote e a importação corrente enquanto valida uma associação; a FK `ON DELETE RESTRICT` protege identidades já vinculadas e não demanda reconciliação automática.

O projeto municipal está ativo, e a lista remota de migrations continua sem a migration municipal de lotes. A inspeção de colunas confirmou os campos referenciados pelo helper de leitura (`municipal_user_assignments`, `municipal_roles`, `municipal_org_units` e `usuarios`).

O catálogo municipal contém `UNIT_MANAGER` ativo e `SYSTEM_ADMIN` inativo. A proposta inicial considerava esses papéis para escrita, mas foram excluídos da gestão global após revisão: a evidência disponível autoriza leitura deles no Censo, não gestão municipal do cadastro transversal. Nenhuma atribuição individual de usuário foi consultada nem alterada.

As policies remotas de `census_map_lots` confirmam leitura para administrador legado ou usuários com módulo Censo e papéis `SYSTEM_ADMIN`, `EXECUTIVE_VIEW` ou `UNIT_MANAGER`, enquanto DML direto continua reservado a `app_private.current_user_is_admin()`. Em `census_households`, a gravação autenticada exige acesso ao lote/domicílio; o novo fluxo não deve contornar essas regras nem tornar gestor de cadastro de lote um gestor de domicílios por implicação.

O helper `municipal_governance_is_admin()` identifica explicitamente `GOVERNANCE_ADMIN` como administrador municipal ativo. A migration final o usa tanto no helper de leitura quanto no de gestão, junto ao administrador legado, evitando que um administrador municipal autorizado consiga gravar mas falhe na leitura RLS. O catálogo confirmou `GOVERNANCE_ADMIN` ativo, `UNIT_MANAGER` ativo e `SYSTEM_ADMIN` inativo.

Consulta SQL read-only posterior confirmou a definição de `app_private.current_user_is_admin()`: ela exige registro correspondente em `public.usuarios` com `uuid = auth.uid()`, `ativo = true` e `perfil = 'ADMIN'`. Assim, não há ramo direto de gestão pelo papel `UNIT_MANAGER`; o fallback preservado é o perfil legado de administrador municipal. Nenhum usuário/atribuição individual foi consultado.

Uma revisão independente inicial bloqueou a aplicação por corrida entre checagem de domicílios e troca do `map_lot_id`; o trigger passou a usar `FOR SHARE` na linha do cadastro mestre, concorrente ao `FOR UPDATE` da RPC. A revisão seguinte confirmou que esse lock serializa as operações. Nenhum DDL foi aplicado durante a correção.

Na revisão independente inicial de interface, foram apontados o foco inicial/retorno do modal e o requisito de zoom sob o cursor também na aba principal `Mapa`. As implementações iniciais foram ampliadas após a segunda revisão e aguardam novo parecer independente.

Na segunda revisão independente da migration, o `FOR SHARE` foi aprovado; os caminhos de escrita para `UNIT_MANAGER`/`SYSTEM_ADMIN` foram removidos por não existir autorização explícita para gestão municipal global, e `municipal_governance_is_admin()` foi acrescentado à leitura RLS. O parecer foi **APPROVE**, com ressalva de privacidade: qualquer atribuição municipal ativa pode ler a linha cadastral inteira, incluindo logradouro, número, rótulo cadastral e UUIDs `created_by`/`updated_by`. Isso atende à intenção de compartilhamento transversal em uma instância municipal, mas deve ser entendido como exposição desses campos a todo usuário autenticado com atribuição ativa. Essa leitura não concede SELECT de domicílios/cidadãos e não altera suas policies. Escrita autenticada fica restrita ao administrador legado e ao `GOVERNANCE_ADMIN`, via RPC auditada; DML direto continua revogado. O trigger valida vínculos explícitos de domicílios, mas não adiciona histórico próprio das alterações de `census_households.municipal_lot_id`.

A terceira revisão independente confirmou o portal modal e o inert global, retorno de foco, rolagem da legenda, touch, pan por teclado, âncora/clamp do zoom e direções dos botões. Encontrou um último caso P2: sair da aba `Mapa` durante captura de ponteiro podia desmontar o viewport antes de limpar `mapDragging`/`mapMovedRef`. O módulo agora limpa ambas as flags ao sair da aba; teste de regressão reproduz troca durante arrasto touch e verifica que a seleção funciona ao voltar. Os 40 testes DOM direcionados e `pnpm check` passaram; os checks completos e uma revisão final independente da UI ainda estão em andamento. Nenhum DDL, commit ou publicação foi feito.
