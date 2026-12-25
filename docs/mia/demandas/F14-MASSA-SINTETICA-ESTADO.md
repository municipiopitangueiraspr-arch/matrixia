# Estado da massa sintética F1.4 — validação autenticada (2026-12-25)

NÃO registrar senhas neste arquivo nem no repositório. Senhas sintéticas ficam somente em `/tmp/f14-credentials-private.json` (fora do repo, modo 600). A credencial fornecida pelo usuário autenticou como administrador geral (usuário municipal 21) — senha não repetida aqui.

Projeto Supabase: `qgkjnzcqjhhqdgxmvtew`, URL `https://qgkjnzcqjhhqdgxmvtew.supabase.co`, chave publishable pública do app.

## Massa criada por fluxos oficiais (sem SQL direto de escrita, sem usuários Auth por SQL)

Atribuição do fixture 46 (UNIT_MANAGER) atualizada via `municipal_governance_save_assignment` incluindo o módulo `census`. Três usuários sintéticos provisionados pela Edge Function oficial `invite-municipal-user` (TEMPORARIA) com primeiro acesso via `governance-first-access`: gestor municipal 80 (UNIT_MANAGER), ACS municipal 81 e operador municipal 82 (HEALTH_PROFESSIONAL). Serviços publicados como gestor via `health_service_save_v3`: ODONTO `c69cd995-97f4-45d6-baba-d99314130203` revisão 1 e CLINICA_GERAL_F14 `7396ac27-fa22-4db0-ac8d-fe0d06180f22` revisão 1, equipe sintética `d2e84b54-3b0f-4c70-89ef-1b990aa54501`, aceite AVALIACAO. Profissionais/atribuições ACS (microárea M-01 `5dc5675f-d012-4caa-bae4-91c2dcff9ef2`, assignment `04768ce5-2a35-4ad2-8a70-df61fa5691d4`) e operador (assignment `5c7c3f11-3151-434d-868b-953e9978f525`).

Cartografia sintética mínima importada via `territorio_admin_comando` (manifesto hash `c4434d76addbc839855c9a5cafed6d2b0bf5cd9f954186901f6992d4458af8a2`, parser 1.1.0): lote `1cac53ae-7986-4eee-83de-4375a3699ac3`, edificação `0871f148-4a09-4e7a-8d60-a08396c827df`, versão territorial publicada `dc274cbb-35c3-41ee-9ae1-8e159ca6f0e9` (CRS 4326). Lote vinculado à M-01 via `health_review_lot_area`. Uso da edificação classificado via `REVISAR_USO_EDIFICACAO` (DOMICILIO/OCUPADA, versão 1), após o que `health_acs_field_map` passou a retornar a edificação como `RESIDENCIAL_POTENCIAL` — esse era o bloqueio anterior de `health_acs_start_draft` (“Edificação indisponível para cadastro nesta área.”).

## Cadastro ACS e demandas (evidência autenticada, 2026-12-25)

Como ACS 81, pelos RPCs oficiais e com conferência a cada passo: `health_acs_start_draft` → `health_acs_answer_draft` (payload correto `{p_id,p_expected,p_operation,p_key,p_answer}`) → `health_acs_commit_household` gerou domicílio `08d9dab7-325e-4d97-beaf-2720ddb49693` (EFETIVADO); `health_acs_open_family_person` fluxo FAMILIA → `health_acs_commit_family_person` gerou família `c78958ae-ec19-4422-a985-02ce8cc66b7f`; fluxo PESSOA sem documento ficou `REVISAO_PENDENTE` (sem inventar CPF) e foi aprovado como provisório pelo gestor via `health_acs_manager_identity_reviews` + `health_acs_decide_identity` (RESOLVIDA), resultando na pessoa sintética `54d85b45-28c6-4419-9943-bb2fa37d0090`, membro responsável da família.

Demanda odontológica: `health_acs_create_demand` (operação idempotente) criou `f8bb33d3-c07c-4ed4-af66-c2c114ec5b46`, status ENVIADA, versão 1; a repetição com a mesma operação devolveu o mesmo ID (duplo toque/resposta perdida sem duplicar). O mesmo ID apareceu em `health_demands_list` do solicitante (ACS, inbox=false, `last_action=ENVIAR`, evento inicial) e da caixa do destinatário autorizado (operador 82, inbox=true), e `health_demand_history` retornou o evento inicial ENVIAR nas duas perspectivas. Segunda opção conferida: demanda CLINICA_GERAL_F14 `e73bb9a7-23e7-4229-b356-c518f0dc65a2` criada pelo mesmo fluxo, visível nas duas perspectivas com evento inicial — a jornada não é exclusiva da odontologia.

Negativos comprovados no servidor: operador sem jornada ACS tentando criar para a pessoa retornou 403 “Nenhuma jornada ACS autorizada.”; ACS com pessoa aleatória retornou 403 “Sujeito indisponível.”; histórico de ID aleatório e histórico pelo gestor retornaram 403 “Solicitação indisponível.”; caixa vazia para o criador e para o gestor (sem papel de destino) retornou lista vazia. Interrupção/retomada de rascunho e “voltar à visita” seguem cobertos pelos testes locais da jornada (não reprovados aqui); a retomada autenticada de rascunho ACS de campo não foi exercitada nesta sessão — ver PROGRESSO.md.

## Arquivo privado local

`/tmp/f14-credentials-private.json` contém senhas sintéticas e IDs operacionais (inclui `f14_progress` com domicílio/família/pessoa/demandas). Não copiar para o repositório nem imprimir senhas. Fase 2 não iniciada; laboratório da MIA não alterado.
