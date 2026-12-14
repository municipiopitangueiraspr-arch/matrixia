# Validação dos contratos Supabase da Governança Municipal

**Projeto:** Inteligência Municipal (`qgkjnzcqjhhqdgxmvtew`)

**Data da validação:** 14 de dezembro de 2026

**Escopo:** leitura das definições PostgreSQL, grants, RLS, constraints, triggers, catálogo de módulos e código implantado da Edge Function `invite-municipal-user`.

**Alterações remotas:** nenhuma migration, escrita SQL, convite ou alteração de dados foi executada.

## Resultado geral

O backend possui as RPCs centrais da jornada e o contrato de salvamento direto de atribuições está alinhado ao frontend, inclusive para persistência de tarefas. Na versão originalmente auditada, o fluxo de convite global ignorava `assignment_task_ids`; essa incompatibilidade foi corrigida pela migration `governance_invited_assignment_tasks` e pela versão 5 da Edge Function `invite-municipal-user`.

O aceite também está dividido em duas etapas. A aprovação administrativa cria a atribuição e ativa a conta. O aceite do convite só atualiza `primeiro_acesso`, `convite_aceito_em` e `senha_alterada_em` quando o usuário conclui o primeiro acesso. Isso corresponde parcialmente ao fluxo visual, mas não faz do aceite uma pré-condição para concessão do acesso.

## Estado do projeto e fontes reais

O projeto Supabase está `ACTIVE_HEALTHY`, usando PostgreSQL 17.6.1. A migration `governance_task_catalog` criou o catálogo de tarefas. As migrations seguintes adicionaram tarefas na atribuição e tarefas no acesso efetivo.

As tabelas centrais encontradas foram:

- `municipal_users_assignments` para vínculo de usuário, unidade, papel, estado e vigência;
- `municipal_assignment_modules` para módulos da atribuição;
- `municipal_assignment_tasks` para tarefas da atribuição;
- `municipal_assignment_scopes` para escopos adicionais;
- `municipal_module_tasks` para o catálogo de tarefas;
- `municipal_user_invite_requests` e `municipal_user_invite_request_access` para convites que exigem aprovação;
- `municipal_access_audit` para a trilha usada pelas RPCs de Governança;
- `auditoria_eventos` e `municipal_audit_events` como estruturas de auditoria separadas.

## Contratos chamados pelo frontend

| Operação | Situação | Verificação |
|---|---|---|
| `municipal_governance_list_users_v2()` | Confirmado | Retorna os campos usados pela tela, incluindo usuário, convite, perfil legado e atribuições com módulos. |
| `municipal_governance_list_pending_invite_requests()` | Confirmado | Retorna convite, solicitante, módulo, papel, unidade e datas. A listagem é limitada a 200 registros. |
| `municipal_governance_review_invite_request(uuid, text)` | Parcialmente confirmado | Aceita `APPROVE` ou `REJECT`, usa lock de linha e cria ou rejeita atribuições. Não recebe tarefas. |
| `municipal_governance_list_effective_access()` | Confirmado | Retorna pessoa, atribuição, papel, unidade, módulo, vigência, escopos e `task_ids`. Filtra usuário, atribuição, papel, unidade e tarefa ativos e vigentes. |
| `municipal_governance_list_audit(text)` | Confirmado | Retorna a trilha de `municipal_access_audit`, limitada a 300 registros, filtrável por ação, ator ou alvo. |
| `municipal_governance_validate_assignment(text, text[])` | Confirmado | Verifica papel ativo, compatibilidade entre papel e módulos e restrições de papel. |
| `municipal_governance_save_assignment(uuid, integer, text, text, text[], boolean, date, date, text, text[])` | Confirmado | Persiste atribuição, módulos e tarefas em uma única função. Valida usuário, unidade, papel, módulos, tarefas e vigência. Emite `ASSIGNMENT_SAVE`. |
| `municipal_governance_set_user_active(integer, boolean)` | Confirmado | Ativa ou desativa usuário e atribuições. Impede desativar a própria conta e o último administrador ativo. Emite auditoria. |
| `invite-municipal-user` | Corrigido e implantado | A versão 5 valida `assignment_task_ids` e chama a RPC de cinco parâmetros, que persiste as tarefas e registra os IDs na auditoria. |

## Persistência de módulos e tarefas

### Salvamento direto de atribuição

O contrato está alinhado. O frontend envia:

```text
p_assignment_id
p_user_id
p_org_unit_id
p_role_id
p_module_ids
p_active
p_valid_from
p_valid_until
p_justification
p_task_ids
```

A RPC normaliza IDs, rejeita tarefa inexistente ou inativa, rejeita tarefa que não pertença a um módulo selecionado, remove os módulos e tarefas anteriores e insere o novo conjunto. A tabela `municipal_assignment_tasks` possui chave primária composta por `assignment_id` e `task_id`, além de chave estrangeira para `municipal_module_tasks`.

A operação também grava `justification`, `granted_by`, vigência e estado ativo por tarefa. O acesso efetivo só agrega tarefas ativas, pertencentes ao módulo, e vigentes na data atual.

### Convite global — correção implantada

O frontend calcula e envia as tarefas selecionadas em `assignment_task_ids`. A versão 5 da Edge Function valida que o campo seja uma lista de strings e chama:

```text
municipal_governance_register_invited_assignment(
  p_auth_user_id,
  p_org_unit_id,
  p_role_id,
  p_module_ids,
  p_task_ids
)
```

Essa RPC valida que cada tarefa exista, esteja ativa e pertença a um módulo selecionado. Depois, cria a atribuição, grava módulos e tarefas em uma única operação e registra `task_ids` em `municipal_access_audit`. A RPC aceita execução somente por `service_role`.

**Classificação:** confirmado após a correção implantada. Não foi enviado convite real para teste de escrita.

### Convite por gestor e aprovação administrativa

O fluxo de gestor está restrito ao módulo `census` e grava uma linha em `municipal_user_invite_request_access`. A aprovação usa essa linha para criar a atribuição e o módulo. Também não há tarefa no modelo do pedido nem na RPC de aprovação.

**Classificação:** parcialmente confirmado para módulo, papel e unidade; não implementado para tarefas.

## Convite, aprovação e aceite

A Edge Function exige JWT, valida origem permitida, valida nome, e-mail e perfil, verifica o usuário autenticado e exige administrador no fluxo global. Ela usa `service_role` apenas no servidor para convidar por e-mail e finalizar o registro.

No fluxo global, a sequência é:

1. validar papel, unidade e módulos;
2. enviar convite Auth;
3. registrar o usuário em `usuarios` com `ativo = true` e `primeiro_acesso = true`;
4. registrar secretarias e módulos legados;
5. criar atribuição ativa e seus módulos;
6. registrar `INVITED_ASSIGNMENT_CREATE`.

A conta global fica ativa antes do aceite do e-mail. A RPC `municipal_governance_complete_first_access()` atualiza `primeiro_acesso = false`, preenche `convite_aceito_em` se ainda vazio e grava `senha_alterada_em` quando o usuário ativo conclui o primeiro acesso.

No fluxo por gestor, a conta fica inativa após a finalização do convite e permanece em `PENDING_ADMIN_APPROVAL`. A aprovação cria a atribuição e ativa a conta. A rejeição mantém a conta inativa.

**Conclusão:** o bloqueio por aprovação administrativa existe no fluxo por gestor. O bloqueio por aceite do e-mail não existe no fluxo global, porque o acesso é concedido antes da conclusão do primeiro acesso.

## Segurança, grants e RLS

As RPCs administrativas usam `SECURITY DEFINER`, fixam `search_path` e chamam `municipal_governance_is_admin()`. Essa função exige usuário autenticado, usuário municipal ativo, papel `GOVERNANCE_ADMIN`, unidade ativa, atribuição ativa e vigência atual.

Os grants observados foram:

- `anon`: sem execução nas RPCs administrativas;
- `authenticated`: execução nas RPCs administrativas chamadas pelo frontend;
- `service_role`: execução nas RPCs usadas pela Edge Function;
- a sobrecarga legada de `municipal_governance_save_assignment` sem `p_task_ids` não tem grant para `service_role`, mas tem grant para `authenticated`.

As tabelas de atribuição, módulos, tarefas e escopos têm RLS habilitado. Suas policies exigem `municipal_governance_is_admin()` para leitura ou escrita. `usuarios` restringe leitura e atualização ao próprio usuário ou administrador legado. As RPCs administrativas usam `SECURITY DEFINER` para consultar e escrever além dessas policies.

As chaves estrangeiras protegem a integridade de usuário, unidade, papel, módulo, tarefa e pedido de convite. Há constraints de vigência para atribuições e tarefas. A unicidade ativa de atribuições impede duplicidade do mesmo vínculo ativo conforme a definição da constraint encontrada.

## Município, tenant e isolamento

A autorização administrativa é resolvida por usuário, papel, unidade, estado e vigência. As tabelas centrais de Governança, como `municipal_user_assignments`, `municipal_assignment_tasks` e `municipal_access_audit`, não possuem uma coluna `municipality_id` ou `municipio_id` própria.

Existem tabelas de município e estruturas canônicas com isolamento por município, como `municipalities` e `auditoria_eventos`. Porém, as RPCs de Governança analisadas não filtram explicitamente por município. O isolamento observado depende do vínculo do usuário ao conjunto de unidades e atribuições do projeto.

**Classificação:** parcialmente confirmado. O contrato atual é coerente com um ambiente municipal único, mas não demonstra isolamento explícito por tenant nas tabelas da jornada.

## Auditoria

As escritas centrais emitem eventos em `municipal_access_audit`:

- `INVITE_REQUEST_CREATED`;
- `INVITE_REQUEST_SENT`;
- `INVITED_ASSIGNMENT_CREATE`;
- `INVITE_REQUEST_APPROVED`;
- `INVITE_REQUEST_REJECTED`;
- `ASSIGNMENT_SAVE`;
- `ASSIGNMENT_DELETE`;
- `USER_DEACTIVATE`;
- `USER_REACTIVATE`.

A tela usa corretamente a RPC `municipal_governance_list_audit()` e interpreta os campos `action`, `created_at`, ator, alvo, atribuição e `details`.

Há, porém, três estruturas distintas de auditoria no banco: `municipal_access_audit`, `municipal_audit_events` e `auditoria_eventos`. As RPCs da jornada analisadas escrevem em `municipal_access_audit`. Não foi localizada uma ponte que replique esses eventos para `auditoria_eventos`, que possui trilha canônica com `registro_anterior`, `registro_novo`, `campos_alterados`, hash e município.

A comparação antes/depois exibida pelo frontend só funcionará quando esses dados forem devolvidos em `details` ou por outra fonte. A RPC de listagem atual retorna `details`, mas os eventos mostrados nas definições analisadas registram principalmente o estado novo e os IDs selecionados.

**Classificação:** confirmado para a trilha específica de Governança; parcialmente confirmado para auditoria canônica institucional e comparação completa antes/depois.

## Catálogo real de módulos e tarefas

A consulta ao catálogo encontrou 46 tarefas ativas no módulo `biblioteca`, Gestão da Biblioteca Municipal. Os demais módulos retornaram zero tarefas ativas no catálogo atual.

O frontend chama explicitamente `municipal_governance_list_task_catalog` com `p_module_id = 'biblioteca'`, o que corresponde ao estado atual do banco. A lista de módulos, contudo, continua retornando outros módulos ativos ou em preparação, conforme o contrato da tabela `municipal_modules`.

**Classificação:** confirmado para o catálogo de tarefas da Biblioteca; o backend não restringe globalmente a lista de módulos a apenas Biblioteca.

## Concorrência, idempotência e erros

A revisão de pedido usa `FOR UPDATE` no convite e nas linhas de acesso. O salvamento de atribuição bloqueia o usuário ou a atribuição e substitui módulos e tarefas dentro da mesma função. As constraints de chave primária impedem duplicidade nas tabelas de relacionamento.

A Edge Function trata falhas de envio e falhas de finalização. No fluxo por gestor, uma falha pode marcar o pedido como `FAILED` e manter a conta bloqueada. No fluxo global, se o convite Auth for enviado e o registro falhar, a função retorna HTTP 202 e informa que o cadastro ficou pendente.

Não foi executado teste concorrente ou teste de idempotência por envolver chamadas de escrita. A análise estática mostra locks e constraints, mas não confirma o comportamento sob duas requisições simultâneas em produção.

## Itens não localizados ou ainda pendentes

- Persistência de `assignment_task_ids` no convite global: corrigida na RPC de cinco parâmetros e na Edge Function versão 5.
- Persistência de tarefas no convite por gestor: não localizada no modelo do pedido ou na aprovação.
- Propagação automática de `municipal_access_audit` para `auditoria_eventos`: não localizada.
- Teste direto de aprovação, rejeição, aceite, expiração, concorrência e reenvio: pendente, pois exigiria escrita remota ou uma base de teste.
- Garantia explícita de isolamento por `municipality_id` nas tabelas da jornada: não demonstrada pelas definições consultadas.
- Grant e contrato de qualquer RPC que associe tarefas durante o convite: não localizado, porque essa operação não existe na assinatura implantada.

## Decisão para o frontend atual

O frontend pode continuar usando o salvamento direto de atribuições, a listagem de acesso efetivo e a auditoria específica de Governança. O fluxo de convite global agora valida e persiste as tarefas recebidas em `assignment_task_ids`.

A correção de backend para o convite global foi aplicada. O fluxo de aprovação por gestor ainda não possui tarefas no modelo do pedido. Também permanece pendente um teste ponta a ponta com convite real ou ambiente de teste.

## Fontes consultadas

- Projeto Supabase `qgkjnzcqjhhqdgxmvtew`, estado `ACTIVE_HEALTHY`.
- Migrations listadas pelo Supabase, com destaque para `governance_task_catalog`, `governance_save_assignment_tasks`, `governance_save_assignment_signature_fix`, `governance_save_assignment_legacy_preserve_tasks` e `governance_effective_access_tasks`.
- Definições PostgreSQL das RPCs de Governança e de convite.
- Código implantado da Edge Function `invite-municipal-user`, versão 4.
- Metadados PostgreSQL de grants, RLS, policies, constraints e triggers.
- Código do frontend em `client/src/components/GovernanceModule.tsx`.
