# D02 — Jornadas administrativas da Governança

Base: main D01 (0ad75d3325211a866250563037d28990387f9f0e), Prefeitura Única brxwdbksdcqadogjlzsj.

## Contrato
As 19 jornadas administrativas são definições fixas em código, devolvidas por `pu-governanca/context` apenas para o administrador ativo, não provisório, com competência verificada no banco. Não são ofertas atribuíveis no G03. As operações de cada jornada continuam no serviço original, que confirma a identidade e a competência a cada chamada. Não há autoatribuição, novo papel, nova permissão, migração, tabela paralela, SQL arbitrário, nova fonte de dados nem alteração no mecanismo de autenticação.

| Área | Jornadas | Persistência existente |
|---|---|---|
| Usuários | Cadastrar, retomar, editar, redefinir senha, desativar/reativar, atribuir vínculo/papel, transferir, retirar vínculo, conferir origem, histórico | account, enrollment, password_reset, placement, account_origin, placement_history, mia_scope, mia_profile, event |
| Estrutura | Criar secretaria, departamento e unidade; editar; desativar/reativar; histórico; servidores vinculados | municipal_secretariats, municipal_departments, municipal_service_units, event |
| Mapa | Importar DXF; compartilhar/retirar camada | territory_map_versions, drawing, layer, visibility, event |

A gestão de versões, disponibilização institucional e atribuição de jornadas de outros módulos segue no G03 já publicado. Secretários não recebem o catálogo administrativo, mantendo a atribuição de atividades somente na sua competência. O catálogo administrativo não precisa ser publicado individualmente nem concedido a cada administrador.

## Interface
Na Governança, tanto na entrada quanto na aba Jornadas, os grupos aparecem com instruções e atalhos para os fluxos reais existentes. Na mesa MIA, busca por título/sinônimos; quatro tarefas frequentes são destacadas. A escolha é revalidada no servidor antes de navegar. Os demais formulários e confirmações permanecem os mesmos: não executar mutações ao selecionar uma jornada.

## Validação
- 7 scripts de backend em banco PGlite descartável, incluindo novo catálogo, cinco perfis de teste, conta provisória/inativa, handler HTTP com identidade sintética, persistência e auditoria, estrutura e DXF sintético. O provedor de Auth foi simulado; nenhum acesso a contas reais.
- 17 verificações do frontend (npm test), incluindo as 19 rotas, revalidação de catálogo, perda de contexto, busca MIA e ausência de mutação durante navegação. TypeScript e build aprovados.
- Edge pu-governanca v6 publicada, código recebido do Supabase idêntico ao desenvolvido, verify_jwt=true, requisição comum sem autenticação retornou 401.
- Nenhuma migration ou registro real alterado. DXF original não lido nem modificado.
- Homologação autenticada no ambiente ativo com credenciais fictícias ainda precisa ser realizada; a prova acima usa identidades/provedor de teste e não representa login real do Supabase. M01 versionamento avançado mantém escopo separado; D02 reutiliza o mapa disponível.
