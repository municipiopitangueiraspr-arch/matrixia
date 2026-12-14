# `invite-municipal-user` — proveniência e contrato local

## Proveniência

A fonte local foi reconstruída, em 14/12/2026, a partir do código integral da versão 6 ativa no projeto Supabase `qgkjnzcqjhhqdgxmvtew`, recuperado por consulta somente de leitura. SHA-256 da fonte publicada antes das alterações locais:

```text
9b65d193c33936614b39164b320eec361f9bdb53ff64cb913810acb4e10cf1fd
```

A versão ativa observada exige JWT (`verify_jwt=true`). A cópia neste diretório **não é byte a byte igual** à versão implantada e ainda não foi implantada. As alterações locais acrescentam a resolução de contexto municipal do ator autenticado no fluxo global e enviam `actor_user_id`/`municipality_id` resolvidos pelo servidor à assinatura ampliada da RPC de registro da atribuição.

## Segurança e entrada

A configuração versionada em `supabase/config.toml` mantém `verify_jwt = true`. A função também exige um bearer token, valida a sessão com `auth.getUser(token)` e consulta `municipal_governance_is_admin()` no cliente vinculado ao token. A solicitação não aceita senha nem município fornecido pelo navegador. A chave `service_role` é usada somente dentro da Edge Function para as operações administrativas já autorizadas.

A entrada usa `nome`, `email`, `perfil_municipal`, `role_id`, `org_unit_id`, `module_ids`, `assignment_module_ids`, `assignment_task_ids`, `secretariat_ids` e `request_type`. No fluxo de gestor, `assignment_task_ids` é transmitido à RPC de preparação. No fluxo global, a função valida a tarefa pelo contrato da RPC e registra os IDs selecionados junto com a atribuição.

## Dependências locais

O fluxo global depende de `municipal_governance_get_audit_context()`, que exige Admin autenticado e resolve no servidor um vínculo municipal ativo único, e da assinatura service-role de `municipal_governance_register_invited_assignment(uuid,text,text,text[],text[],uuid,uuid)`. A migration correspondente está no repositório, mas depende do baseline institucional não integralmente versionado neste clone.

O banco remoto não foi alterado. Antes de qualquer deploy, é necessário aplicar e validar a migration no ambiente autorizado, confirmar que o contexto municipal único está configurado para o usuário de teste e revisar a decisão de produto ainda pendente sobre o momento de concessão em relação ao aceite. Não publicar esta fonte isoladamente, pois ela depende da nova assinatura SQL.

## Compatibilidade durante a implantação

A Edge Function v6 publicada chama o overload de cinco argumentos de `municipal_governance_register_invited_assignment`, cujo `actor_user_id` é `NULL`. A migration adiciona uma assinatura nova, mas preserva os overloads antigos; com o redirecionamento de auditoria ativo, os antigos falham fechadamente porque não fornecem ator municipal confiável. Portanto, **não aplicar a migration enquanto a Edge v6 antiga estiver atendendo convites**. Uma futura implantação exige janela coordenada (ou desenho compatível em fase intermediária): migration e nova Edge Function devem entrar sem que o fluxo antigo permaneça em uso. A ordem exata e o plano de reversão ainda precisam ser definidos antes de autorizar qualquer operação remota.
