# Fase 0 — Matriz técnica do módulo de Território

**Data da análise:** 19 de dezembro de 2026
**Projeto Supabase:** `qgkjnzcqjhhqdgxmvtew`
**Repositório:** `/home/ubuntu/matrixia`
**Status:** concluída como inspeção e documentação; nenhuma alteração remota foi executada.

## Escopo executado

A Fase 0 foi realizada como uma etapa de descoberta controlada. Foram analisados o componente atual de Território, as jornadas de Compras e Biblioteca usadas como referência, as migrations locais e o schema remoto do Supabase por consultas somente leitura.

A análise não aplicou DDL, não alterou dados remotos e não criou novas RPCs. O resultado é a base de decisão para implementar a infraestrutura de jornadas na Fase 1.

## Evidências locais

| Evidência | Situação encontrada |
|---|---|
| `HealthTerritoryModule.tsx` | Mesa com oito áreas de navegação, cards de trabalho, CRUDs e auditoria |
| `HealthTerritoryMap.tsx` | Consulta e gerenciamento visual de microáreas, com callback de vínculo |
| `territoryTelemetry.ts` | Telemetria local de abertura, início, conclusão, cancelamento e bloqueio |
| `procurementJourney.ts` | Contrato de jornada serializável, etapas, validações e retomada |
| `ProcurementDeskPage.tsx` | Mesa com métricas, busca, cards acionáveis, persistência e retomada |
| `libraryJourney.ts` | Estados, restrições, soluções, erros amigáveis e regras puras |
| `LibraryServiceDesk.tsx` | Console assistido com etapas, confirmação e recibo |
| Última migration local de Saúde | Ajuste de administração do sistema e gestão territorial da Secretaria de Saúde |

## Estado funcional atual

A Mesa de Território possui os seguintes cards:

| Card | Destino atual | Estado da Fase 0 |
|---|---|---|
| Cadastrar ou atualizar unidade | `units` | retaguarda CRUD; jornada futura |
| Criar ou atualizar equipe | `teams` | retaguarda CRUD; jornada futura |
| Cadastrar ou atualizar profissional | `professionals` | retaguarda CRUD; jornada futura |
| Adicionar profissional à equipe | `teams` | operação direta embutida na equipe |
| Encerrar vínculo com equipe | `teams` | inativação direta com confirmação nativa |
| Cadastrar microárea | `areas` | retaguarda de mapa/áreas |
| Atualizar ou inativar microárea | `areas` | retaguarda de mapa/áreas |
| Vincular microárea a uma equipe | `areas` | atualização direta do vínculo |
| Transferir microárea entre equipes | `areas` | destino preparado, jornada assistida pendente |
| Consultar mapa e responsáveis | `map` | consulta funcional |
| Revisar pendências de vínculos | bloqueado | fonte e regra ainda não implementadas |
| Investigar auditoria de microáreas | `audit` | consulta paginada funcional |

O componente atual faz chamadas diretas ao Supabase para carregar e alterar dados. Não foi identificada uma camada de serviço de Território nem uma RPC específica de jornada chamada pelo componente.

## Inventário do domínio

### Unidades

**Tabela:** `public.health_establishments`

Campos observados:

- `id uuid`;
- `municipality_id uuid`;
- `org_unit_id text`;
- `cnes text`;
- `name text`;
- `establishment_type text`;
- `address jsonb`;
- `active boolean`;
- timestamps.

Relacionamentos observados:

- `municipality_id` referencia `municipalities.id`;
- `org_unit_id` referencia `municipal_org_units.id`;
- equipes referenciam o estabelecimento por `establishment_id`.

Regras confirmadas:

- RLS habilitado;
- leitura por `municipal_foundation_can_access_municipality(municipality_id)`;
- gestão por `municipal_health_territory_can_manage() OR municipal_foundation_is_admin()`;
- auditoria por trigger `health_establishments_audit`.

Pendências:

- confirmar regra de formato e unicidade de CNES para mensagens do cliente;
- definir motivo obrigatório para inativação;
- definir impacto permitido quando houver equipes ativas.

### Equipes

**Tabela:** `public.health_teams`

Campos observados:

- `id uuid`;
- `municipality_id uuid`;
- `establishment_id uuid`;
- `org_unit_id text`;
- `ine text`;
- `name text`;
- `team_type text`;
- `active boolean`;
- timestamps.

Relacionamentos observados:

- estabelecimento;
- município;
- unidade organizacional;
- microáreas;
- vínculos profissionais.

Regras confirmadas:

- equipe deve pertencer ao mesmo município do estabelecimento;
- RLS habilitado;
- leitura por acesso municipal;
- gestão por `municipal_health_territory_can_manage()`;
- auditoria por trigger `health_teams_audit`;
- validação de escopo por trigger `health_teams_validate_scope`.

Pendências:

- confirmar regra institucional para INE ausente ou duplicado;
- confirmar se uma equipe pode ficar ativa sem profissional;
- definir impacto de inativação sobre microáreas.

### Profissionais

**Tabela:** `public.health_professionals`

Campos observados:

- `id uuid`;
- `user_id integer`;
- `municipality_id uuid`;
- `full_name text`;
- `cns text`;
- `cpf text`;
- `cbo text`;
- `professional_category text`;
- `active boolean`;
- `metadata jsonb`;
- timestamps.

Relacionamentos observados:

- `user_id` referencia `usuarios.id`;
- `municipality_id` referencia `municipalities.id`;
- vínculos referenciam o profissional por `professional_id`.

Regras confirmadas:

- uma conta municipal possui constraint de unicidade no profissional;
- RLS habilitado;
- leitura por acesso municipal ou pelo próprio usuário;
- gestão por gestor territorial ou administrador da fundação;
- auditoria por trigger `health_professionals_audit`.

Pendências:

- confirmar formato e unicidade operacional de CPF, CNS e CBO;
- definir motivo e impacto da inativação;
- definir se um profissional pode estar ativo em mais de uma equipe.

### Vínculos profissionais

**Tabela:** `public.health_professional_assignments`

Campos observados:

- `id uuid`;
- `professional_id uuid`;
- `municipality_id uuid`;
- `establishment_id uuid`;
- `team_id uuid`;
- `microarea_id uuid`;
- `role_id text`;
- `active boolean`;
- `valid_from date`;
- `valid_until date`;
- `created_by uuid`;
- timestamps.

Relacionamentos observados:

- profissional;
- município;
- estabelecimento;
- equipe;
- microárea;
- função em `municipal_roles`.

Regras confirmadas:

- município do vínculo deve ser o município do profissional;
- estabelecimento deve pertencer ao município informado;
- equipe deve pertencer ao município e ao estabelecimento informado;
- microárea deve pertencer ao município e à equipe informada;
- RLS habilitado;
- leitura por acesso municipal ou pelo próprio profissional;
- gestão por `municipal_health_territory_can_manage()`;
- auditoria por trigger `health_professional_assignments_audit`;
- validação por trigger `health_professional_assignments_validate_scope`.

Pendências:

- definir motivo obrigatório de encerramento;
- definir regra de sobreposição de vigências;
- definir se a função é obrigatória em todas as equipes;
- definir regra de substituição transacional.

### Microáreas

**Tabela:** `public.health_microareas`

Campos observados:

- `id uuid`;
- `municipality_id uuid`;
- `team_id uuid NOT NULL`;
- `code text`;
- `name text`;
- `population_reference integer`;
- `active boolean`;
- timestamps.

Relacionamentos observados:

- município;
- equipe;
- vínculos profissionais.

Regras confirmadas:

- equipe deve pertencer ao mesmo município;
- `population_reference` possui constraint própria;
- existe unicidade composta observada entre `team_id` e `code`;
- RLS habilitado;
- leitura por acesso municipal;
- gestão por `municipal_health_territory_can_manage()`;
- auditoria por trigger `health_microareas_audit`;
- validação por trigger `health_microareas_validate_scope`.

Pendências:

- confirmar se microárea pode existir sem equipe na operação de cadastro;
- definir motivo para transferência;
- definir se população de referência pode ser alterada livremente;
- definir vínculo entre microárea, ACS e profissional responsável.

### Auditoria

**Tabela:** `public.municipal_audit_events`

Campos observados:

- `id bigint`;
- `municipality_id uuid`;
- `actor_user_id uuid`;
- `entity_type text`;
- `entity_id text`;
- `action text`;
- `before_data jsonb`;
- `after_data jsonb`;
- `reason text`;
- `metadata jsonb`;
- `created_at timestamptz`.

Policy observada:

- administradores de governança podem ler;
- usuários com `HEALTH_MANAGER` podem ler;
- gestores territoriais podem ler eventos com `entity_type = 'health_microareas'`.

A tela atual filtra `entity_type = 'health_microareas'`, pagina 20 registros e identifica transferências quando `team_id` muda entre `before_data` e `after_data`.

## Autorização confirmada

### Funções relevantes

`public.municipal_health_territory_can_manage()` permite:

- administrador geral reconhecido por `municipal_governance_is_admin()`;
- usuário autenticado, ativo e com assignment ativo;
- role `UNIT_MANAGER`;
- unidade organizacional `ssvs`;
- role e unidade organizacional ativos;
- vigência válida na data atual.

`public.municipal_foundation_is_admin()` retorna administrador de governança ou usuário com role `HEALTH_MANAGER`.

`public.municipal_foundation_can_access_municipality(p_municipality_id)` permite:

- administrador da fundação;
- assignment ativo com scope municipal correspondente;
- assignment ativo com `org_unit_id = 'municipality'`.

### Policies observadas

| Tabela | Leitura | Gestão |
|---|---|---|
| `health_establishments` | acesso municipal | gestor territorial ou administrador da fundação |
| `health_teams` | acesso municipal | gestor territorial |
| `health_microareas` | acesso municipal | gestor territorial |
| `health_professionals` | acesso municipal ou próprio profissional | gestor territorial ou administrador da fundação |
| `health_professional_assignments` | acesso municipal ou próprio profissional | gestor territorial |
| `municipal_audit_events` | administrador, `HEALTH_MANAGER` ou gestor territorial para microáreas | não aplicável nesta tela |
| `modulos_acoes_catalogo` | authenticated, somente módulos ativos | não concedida |

Caso de usuário sem escopo: deve ser tratado como acesso negado pelo RLS ou pela RPC. O cliente não pode inferir acesso a partir da existência de um registro no snapshot.

## Integridade confirmada no banco

A função `public.health_foundation_validate_scope()` é `SECURITY DEFINER` e possui `search_path` restrito a `pg_catalog` e `public`.

Ela valida:

1. `health_teams`: estabelecimento e equipe no mesmo município;
2. `health_microareas`: equipe e microárea no mesmo município;
3. `health_professional_assignments`: profissional e vínculo no mesmo município;
4. vínculo com estabelecimento compatível;
5. vínculo com equipe compatível com estabelecimento;
6. vínculo com microárea compatível com equipe;
7. `census_acs`: ACS e profissional institucional apontando para o mesmo usuário ativo.

Triggers de escopo confirmados:

- `health_teams_validate_scope`;
- `health_microareas_validate_scope`;
- `health_professional_assignments_validate_scope`;
- `census_acs_validate_professional`.

Triggers de auditoria confirmados nas tabelas de Saúde:

- `health_establishments_audit`;
- `health_teams_audit`;
- `health_microareas_audit`;
- `health_professionals_audit`;
- `health_professional_assignments_audit`.

## Operações atuais e necessidade de RPC

| Operação | Implementação atual | Classificação Fase 0 | RPC necessária |
|---|---|---|---|
| Carregar unidades | `select` direto com limite | consulta de retaguarda | resumo paginado futuro |
| Criar/editar unidade | `insert` ou `update` direto | jornada simples, confirmar regras | recomendada para resultado uniforme |
| Carregar equipes | `select` direto com limite | consulta de retaguarda | resumo paginado futuro |
| Criar/editar equipe | `insert` ou `update` direto | jornada simples com validação | recomendada |
| Criar/editar profissional | `insert` ou `update` direto | jornada simples com identidade | recomendada |
| Adicionar profissional | `insert` direto | operação de vínculo | RPC recomendada |
| Encerrar vínculo | `update` direto de `active` e `valid_until` | operação auditável | RPC recomendada |
| Substituir profissional | não implementado | operação composta | RPC obrigatória |
| Criar/editar microárea | `insert` ou `update` direto | jornada de área | RPC recomendada |
| Vincular microárea | `update` direto com condição de estado anterior | operação de vínculo | RPC obrigatória para jornada |
| Transferir microárea | callback preparado, sem jornada | operação composta | RPC obrigatória |
| Consultar auditoria | `select` direto paginado | consulta autorizada | não necessária inicialmente |
| Resumo da Mesa | contadores derivados do snapshot local | indicador operacional | consulta agregada ou RPC necessária |
| Pendências | card bloqueado, sem fonte | regra pendente | consulta agregada necessária |
| Busca global | não implementada | jornada futura | consulta paginada necessária |

As operações simples também devem ser migradas para um serviço de domínio antes de conectar o console. O uso direto do Supabase na interface deve ser reduzido progressivamente.

## Catálogo de jornadas e status

| Jornada | Entidade | Fonte | Permissão | Gravação | Status |
|---|---|---|---|---|---|
| Cadastrar unidade | estabelecimento | tabela + formulário atual | policy de estabelecimento | insert | pronta para especificação |
| Atualizar unidade | estabelecimento | tabela + formulário atual | policy de estabelecimento | update | pronta para especificação |
| Cadastrar equipe | equipe | tabela + formulário atual | policy de equipe | insert | pronta para especificação |
| Atualizar equipe | equipe | tabela + formulário atual | policy de equipe | update | pronta para especificação |
| Cadastrar profissional | profissional + usuário | tabelas existentes | policy de profissional | insert | pronta para especificação |
| Vincular profissional | assignment | tabelas relacionadas | policy de assignment | insert | requer definição de vigência |
| Encerrar vínculo | assignment | assignment | policy de assignment | update | requer motivo e regra de data |
| Substituir profissional | assignment | assignment | policy de assignment | múltiplas alterações | bloqueada até RPC |
| Cadastrar microárea | microárea | tabela existente | policy de microárea | insert | requer decisão sobre equipe obrigatória |
| Vincular microárea | microárea/equipe | tabela existente | policy de microárea | update | requer RPC e motivo |
| Transferir microárea | microárea/equipe/auditoria | tabelas e triggers | policy de microárea | operação composta | bloqueada até RPC |
| Resolver pendência | várias | ainda não definida | ainda não definida | variável | bloqueada |
| Investigar auditoria | audit event | tabela existente | policy de auditoria | nenhuma | consulta pronta |
| Busca territorial | todas | ainda não agregada | RLS por tabela | nenhuma | pendente |

## Pendências de decisão da área de Saúde

As decisões abaixo não devem ser inventadas pelo agente:

1. uma microárea pode ser cadastrada sem equipe?
2. transferência exige motivo obrigatório?
3. qual lista de motivos de transferência deve ser usada?
4. profissional pode ter mais de um vínculo ativo simultâneo?
5. há funções exclusivas por equipe ou por município?
6. qual é a regra para equipe ativa sem profissional?
7. qual é a regra para equipe inativa com microárea ativa?
8. qual é a regra para inativar unidade com equipes ativas?
9. qual é a fonte oficial de população de referência?
10. quais pendências são críticas e quais são apenas alertas?
11. quais operações exigem aprovação de `HEALTH_MANAGER`?
12. qual é a fonte de coordenadas para o mapa?
13. quais catálogos podem ser alterados e por qual papel?
14. quais dados devem aparecer no recibo e na exportação?
15. qual prazo de vigência deve ser usado por padrão em novo vínculo?

## Fora do escopo da primeira implementação

Os itens seguintes ficam fora até existir regra e fonte aprovadas:

- coordenadas derivadas automaticamente de endereço;
- população atendida calculada por aproximação;
- redistribuição automática de população entre equipes;
- exclusividade profissional não confirmada;
- alteração de catálogos sem permissionamento;
- sincronização com fonte externa;
- encerramento automático de vínculos vencidos;
- criação automática de pendências sem regra determinística;
- migração remota de dados para corrigir registros existentes.

## Primeira entrega recomendada após a Fase 0

A primeira entrega de domínio deve ser composta por:

1. infraestrutura comum da Fase 1;
2. consulta server-side do resumo da Mesa;
3. painel de pendências com regras inicialmente aprovadas;
4. jornada de vincular e transferir microárea;
5. auditoria contextual da transferência;
6. jornada de vincular profissional;
7. testes de autorização, município, concorrência e rollback.

A substituição de profissional deve entrar depois da primeira RPC transacional de transferência de microárea, porque depende da mesma fundação de operações compostas.

## Critério de aprovação da Fase 0

A Fase 0 foi documentada com os seguintes resultados:

- inventário de entidades concluído;
- origem atual dos dados registrada;
- policies e funções relevantes registradas;
- regras de integridade confirmadas por schema remoto;
- operações diretas e necessidades de RPC classificadas;
- catálogo de jornadas criado;
- decisões pendentes listadas;
- itens fora do escopo explicitados;
- nenhuma operação remota aplicada durante a análise.

A Fase 1 pode começar para criar a infraestrutura de jornada. As jornadas de transferência, substituição e pendências continuam bloqueadas até que suas decisões de negócio e RPCs transacionais sejam definidas.
