# G03 · L08 · Conta sem atribuição

## Fluxo e autorização

1. Hall/caixa de comando da Governança → intenção de criação. A identificação usa o mesmo diretório autorizado, sem selecionar homônimos. A ausência só é confirmada em consulta completa por e-mail exato.
2. Na forma de criação, se o RPC `municipal_governance_account_only_supported()` confirmar capacidade, o administrador escolhe **somente conta, sem atribuição de acesso** ou **conta com atribuição inicial**. A primeira escolha limpa papel, unidade operacional, módulos, jornadas e autorização anterior. Um pedido isolado na linguagem pode sugerir a forma, nunca autorizar a gravação. A segunda mantém o percurso legado. A ausência/erro do RPC deixa a primeira forma indisponível; pedido especificamente isolado nunca é convertido em criação conjunta.
3. Nome, forma de credencial (convite/senha provisória) e justificativa. Não há papel temporário, secretaria padrão, módulo fictício ou unidade operacional atribuída. Revisão exige caixa de consentimento vinculada ao resumo vigente e clique de confirmação. Alteração, pausa, cancelamento, troca de conta ou perda de resposta invalida a revisão. No serviço legado G53, “autorizo só o convite” desmarca a autorização conjunta e mantém tudo sem gravação. No contrato novo G53, a mesma frase muda a proposta para conta isolada, volta à revisão de dados, exige novo consentimento e novo clique. Nenhum efeito antes disso.
4. Edge confirma sessão Auth e administrador no servidor e usa contexto municipal do ator. A requisição `assignment_mode: ACCOUNT_ONLY` exige listas vazias, papel e unidade vazios e perfil institucional `ADMINISTRATIVO` (classificação de cadastro, sem papel operacional). A reserva e finalização são separadas do fluxo legado. O perfil legado originado pelo gatilho Auth não é elevado pela operação.
5. Gatilho Auth vigente cria a linha institucional pendente. A finalização atualiza exclusivamente essa identidade reservada e registra um vínculo **de pertencimento ao município** (`governance_member`), necessário para localizar a conta administrativamente no escopo municipal e aplicar as fronteiras legadas. Este vínculo NÃO é atribuição funcional. A transação exige zero atribuições, zero módulos legados, zero secretarias legadas, nenhum papel municipal anterior e nenhum vínculo municipal adicional. Sem tarefa, unidade operacional ou disponibilidade concedida. Auditoria registra USER_PROVISIONED (assignment_id nulo, flag account_only, autor, motivo, horário), sem senha/link/token. O resultado não declara entrega de e-mail.
6. Primeiro acesso usa o fluxo preexistente `governance-first-access`: dados e nova senha, invalidar sessão anterior e nova sessão. O contexto retornado sem atribuições permanece `pending-assignment`; o Hall mostra **Aguardando liberação de módulos**, com “Verificar meu acesso”/“Sair”. A nova conta não ganha rotas operacionais. Depois o administrador seleciona a identidade existente e cria uma atribuição pelo RPC guardado G01; não cria outra conta nem envia convite adicional.
7. Recuperação reutiliza a reserva original e nunca muda o efeito. Se a autorização anterior deixou dúvida sobre o resultado, a UI consulta antes de repetir; a unicidade de e-mail na reserva compartilhada impede duplicação entre criação isolada e criação conjunta.

## Mapa de contratos

| Operação | Frontend | Endpoint | Guarda e estado |
|---|---|---|---|
| Descobrir capacidade | service.loadSnapshot | public.municipal_governance_account_only_supported() | EXECUTE apenas authenticated; verifica administrador; nenhuma gravação |
| Preparar criação | AdminJourney / service.checkDraft | consulta diretório, catálogo/contexto | conta ausente, justificativa, resumo sem atribuição; sem efeito |
| Criar identidade | service.createAccount | invite-municipal-user com assignment_mode ACCOUNT_ONLY | admin autenticado + contexto municipal; valida forma e campos no servidor antes do Auth |
| Reserva | Edge | public.municipal_governance_prepare_account_only_service(uuid,uuid,uuid,text,text,text,text) | service_role somente, helper privado SECURITY DEFINER com guarda de ator, e-mail exclusivo e justificativa |
| Finalizar | Edge | public.municipal_governance_finalize_account_only_service(uuid,uuid) | service_role somente, helper privado valida reserva, identidade Auth, linha pendente, pré/pós-condições, RLS existente e auditoria |
| Recuperar falha | fila já existente | private governance_recover_provision (bridge original) | revalida admin, município, prazo e forma persistida; conta isolada retorna CONTA_RECUPERADA |
| Primeiro acesso | GovernanceFirstAccess | governance-first-access | estado pendente + reserva de sessão, senha definitiva; sem novas permissões |
| Inspecionar espera | Home + GovernancePendingAssignment | municipal_governance_get_my_context | sessão verificada, onboarding completo, arrays vazios, contexto pending-assignment |
| Atribuição posterior | AdminJourney | municipal_governance_mia_save_assignment | nova revisão explícita, identidade existente, fingerprint, autorização e auditoria G01 |

## SQL e ordem de publicação (somente Codex, após revisão)

Migration incremental: `20261226222008_mia_account_only.sql`, após G01 e demais migrations G03. A alteração em `app_private.governance_provision_requests` acrescenta account_only/reason e permite papel/unidade nulos exclusivamente na nova forma por CHECK. Não reescreve reservas antigas. A função privada conjunta histórica recebe somente guarda adicional contra reserva isolada; o corpo restante é reproduzido da migration 20261225113739. A recuperação estende a função de 20261225113746. Os bridges novos são SQL-standard SECURITY INVOKER, exatamente como a migration 20261225122259; nenhum USAGE amplo novo em app_private. Não adicionar service_role ao navegador.

Ordem: primeiro migration e conferência de grants e tabelas, depois Edge invite-municipal-user, depois frontend. Frontend antigo e Edge antiga continuam usando o caminho conjunto após migration. Se frontend novo for publicado antes da Edge, conta isolada é rejeitada pela exigência de papel/unidade do contrato antigo, sem concessões; não anunciar a capacidade como homologada nesse estado. Reversão operacional segura: voltar Edge e frontend anteriores (ocultam a opção), manter migration e dados criados; não apagar tabela/reservas/identidades, nem restaurar NOT NULL em colunas com reservas isoladas. Para conservar a recuperação de reservas isoladas pendentes, manter o SQL incremental. Qualquer atualização da função conjunta deve respeitar alterações independentes posteriores à base.

Pré-requisitos conhecidos: gatilho real de Auth cria public.usuarios com perfil_municipal nulo e primeiro acesso pendente; tabelas legadas municipal_user_modules / municipal_user_secretariats e vinculos_acesso_municipais; fronteiras governança_managed_identity, identity_ready e módulos explícitos de 20261225113810 e correções posteriores. Não reconstruir o gatilho de produção por hipótese. A L08 nova não chama a função histórica ausente `register_invited_user`, mas o caminho conjunto legado e sua recuperação continuam dependendo do contrato implantado. A fixture PGlite usa linha Auth sintética e projeção de contexto simplificada; a ausência de privilégios reais precisa ser auditada pela homologação de Auth/Postgres real (incluindo acesso legado, compras, biblioteca, ACS, storage e RPCs).

## Testes e acompanhamentos

- `client/src/mia/governance/accountOnly.test.ts`: 12 testes de validação, versão do contrato, consentimento associado ao resumo, cartão de espera.
- `scripts/g03/account-only-db.mjs`: 8 cenários SQL/Edge VM com Auth/e-mail emulados. L08-01 convite, zero atribuições, primeiro acesso, sessão nova, sem acesso, liberação posterior; L08-02 dados/mistura inválidos; L08-03 autorização/roles; L08-04 ausência de efeito de consulta (cancelamento real no navegador); L08-05 falha após Auth + recuperação sem segundo envio; L08-06 concorrência sintética (não conexões PG17 distintas); L08-07 provisória sem exposição; L08-08 reserva partilhada com caminho conjunto. Nenhum acesso a Supabase ativo.
- `scripts/g03/account-only-browser.mjs`: sete cenários L08 e G53-G03, executáveis por dispositivo. Browser testa as componentes reais com backend SQL e sessão/e-mail fixture (a tela pós-login isolada usa o componente e predicado exatos do Home; login real não é simulado como homologação real). G53 original continua na bateria G01/G02 com setup sem suporte.
- Flag setup({accountOnly:true}) aplica migration nova ao fixture e habilita capacidade. O fixture default não aplica L08, preservando os casos históricos do contrato legado.
- Protocolo local: sempre fornecer endpoint loopback sintético, usar guard Node existente G02 e bloqueio browser externo. Exemplo:
```sh
VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_PUBLISHABLE_KEY=synthetic-account \
  node --import ./scripts/g02/local-only-guard.mjs scripts/g03/account-only-db.mjs
VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_PUBLISHABLE_KEY=synthetic-account \
  G03_VIEWPORT=1440x900 G03_ACCOUNT_OUT=../g03-l08-desktop \
  node --import ./scripts/g02/local-only-guard.mjs scripts/g03/account-only-browser.mjs
```
Repetir em 768x1024 e 390x844 com a mesma versão lacrada. Informar CHROMIUM_PATH caso o wrapper do sistema esteja incompleto.

Nenhum teste envia credencial, convite ou dado ao ambiente ativo. Não interpretar aceite da Edge como entrega comprovada. O Renan deverá homologar no ambiente autorizado após auditoria e publicação do Codex, sem trabalhar com identidades reais.

### Validação exploratória L08 (antes do lacre global)
- Unitários: 12/12, executados com guard Node e endpoint loopback.
- Banco/Edge: 8/8 em PGlite com Auth/e-mail sintéticos. L08-04 foi apenas controle de consulta/pré-efeito no banco; o ato de cancelar foi exercitado na UI.
- Chromium 131 desktop 1440×900: 8/8 (sete L08 + G53-G03) em corrida exploratória. Nove capturas, incluindo a tela de espera. A primeira tentativa nem iniciou o navegador devido ao wrapper de sistema sem binário; instalação local gratuita de @sparticuz/chromium@131.0.1 forneceu o executável de teste. Não contabilizar a primeira tentativa como cenário aprovado.
- A matriz por três dispositivos deve ser reexecutada após lacrar a candidata global G03. Não contabilizar a corrida exploratória como evidência de regressão da versão final.
