# `invite-municipal-user` — proveniência e contrato local

## Proveniência

A fonte local foi reconstruída, em 14/12/2026, a partir do código integral da versão 6 ativa no projeto Supabase `qgkjnzcqjhhqdgxmvtew`, recuperado por consulta somente de leitura. SHA-256 da fonte publicada antes das alterações locais:

```text
9b65d193c33936614b39164b320eec361f9bdb53ff64cb913810acb4e10cf1fd
```

A versão publicada exige JWT (`verify_jwt=true`). A fonte local contém a mesma alteração coordenada publicada na versão 8: resolução de contexto municipal do ator autenticado no fluxo global e envio de `actor_user_id`/`municipality_id` resolvidos pelo servidor à assinatura ampliada da RPC de registro da atribuição. Na versão 9, publicada em 22/12/2026, foi acrescentada somente a origem exata `http://localhost:4000` à allowlist CORS; o código de autenticação e autorização não foi alterado.

## Segurança e entrada

A configuração versionada em `supabase/config.toml` mantém `verify_jwt = true`. A função também exige um bearer token, valida a sessão com `auth.getUser(token)` e consulta `municipal_governance_is_admin()` no cliente vinculado ao token. A solicitação não aceita senha nem município fornecido pelo navegador. A chave `service_role` é usada somente dentro da Edge Function para as operações administrativas já autorizadas.

A entrada usa `nome`, `email`, `perfil_municipal`, `role_id`, `org_unit_id`, `module_ids`, `assignment_module_ids`, `assignment_task_ids`, `secretariat_ids` e `request_type`. No fluxo delegado (`health_manager_invite`, `module_manager_invite` ou `delegated_manager_invite`), `assignment_module_ids` (ou, por compatibilidade, `module_ids`) e `assignment_task_ids` são transmitidos à RPC de preparação multi-módulo. Chamadas antigas de Saúde sem módulos continuam usando `census`. No fluxo global, a função valida a tarefa pelo contrato da RPC e registra os IDs selecionados junto com a atribuição.

## Dependências locais

O fluxo global depende de `municipal_governance_get_audit_context()`, que exige Admin autenticado e resolve no servidor um vínculo municipal ativo único, e da assinatura service-role de `municipal_governance_register_invited_assignment(uuid,text,text,text[],text[],uuid,uuid)`. A migration correspondente está no repositório, mas depende do baseline institucional não integralmente versionado neste clone.

A migration `20261216134154_governance_delegated_invites_multi_module.sql` foi aplicada no projeto `qgkjnzcqjhhqdgxmvtew`. Ela mantém as assinaturas legadas de quatro e cinco argumentos e adiciona a assinatura de seis argumentos `(nome, email, role_id, org_unit_id, module_ids, task_ids)`, com autorização server-side por módulo, papel, unidade e tarefa.

## Compatibilidade durante a implantação

A Edge Function publicada está na versão 9, com `verify_jwt=true`, e usa a nova RPC somente no fluxo delegado. A migration foi aplicada antes do deploy para evitar incompatibilidade de contrato. A aprovação continua sendo transacional/idempotente nas RPCs existentes e cria as atribuições correspondentes a todas as linhas de acesso do pedido.

## Auditoria canônica e E2E

A migration `20261216193000_fix_governance_audit_operation.sql` corrige a compatibilidade entre as ações de domínio de `municipal_access_audit` (por exemplo, `INVITED_ASSIGNMENT_CREATE`) e a coluna canônica `auditoria_eventos.operacao`, que aceita somente `INSERT`, `UPDATE` e `DELETE`. A ação original permanece em `metadados.action`, acompanhada de `metadados.canonical_operation`, e o encadeamento de hash continua sendo produzido pela tabela canônica; nenhum trigger de auditoria é desabilitado.

Na primeira execução E2E global, o registro da atribuição foi desfeito por essa incompatibilidade e a Edge Function retornou `202` com `registration_pending=true`. Após a correção, novas tentativas chegaram à etapa de envio, mas o projeto Supabase de testes respondeu `email rate limit exceeded` antes de criar o usuário. O teste deve ser retomado quando a janela do provedor de e-mail for liberada.
