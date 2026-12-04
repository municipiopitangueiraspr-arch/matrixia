# Território — Fase 0: baseline e inventário de dependências

**Estado:** inventário concluído em modo somente leitura; documentação local preparada.
**Coleta do banco:** 04/12/2026, aproximadamente 01:15–01:23 UTC (03/12/2026 à noite, horário de Brasília).
**Repositório:** `municipiopitangueiraspr-arch/matrixia`, checkout local `/home/ubuntu/work/matrixia-territorio-integrado-mapa-lotes`.
**Commit-base:** `2f3efb784a0d76abd31b3b95019a2efcd89cffcf` — `feat(territorio): define contrato espacial`.
**Supabase:** projeto `qgkjnzcqjhhqdgxmvtew` (“Inteligência Municipal”), PostgreSQL 17.6.1.063, estado reportado como `ACTIVE_HEALTHY`.

> **Limites cumpridos:** não houve DDL, migration, escrita/remoção de dados, backfill, reconciliação, commit, push ou publicação da Fase 0. Os registros de teste existentes são sintéticos e, conforme orientação do responsável, não representam dados operacionais nem justificam conciliação de legado. Nenhuma alteração foi feita no outro worktree `/home/ubuntu/work/matrixia`.

## 1. Sumário executivo

A Fase 1 foi commitada e enviada para `origin/main` no commit acima; o workflow GitHub Pages `47240863314` terminou com sucesso, conforme o acompanhamento já registrado nesta tarefa. A Fase 0 partiu desse estado publicado, sem alterar o produto: documentou o código, confirmou o schema vivo e registrou o baseline de checks e build.

O fluxo cartográfico persistente tem um conjunto base coerente: `census_map_imports`, `census_map_lots`, `census_map_dxf_entities`, `census_map_lot_snapshots` e `census_map_zones`. As relações `census_territory_map_imports` e `census_territory_map_lots` são **views**, não tabelas duplicadas; ambas projetam dados das tabelas `census_map_*` e aplicam filtros de publicação/acesso. Não devem ser tratadas como tabelas legadas sem antes substituir os consumidores da UI.

Há uma identidade municipal de lote separada da geometria: `municipal_lots.id`. A tabela mantém uma FK `map_lot_id` para `census_map_lots.id`; `census_households` tem tanto o vínculo cartográfico legado `lot_id` como o vínculo opcional a `municipal_lots.id`, `municipal_lot_id`. O primeiro não substitui o segundo como identidade municipal. A RPC de publicação pode preservar o UUID da linha geométrica de lotes pareados ao transferi-la para a importação nova, mas isso é comportamento condicional do merge, não contrato geral de identidade para toda feição ou reimportação.

A responsabilidade futura deve permanecer separada: Território é dono do arquivo de origem, das importações/versões, das geometrias e da inspeção cartográfica; os módulos setoriais são donos de pessoas, domicílios, famílias, visitas, divisões ACS e demais fluxos operacionais. Campos de zona continuam conectando objetos cartográficos ao domínio Saúde/ACS e precisam de migração planejada antes de serem removidos ou movidos.

A inspeção publicada em desktop foi possível em sessão autenticada e viewport CSS 1280 × 1100. A captura registrou o título ainda existente **Território Integrado** e a mensagem **“Nenhum lote publicado no mapa atual”**. Isso é uma observação do estado da tela e do usuário usado para a inspeção, não um diagnóstico de causa nem uma reconciliação contra as contagens sintéticas do banco. A captura móvel permanece pendente porque o navegador disponível não permite alterar a viewport.

## 2. Repositório, instruções e baseline técnico

Na abertura da Fase 0, `HEAD` estava detached no commit `2f3efb7`, igual a `origin/main`. O único arquivo local não rastreado naquele momento era `docs/territorio-inventario-fase-0-codigo.md`, produzido pelo inventário estático. O relatório de código foi corrigido nesta entrega para refletir **oito** resultados bem-sucedidos, não sete. Não foram encontrados arquivos `AGENTS.md`, `CLAUDE.md` ou `CONTRIBUTING.md` nos níveis examinados ao redor do checkout. Os scripts disponíveis no `package.json` incluem `pnpm check`, `pnpm test`, `pnpm build` e `pnpm build:static`.

As validações foram reexecutadas no checkout-base, antes da escrita deste relatório:

| Comando | Resultado |
|---|---|
| `pnpm check` | Aprovado (TypeScript sem erros). |
| `pnpm test` | Aprovado: 19 arquivos e 161 testes. Inclui 21 testes de `mapLogic`, 30 de `IntegratedLotsWorkspace`, 16 de `IntegratedTerritoryModule` e 4 do contrato espacial. |
| `pnpm build` | Aprovado. |
| `pnpm build:static` | Aprovado. |

Os dois builds emitem aviso não bloqueante para bundle JavaScript maior que 500 kB (chunk principal: 2.259,05 kB minificado; 595,61 kB gzip). Os testes também imprimem mensagens do teste de integração de plataforma sobre `MANUS_OAUTH_API_URL` não configurada e payload de sessão ausente; o processo termina com todos os 161 testes aprovados. Não foi tratado como falha de Território.

### Baseline visual publicado

URL inspecionada: <https://municipiopitangueiraspr-arch.github.io/matrixia/>. A leitura de `window.innerWidth/innerHeight` confirmou viewport CSS de 1280 × 1100; o arquivo de captura é reduzido pela ferramenta para 893 × 768 pixels. O texto de email no cabeçalho foi ofuscado na cópia incorporada ao repositório.

![Baseline do módulo publicado em viewport CSS 1280 × 1100; email do cabeçalho ofuscado.](assets/territorio-baseline-pages-desktop-1280x1100.webp)

**Observações visíveis:** o shell e a navegação ainda correspondem ao estado anterior às fases de interface: “Território Integrado”, “Núcleo compartilhado”, abas de pessoas/famílias/quadras/ruas/bairros/endereços e telas de importação/histórico/versões separadas. Na visão do mapa, a contagem exibida é 0 e o mapa informa que não há lote publicado. A tela também exibe 5 zonas. A inspeção não clicou em gravações nem tentou corrigir esse estado.

**Viewport móvel:** não capturada. A ferramenta de navegador não oferece controle de viewport; a tentativa de `window.resizeTo(390, 844)` manteve `innerWidth=1280` e `innerHeight=1100`. Não foi simulada uma visualização móvel por CSS/zoom, pois isso não equivaleria a validar breakpoints reais. Deve ser capturada em ambiente com viewport móvel disponível antes da fase cujo aceite exigir validação responsiva.

## 3. Fluxos, responsabilidades e dependências locais

O inventário estático recebeu oito análises paralelas bem-sucedidas; o detalhamento de arquivos/fluxos está em [Inventário estático de código — Território](territorio-inventario-fase-0-codigo.md). A síntese dos fluxos é:

### 3.1 Importar, preparar e publicar um mapa

`MapPreparationWorkspace.tsx` aceita arquivo DXF no navegador, lê seu conteúdo e usa `mapLogic.ts` para preparar feições. A análise estática observou parser concentrado em `LWPOLYLINE` fechada na camada de lotes, preservação de entidades/pares brutos e tratamento de rótulos de texto; o contrato atual não permite inferir polígonos de quadras a partir de anotações `Quadras_Point`.

O cliente envia o original ao bucket `census-maps`, cria uma linha de rascunho em `census_map_imports` e grava lotes/entidades em operações sequenciais, com lotes de inserção menores que o total da importação. A publicação explícita chama `census_map_publish_draft(uuid)`. Não há uma transação distribuída que una o upload no Storage e todas as chamadas HTTP/chunks do cliente; uma falha parcial entre etapas deve ser considerada nos próximos desenhos de retry/limpeza. A RPC é a fronteira server-side que altera a versão corrente.

### 3.2 Ler e visualizar a versão publicada

`IntegratedTerritoryModule.tsx` carrega o histórico e as relações públicas de importação/lotes, além de entidades DXF; `IntegratedLotsWorkspace.tsx` mostra lista, mapa, busca, foco e inspeção. O mapa é uma leitura cartográfica; seleção, zoom, pan e visibilidade são estado da tela. O preparador é o fluxo que cria rascunhos. A UI ainda contém abas cadastrais e formulário municipal, que serão retirados/movidos somente nas fases posteriores aprovadas.

A Fase 1 introduziu `territorySpatialContract.ts` para distinguir identidade municipal de geometria versionada e retirou consultas pessoais (domicílios, famílias, cidadãos, membros familiares e identificadores de pessoa) do carregamento/busca do mapa. Isso não migrou nem excluiu esses cadastros.

### 3.3 Cadastro municipal e domicílios

O formulário atual consulta `municipal_lots` e o catálogo `municipal_lot_types`, consulta autorização de gestão e grava pela RPC `municipal_lot_registry_save(...)`. A migration local `20261203103000_municipal_lot_registry.sql` define a identidade municipal, o vínculo opcional a domicílios, controles otimistas de versão e auditoria. O registro Supabase de migrations confirma a aplicação dessa migration, conforme a seção 4.

`census_households` é um domínio de domicílios, não do visualizador. O vínculo com o lote cartográfico está em `lot_id`; a FK opcional `municipal_lot_id` referencia a identidade municipal. `census_families` referencia domicílios. `census_family_members` referencia famílias e tem `pessoa_id` opcional com FK para `pessoas`; a tabela `census_citizens` ainda existe com campos próprios de identidade, mas não tem `pessoa_id` na projeção de colunas conferida. O comentário do banco a identifica como legado/cadastro substituído por `pessoas` e `pessoa_identificadores`. Isso é uma direção para migração futura, não autorização para apagá-la nesta fase.

### 3.4 Saúde/ACS, zonas e identidade compartilhada

A tela de Saúde/ACS e suas associações não devem ser substituídas pelo mapa-base. O banco mantém `census_zones` separado de `census_map_zones`: o primeiro está ligado a `health_microareas` e a associações ACS; o segundo pertence a importações cartográficas. `census_map_lots.zone_id` aponta para `census_zones`. Um comentário descreve `census_acs_zone_assignments` como compatibilidade histórica e aponta `census_zones.microarea_id + health_professional_assignments` como relação operacional. Os responsáveis de Saúde devem confirmar o fluxo canônico antes de remover a tabela de compatibilidade ou mudar as FKs.

`pessoas` e `pessoa_identificadores` são cadastros compartilhados. O caminho de identidade compartilhada é explícito em `census_family_members.pessoa_id` e nas rotinas da Biblioteca; o inventário não encontrou relação equivalente direta em `census_citizens`. Não se deve presumir reconciliação por CPF/CNS nem preencher vínculos automaticamente.

## 4. Supabase: schema, migrations, segurança e volume observado

Foram feitas consultas somente leitura ao projeto. As consultas de metadados selecionaram colunas necessárias e usaram limites explícitos; as contagens foram agregadas. Foram verificados objetos, colunas, constraints/FKs, policies/RLS, grants, triggers, definições de views/RPCs, bucket e contagens. Nenhuma tabela de dados foi alterada ou exportada.

### 4.1 Migrations aplicadas

`supabase.list_migrations` confirma o registro remoto da migration cadastral da Fase 1 como:

- versão registrada: `20261203150627`;
- nome: `20261203103000_municipal_lot_registry`.

O identificador registrado difere do prefixo do arquivo local `20261203103000_municipal_lot_registry.sql`; deve-se usar a tabela/ ferramenta de migrations como fonte de estado aplicado, e não concluir aplicação apenas pela presença do arquivo. A lista remota também contém, entre outras, as migrations de preparação de mapa (`census_map_preparation_open_workspace`), zonas/ACS (`census_global_zones_and_acs`, `census_zone_acs_management_20261112`), merge/publicação DXF (`census_map_draft_merge_publish`), preservação de entidades/textos (`preserve_dxf_entities_and_acs_labels`, `preserve_dxf_fields_on_publish`) e domicílios/visitas/questionários. Nenhuma migration foi executada nesta Fase 0.

### 4.2 Objetos e semântica confirmados

- `census_territory_map_imports` é uma view de `census_map_imports`; filtra `is_current = true`, `status = 'PUBLISHED'`, `division_saved_at IS NOT NULL` e `census_user_can_access_import(id)`. A view declara `security_invoker=true`.
- `census_territory_map_lots` é uma view de `census_map_lots` com join à importação e left join às exclusões; filtra versão corrente/publicada/divisão salva, `lot.is_valid = true` e `census_user_can_access_lot(lot.id)`. O campo `id` projetado é exatamente `lot.id`, junto com `import_id`, `source_handle`, geometria e metadados. A view não tem opção `security_invoker` registrada (`reloptions` nulo), portanto tem configuração diferente da view de importação e requer atenção em futuras revisões de segurança. Não foi alterada.
- A FK `municipal_lots.map_lot_id → census_map_lots.id` e a projeção do ID na view são reais no schema. A RPC de publicação preserva o ID de linhas geométricas que ela consegue parear com lotes correntes ao transferir a linha para a nova importação; lotes novos/não pareados não têm essa garantia. Para referências municipais permanentes, continua valendo `municipal_lots.id`.
- `census_map_lots.import_id → census_map_imports.id` e `census_map_dxf_entities.import_id → census_map_imports.id` usam `ON DELETE CASCADE`. Há unicidade por `(import_id, source_handle)` e por `(import_id, entity_index)`. `matched_lot_id` é FK autorreferente com `ON DELETE SET NULL`.
- `census_map_lot_snapshots` preserva lotes por importação; sua PK é `(map_import_id, lot_id)` e a FK da importação é `ON DELETE RESTRICT`.
- `census_map_zones` é tabela própria por importação, com unicidade `(import_id, zone_number)`. `census_zones` é objeto distinto, com FK `microarea_id → health_microareas.id`; `census_map_lots.zone_id → census_zones.id`. Ambas tinham cinco linhas no instante da consulta.
- `census_households.lot_id → census_map_lots.id` e `census_households.municipal_lot_id → municipal_lots.id`, ambas `ON DELETE RESTRICT`. `census_families.household_id → census_households.id`; `census_family_members.family_id → census_families.id` e `pessoa_id → pessoas.id`. No conjunto de constraints consultado não apareceu FK de `census_family_members.citizen_id`; confirmar esse vínculo no desenho de domínio antes de confiar nele.
- `municipal_lots.map_lot_id → census_map_lots.id` e `property_type_code → municipal_lot_types.code`; `municipal_lot_history.municipal_lot_id → municipal_lots.id`. O histórico é relacionado à identidade municipal, não ao arquivo DXF.

### 4.3 RLS, policies, grants e triggers

RLS está habilitado em todas as tabelas verificadas do conjunto cartográfico, zonas, domicílios e cadastro municipal. `FORCE ROW LEVEL SECURITY` não está habilitado nessas tabelas; manter isso visível ao revisar funções com privilégios elevados. A leitura e gravação não são uniformes:

- Importações, lotes e entidades cartográficas têm policies de gestão administrativa e leitura condicionada a administradores, ACS associados e/ou perfis municipais específicos. As políticas não equivalem a acesso irrestrito a todo usuário autenticado.
- `census_households` tem policies de leitura/alteração condicionadas às funções de acesso domiciliar/lote; o vínculo municipal não autoriza o Território a assumir esse cadastro.
- `municipal_lots` e `municipal_lot_types` têm leitura via `municipal_lot_registry_can_read()`. `municipal_lot_history` é legível a quem passa por `municipal_lot_registry_can_manage()`. O cadastro grava por RPC autorizada; não há policy de gravação direta para authenticated nas tabelas municipais observadas.
- Triggers relevantes: `census_households_link_municipal_lot` (INSERT/UPDATE), que valida o vínculo municipal/geométrico; `census_map_imports_touch_updated_at` e `census_map_lots_touch_updated_at`; `municipal_lots_require_manager` (proteção de INSERT/UPDATE/DELETE); e `municipal_lots_audit_history` (histórico após INSERT/UPDATE). `census_households` também tem triggers de preparo de endereço, validação de atributos estruturados e histórico populacional, pertencentes ao fluxo domiciliar.

### 4.4 RPCs críticas

`census_map_publish_draft(uuid)` existe, é `SECURITY DEFINER`, pertence a `postgres`, fixa `search_path` para `pg_catalog, public, app_private, auth` e concede EXECUTE a `authenticated` e `service_role` (não a `anon`). Exige `auth.uid()` e `app_private.current_user_is_admin()`, bloqueia o rascunho e a importação corrente com `FOR UPDATE`, valida estado DRAFT/divisão salva/pareamentos, salva snapshots da versão anterior, promove o rascunho e arquiva a anterior. É a fronteira de publicação que precisa ser preservada ou substituída com equivalência demonstrada.

`municipal_lot_registry_save(...)` existe, é `SECURITY DEFINER`, pertence a `postgres`, fixa `search_path` para `pg_catalog, app_private, auth` e também concede EXECUTE a `authenticated` e `service_role`, não a `anon`. Exige sessão e `municipal_lot_registry_can_manage()`, valida status/tipo ativo/geometria publicada, impede duplicar vínculo geométrico, usa versão esperada em atualização e impede trocar a geometria quando há domicílios ligados ao cadastro. INSERT/UPDATE dispara a auditoria e as guardas de tabela observadas.

### 4.5 Storage

O bucket `census-maps` existe e é **privado** (`public=false`). `file_size_limit` e `allowed_mime_types` estão nulos (sem limite de tamanho ou allowlist MIME configurados no objeto do bucket). Foi encontrada a policy `census_maps_storage_admin_manage`, para authenticated, com `bucket_id='census-maps'` e `app_private.current_user_is_admin()` em `USING`/`WITH CHECK`. O fluxo de código usa upload do original e URLs assinadas; retenção, órfãos, limite de arquivo e limpeza continuam decisões para fase posterior.

### 4.6 Contagens no momento da consulta

As contagens abaixo são fotografia técnica do banco, não relatório de produção:

| Objeto | Linhas | Interpretação permitida nesta tarefa |
|---|---:|---|
| `census_map_imports` | 12 | Histórico/rascunhos sintéticos; não são doze versões operacionais. |
| `census_map_lots` | 9.417 | Geometrias de teste em várias importações. |
| `census_map_dxf_entities` | 75.391 | Entidades de teste; a nota herdada anterior continha 73.100, diferença que não foi reconciliada. |
| `census_map_lot_snapshots` | 7.910 | Snapshots de teste. |
| `municipal_lots` / `municipal_lot_types` / `municipal_lot_history` | 0 / 13 / 0 | Sem cadastro/histórico municipal; o catálogo tem treze entradas. |
| `census_households` / `census_visits` / `census_questionnaire_responses` | 265 / 194 / 72 | Registros sintéticos, não carga operacional. |
| `census_families` / `census_citizens` / `census_family_members` | 0 / 0 / 0 | Sem registros nessas tabelas. |
| `census_zones` / `census_map_zones` | 5 / 5 | Objetos distintos, ambos com linhas sintéticas. |
| `census_acs` / `census_acs_zone_assignments` / `census_lot_acs_assignments` | 0 / 0 / 0 | Sem cadastros/associações ACS nessas tabelas. |
| `health_microareas` / `health_professional_assignments` | 0 / 0 | Sem registros nessas tabelas. |
| `pessoas` / `pessoa_identificadores` | 0 / 0 | Sem identidades/identificadores cadastrados. |

O responsável do projeto estabeleceu que a implantação começa com zero dados operacionais e que os registros presentes são fictícios/de teste. Assim, essas contagens **não** motivam backfill, conciliação, deduplicação, reparo de vínculos ou exclusão nesta fase. A variação de `census_map_dxf_entities` entre a nota anterior e esta consulta também fica apenas registrada; não foi investigada nem “corrigida”.

## 5. Matriz de destino para as próximas fases

As ações são propostas de arquitetura e **não** são DDL autorizado. “Remover após migração” significa provar substituição e ausência de consumidores/FKs antes de excluir o objeto. A propriedade de atributos cadastrais ainda pendente deve ser definida com o responsável do módulo consumidor.

| Objeto / fluxo | Ação proposta | Responsabilidade e dependências confirmadas |
|---|---|---|
| `census_map_imports` | **Manter** | Registro de importação/rascunho/publicação; base da view de importações, das geometrias, entidades e RPC de publicação. |
| `census_map_lots` | **Manter** | Geometria/lotes por importação; recebe FKs de `municipal_lots.map_lot_id` e `census_households.lot_id`; sua remoção requer migrar ambas as relações e o merge/publicação. |
| `census_map_dxf_entities` | **Manter** | Entidades DXF e metadados versionados usados pelo preparador e overlays; FK para a importação e unicidade de índice por import. |
| `census_map_lot_snapshots` | **Manter** | Histórico preservado pela publicação; a RPC insere snapshots e a FK `RESTRICT` protege importações referenciadas. |
| `census_map_zones` | **Decidir** | Zona desenhada/registrada por importação; distinta de `census_zones`, mas a propriedade/consumidor futuro precisa ser explicitado. Preservar até decisão. |
| `census_territory_map_imports` | **Manter por ora; remover após migração** | View filtrada e consumida pela leitura publicada; pode ser substituída por consulta canônica futura, depois de migrar/testar consumidores. Não é tabela física duplicada. |
| `census_territory_map_lots` | **Manter por ora; remover após migração** | View filtrada, com o ID da tabela-base; migrar consumidor e revalidar semântica de acesso/view antes de removê-la. Não é tabela física duplicada. |
| `census_zones`, `census_acs_zone_assignments` | **Mover/decidir após migração** | Propriedade funcional Saúde/ACS proposta; a tabela de zonas tem FK para microárea, assignments referenciam zonas e `census_map_lots.zone_id` ainda aponta para esse domínio. Comentário indica caminho operacional diferente para ACS. Não excluir agora. |
| `municipal_lots` | **Manter** | Identidade municipal estável; `id` é referenciado por domicílios. A localização do cadastro operacional e de seus atributos precisa de decisão antes de mover formulário ou tabela. |
| `municipal_lot_types` | **Decidir/mover com o cadastro dono** | Catálogo consumido pela RPC e referenciado por FK de `municipal_lots`; não remover isoladamente. |
| `municipal_lot_history` e triggers | **Manter** | Auditoria da tabela de identidade/cadastro. Mover junto com responsabilidade do cadastro e migrar leitor/policies/retenção antes de qualquer remoção. |
| `census_households` | **Manter fora de Território** | Dono do domínio domiciliar. Preservar `lot_id`, `municipal_lot_id`, triggers, policies e consumidores do fluxo; Território não deve cadastrar domicílios. |
| `census_families`, `census_family_members` | **Manter fora de Território; decidir vínculo de identidade** | Dono do domínio familiar/Censo. Usam domicílio, família e pessoa; conferir o vínculo `citizen_id` não coberto por FK no catálogo inspecionado. |
| `census_citizens` | **Substituir/mover após migração dos consumidores** | Comentário aponta legado e cadastro mestre compartilhado em `pessoas`/`pessoa_identificadores`; tabela não tem vínculo pessoa explícito nas colunas inspecionadas e está vazia. Não apagar antes de migrar leitores/escritores, relações e autorização. |
| `pessoas`, `pessoa_identificadores` | **Manter** | Cadastros compartilhados; não copiar dados de identidade para a base cartográfica e não deduplicar por dados de teste. |
| RPC `census_map_publish_draft` | **Manter** | Controle autorizado de publicação/merge e snapshot. Substituir somente com equivalência de autorização, validação, locking, histórico e estados. |
| RPC `municipal_lot_registry_save` | **Manter por ora; mover/substituir com o cadastro dono** | Protege gravações municipais, versionamento otimista, tipo, geometria e domicílios; retirar da interface Território só depois de um fluxo sucessor confirmado. |
| Bucket `census-maps` | **Manter; decidir limites/retenção** | Contém originais/artefatos do fluxo. Ajustar tamanho/MIME, limpeza e retenção quando o contrato de importação estiver definido; não excluir objetos órfãos por suposição. |

## 6. Questões registradas para as próximas fases

1. Investigar, sem reconciliação de dados, por que a sessão autenticada do Pages exibiu zero lotes na tela enquanto as tabelas-base têm registros sintéticos. Conferir acesso de usuário/role, estado publicado visível, view e consulta cliente, mantendo `census_user_can_access_*` e RLS como restrições a respeitar.
2. Rever a diferença de `security_invoker` entre as duas views publicadas, com teste de RLS por papel e sem ampliar acesso incidentalmente.
3. Confirmar a semântica de `citizen_id` em `census_family_members` e a migração de `census_citizens` para a identidade compartilhada antes de qualquer DROP.
4. Decidir o destino de `census_zones`, zonas por importação e associações ACS, preservando separação entre fonte espacial e divisão operacional de Saúde.
5. Projetar importação retry/cleanup para upload e chunks sem transação única; esclarecer o significado de `problematic_features` e manter entidades não-lote válidas como conteúdo, não como falhas de lote.
6. Definir política de tamanho, MIME, retenção e objetos órfãos para `census-maps`.
7. Inventariar consumidores fora deste checkout — outros repositórios, consultas agendadas, RPCs e relatórios. A busca de código local não prova ausência de consumidores externos.
8. Capturar viewport móvel em ferramenta que permita 390 × 844 (ou tamanho móvel aprovado) quando a fase subsequente fizer a validação responsiva.

## 7. Conclusão e aceite da Fase 0

O inventário identificou os fluxos locais, as fronteiras entre Cartografia, cadastro municipal, domicílios, Saúde/ACS e identidade compartilhada, os objetos físicos versus views no Supabase, dependências por FK, principais triggers/RPCs, superfície de RLS/Storage, estado aplicado da migration da Fase 1, contagens e baseline automatizada. Nenhuma tabela/fluxo foi removido ou alterado, e nenhuma contagem sintética foi tratada como dado a reconciliar.

A parte desktop do baseline foi capturada. A parte móvel fica explicitamente pendente por limitação de viewport da ferramenta usada, sem ser declarada aprovada. A próxima fase pode começar a partir deste inventário; alterações de schema, retirada de cadastros da UI, migrações de ownership, alterações de policies e commit/publicação da Fase 0 permanecem fora das ações executadas neste relatório.
