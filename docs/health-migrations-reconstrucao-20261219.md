# Reconstrução das migrations remotas de Saúde — 2026-12-19

As três migrations abaixo foram recuperadas no repositório como **reconstruções equivalentes** a partir de inspeção somente leitura do schema remoto do projeto Supabase `qgkjnzcqjhhqdgxmvtew`:

- `20261219150950_health_secretary_health_catalog_access`
- `20261219151325_health_microarea_audit_read_scope`
- `20261219152230_health_foundation_rls_privilege_hardening`

O histórico remoto forneceu os identificadores e nomes das migrations, mas não o SQL original. Portanto, os arquivos não devem ser tratados como cópias do conteúdo original.

## Evidências usadas

A reconstrução foi baseada em definições observáveis de `pg_policies`, `pg_class`, `pg_trigger`, `pg_proc`, `information_schema` e ACLs das tabelas. Entre os fatos confirmados estavam:

- `modulos_acoes_catalogo` com RLS ativo, leitura concedida a `authenticated` e policy `modulos_acoes_catalogo_read_active_modules`, condicionada à existência de módulo ativo em `modulos_sistema`;
- `municipal_audit_events_read` permitindo administradores de governança, usuários com `HEALTH_MANAGER` e gestores territoriais somente quando `entity_type = 'health_microareas'`;
- `health_foundation_validate_scope()` como função `SECURITY DEFINER`, com validações de município, estabelecimento, equipe, microárea e vínculo entre `census_acs` e profissional institucional;
- triggers `health_teams_validate_scope`, `health_microareas_validate_scope`, `health_professional_assignments_validate_scope` e `census_acs_validate_professional`;
- RLS, policies e ACLs observados nas cinco tabelas de Saúde: estabelecimentos, equipes, microáreas, profissionais e vínculos profissionais.

## Limitações

Não foi possível provar, apenas pelo estado final do banco, quais comandos pertenciam exclusivamente a cada migration quando objetos foram criados ou alterados em etapas anteriores. A terceira migration, por isso, declara o estado final confirmado de RLS, policies, privilégios, função e triggers diretamente relacionados ao hardening, de forma idempotente.

Nenhum DDL foi aplicado remotamente durante esta recuperação. As migrations reconstruídas não devem ser reaplicadas no projeto remoto, pois os respectivos identificadores já constam como aplicados.
