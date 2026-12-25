# Espaço MIA — inventário das retaguardas administrativa/territorial

Referência: main 1d336c0c1669f45b4eeacf6bda2e16c7495a6ae2. Escopo: seções 5, 11, 16 e 20 da especificação. O catálogo distribuído client/src/mia/space/domains/admin.ts registra **28 intenções administrativas**; todas são navegação online, nunca execução. Os destinos são as interfaces já implementadas, com seus RPCs e RLS. Nenhum SQL, dado ou serviço remoto foi alterado.

## Intenções e evidência de operação

| ID | Destino real | Classificação / comprovação |
|---|---|---|
| gov.open | Governança / mesa | Administrativa; GovernanceWorkDesk |
| gov.invite | mesa / invite-user | Administrativa; GovernanceJourneyConsole, convite/provisionamento; escolhe convite ou senha provisória e confirma posteriormente |
| gov.review-invites | mesa / review-invites | Administrativa; solicitações pendentes, aprovação/rejeição existentes |
| gov.credentials | convites | Administrativa; GovernanceCredentialQueue, recuperação e reemissão protegidas |
| gov.users | usuarios | Administrativa; listagem v2 de usuários e atribuições |
| gov.review-access | mesa / review-access | Administrativa; diagnóstico e revisão de acessos |
| gov.assign | mesa / manage-assignment | Administrativa; atribuição, módulos, escopos, vigência e confirmação |
| gov.state | mesa / manage-user-state | Administrativa; ativar/desativar via RPC |
| gov.tasks | tarefas | Administrativa; ScopedTaskGrantPanel e TaskGrantPanel, backend valida concessão. Não promete criar nova jornada técnica |
| gov.effective | mesa / consult-effective-access | Administrativa; acessos efetivos calculados no servidor |
| gov.units | unidades | Administrativa; estrutura organizacional existente |
| gov.modules | modulos | Administrativa; configuração dos módulos existentes; não instala módulo fictício |
| gov.notices | informativos | Administrativa; cadastro, imagem e programação de avisos |
| gov.audit | auditoria | Administrativa; histórico autorizado |
| territory.map | IntegratedTerritoryModule / map | Administrativa; mapa territorial compartilhado, não redireciona ao ACS |
| territory.imports | imports | Administrativa; histórico de importações/versões existentes |
| territory.review | pending | Administrativa; inconsistências cartográficas da base real |
| territory.postgis | postgis-review | Administrativa; DXF/identidades/referências auxiliares/CRS/revisão/publicação com confirmação existente |
| health.admin.open | TerritoryModule / work | Administrativa; mesa de gestão territorial da Saúde |
| health.admin.units | units | Administrativa; estabelecimentos/unidades com backend |
| health.admin.teams | teams | Administrativa; equipes, vínculos profissionais, unidade |
| health.admin.professionals | professionals | Administrativa; profissionais e contas vinculáveis pelo RPC municipal |
| health.admin.areas | areas | Administrativa; criação/revisão de microárea e equipe |
| health.admin.acs-links | acs-links | Administrativa; HealthAcsTerritoryWorkspace, lotes permanentes e lotação real |
| health.admin.grants | grants | Administrativa; pedido de conta e concessões de jornadas no escopo ACS |
| health.admin.catalogs | catalogs | Administrativa, restrita ao gestor clínico; HealthServiceManager e SearchRuleManager |
| health.admin.reports | reports | Administrativa, restrita ao gestor clínico; AcsReportsPanel e preparação e-SUS, sem prometer transmissão |
| health.admin.audit | audit | Administrativa; histórico de microáreas com RLS; parte clínica exige gate próprio |

### Deliberadamente fora do catálogo ativo

- Primeiro acesso e troca inicial de credencial são barreiras obrigatórias anteriores ao Espaço MIA; nenhum atalho as contorna. Existe atividade administrativa protegida de recuperação/reemissão, não consulta de senha.
- Cartões de jornadas em desenvolvimento, ações sem destino real, novas tarefas técnicas locais/propostas ainda não publicadas e integrações externas não homologadas não são disponibilizados como atividades funcionais.
- Configuração futura de personalidade/provedor/automação da MIA: indisponível nesta entrega, sem tela ou botão fictício.
- Papel ativo ou módulo pronto, isoladamente, não confere permissão. O catálogo não substitui políticas/RPCs.

## Capacidade e autorização comprovada

| Capacidade | Evidência/gate |
|---|---|
| mia.admin.governance, mia.legacy | Contexto pronto/usuário correspondente, primeiro acesso concluído, flag administrativa verdadeira, RPC municipal_governance_is_admin verdadeiro. Confirmação adicional do escopo por municipal_governance_list_users_v2 filtrada somente no próprio UUID, projeção UUID e limite 1; v2 filtra pelo governance_admin_target/município. Sem diretório geral. Hall legado só com este gate. |
| mia.admin.territory | municipal_lot_registry_can_manage true e territorio_admin_consultar(RESUMO, {}) com formato válido. Segundo RPC confirma contexto territorial gestor ativo/inequívoco e contrato existente. Gate de leitura amplo não basta. |
| mia.admin.health-structure | municipal_health_territory_can_manage true, health_current_municipality_id não vazio e leitura health_acs_admin_lots(offset=0,limit=1,area=null,search=null) com página válida, inclusive zero lotes. |
| mia.admin.health-grants | Estrutura comprovada, módulo census efetivo, administrador confirmado ou mesma atribuição UNIT_MANAGER na SSVS contendo census. Não compõe autoridade de atribuições distintas. RPCs de concessão/listagem específicos são acionados somente na tela, nunca pré-carregados com nomes/e-mails no Espaço MIA. |
| mia.admin.health-clinical | Estrutura comprovada + health_governance_can_manage_clinical true. Não deriva autoridade clínica de TI. |

O loader loadAdminCapabilities confere contexto de servidor, status ready, identidade auth_user_id, first_access_pending=false, forma de atribuições, conexão e supabase.auth.getUser(). Resposta desconhecida, erro ou revogação fecha a respectiva capacidade. Os dados obtidos para a decisão não viram histórico MIA. As operações do domínio mantêm o backend como autoridade final. Nenhum acesso offline pela retaguarda do Espaço MIA.

## Contrato de navegação

- GovernanceModule: initialScreen?: string e initialJourney?: string; screen conforme GovernanceTab. Jornadas usadas têm console conduzido comprovado em mesa. Grants usam tarefas, a tela real de retaguarda. Lançamento inicia jornada vazia local, nunca convite ou gravação.
- IntegratedTerritoryModule: initialScreen?: string (map, imports, pending, postgis-review).
- TerritoryModule em HealthTerritoryModule: initialScreen?: string (work, units, teams, professionals, areas, acs-links, grants, catalogs, reports, audit).
- As três portas conferem destino registrado, contexto fresco e gate correspondente antes de aplicar tab/journey ou iniciar leituras de retaguarda. Desconhecido/negado oferece retorno ao Espaço MIA. Montagem tradicional sem props permanece. Home usa chave por lançamento.
- A persistência existente de jornada da Governança foi isolada por identificador do usuário; a chave antiga compartilhada não é restaurada. Novo lançamento MIA não resgata escolhas pessoais de outro lançamento.

## Validação

Testes de catálogo/capacidades: 8/8; entradas diretas com interfaces reais em DOM (fixture de RPC e guard): 4/4. Regressões de Governança, Território compartilhado, Saúde, vínculos ACS e workdesk: conjunto 80/80. Foram exercitados gate falso, contexto errado, offline, primeiro acesso pendente, identidade divergente, falha de RPC, ausência de prova municipal e PostGIS, papéis divididos, ausência de autoridade clínica e destino inventado. Não houve gravação ou conexão autenticada de produção; os perfis reais permanecem para homologação externa.
