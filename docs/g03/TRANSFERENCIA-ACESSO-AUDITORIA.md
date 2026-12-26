# G03 · Percurso integrado de transferência, acesso e auditoria

## Contrato funcional e rastreabilidade

- **Transferência:** no Hall da MIA, por exemplo “Transfira Maria da Educação para a Saúde”. A identificação fornecida pela interpretação é só uma pista. A MIA consulta o diretório existente, apresenta as pessoas (distingue homônimos pelo e-mail), obriga a seleção de um vínculo vigente e pergunta qual o destino, papel, módulos, jornadas, áreas adicionais e vigência/motivo. Nenhum valor de origem é copiado automaticamente para o destino. O resumo mostra o vínculo que termina, os independentes preservados, as permissões novas e as duas vigências. Pode voltar e alterar; o token de revisão muda. A única gravação é o clique de confirmação da revisão vigente.
- **Segurança:** o caminho é administrativo; a sessão, papel e município são revalidados antes de cada RPC, inclusive após a trava administrativa. A transação compara o estado completo dos vínculos, módulos, concessões (incluindo validade) e escopos; trava os vínculos e verifica catálogo/papel/unidade. Reutiliza a rotina de criação de vínculo existente, a rotina de encerramento existente para transferência imediata e a rotina L05 de escopos explicitamente escolhidos. Falha de qualquer operação reverte toda a transação, sem falsa conclusão. A transferência prospectiva reduz, nunca estende, a validade da origem até a véspera do início do destino. Não remove pessoas nem vínculos independentes; papéis de recuperação administrativa não são transferidos implicitamente. Uma nova lotação, diferente de concessões de Governança, continua condição do ACS. Ausência de jornada efetiva é informada sem inventar área/equipe/microárea.
- **Perda de resposta/repetição:** trava do botão enquanto a chamada estiver em andamento e revisão invalidada ao interromper. Segunda chamada com o estado antigo é rejeitada pela RPC. Reconciliar apenas consulta o estado, compara a origem encerrada/restrita e um único vínculo novo, e informa se corresponde ao resumo, sem reexecutar. A consulta não prova a autoria da operação: conferir auditoria. Se os estados mudam, novo fluxo de revisão é necessário. Não persiste informações ou rascunhos em armazenamento do navegador.
- **Acessos:** “Quem tem acesso à Saúde?” abre consulta por secretaria/unidade (inclui descendentes) e/ou módulo. Pagina apenas os resultados do servidor depois do filtro (25 por página). Reutiliza a projeção de acesso efetivo, com regras reais de ACS; mostra explicitamente que administradores globais podem ter acesso administrativo aos módulos disponíveis sem vínculo explícito no setor e que a relação não equivale a autorização clínica. Não consulta saúde fora de sua autorização.
- **Auditoria:** “O que alterei esta semana?” consulta de segunda a domingo na zona America/Sao_Paulo, com filtro inicial somente autor atual, datas editáveis (máx. 31 dias), busca por pessoa/atividade e paginação no servidor. Inclui eventos de auditoria governamental canônicos e legados compatíveis; filtros do município e ator no servidor; não envia o JSON bruto de auditoria, chaves técnicas ou segredos ao componente. O evento de transferência guarda motivo, autor, alvo, origem, destino, datas e estado antes/depois em auditoria existente. Atribuição, alterações de escopo e encerramento também usam seus eventos anteriores.

## Inventário

| Jornada/estado | Componente e serviço | Contratos/estado | Permissão e auditoria |
|---|---|---|---|
| Transferência / identidade | G03TransferJourney.tsx; g03TransferService.ts | municipal_governance_list_users_v2 + municipal_governance_mia_transfer_snapshot | Admin + município inequívoco; somente leitura |
| Revisão | mesmos; prepareTransfer | snapshot completo; municipal_governance_validate_assignment; lista de destinos L05; versão precisa de toda a revisão | Admin; nenhuma gravação |
| Confirmação | commitTransfer | municipal_governance_mia_transfer; municipal_governance_save_assignment; L05 municipal_governance_mia_scope_context/save_scopes; municipal_governance_delete_assignment; tabelas municipal_user_assignments, municipal_assignment_modules/tasks/scopes | Admin; bloqueio administrativo; ASSIGNMENT_SAVE + alterações de escopo + ASSIGNMENT_END (imediata) + ASSIGNMENT_TRANSFER antes/depois |
| Validação pós-operacional | service.loadEffective / reconcileTransfer | municipal_governance_list_effective_access / snapshot | Admin; somente leitura |
| Listagem acessos | ReadJourney, loadAccessCatalog/loadAccessPage | municipal_governance_mia_access_page + list_effective_access | Admin; filtragem por unidade/módulo e páginas |
| Auditoria | ReadJourney, loadAuditPage | municipal_governance_mia_audit_page; municipal_access_audit + auditoria_eventos | Admin; intervalo local, filtro autor, município e páginas |

Todos os contratos G03 estão na migration incremental 20261226222005_g03_transfer_access_audit.sql, dependente da 20261226222004_mia_governance_delegation_scopes.sql e das versões históricas presentes de save_assignment (20261225122254...), delete_assignment (mesma), lock administrativo, projeção efetiva (20261225114156...), admin_target (20261225114151...). Novos RPCs SECURITY DEFINER com search_path fixo, EXECUTE somente authenticated, negados explicitamente anon, public e service_role. Não se abre app_private nem se altera RLS/grants históricos. Nenhuma dependência de chave administrativa no navegador. Se RPC estiver ausente por ordem de publicação, mostrar indisponibilidade; não usar gravação legada desprotegida como fallback.

Os escopos de organização, secretaria e módulo usam os contratos L05. Equipes, microáreas e estrutura operacional de Saúde não podem ser atribuídas por meio destes escopos genéricos: a confirmação de ACS é o acesso efetivo real. Uma transferência sem restrição de escopo adicional tem revisão explícita; não altera a autorização de território. Um vínculo existente sobreposto no destino exige revisão específica sem misturar as concessões.

## Testes executáveis

Com dependências já instaladas, **sempre** usar credenciais sintéticas e endpoint loopback, sem publicar nada:

```bash
export VITE_SUPABASE_URL=http://127.0.0.1:9
export VITE_SUPABASE_PUBLISHABLE_KEY=synthetic-local
node --import ./scripts/g02/local-only-guard.mjs scripts/g03/transfer-db.mjs
NODE_OPTIONS='--import ./scripts/g02/local-only-guard.mjs' pnpm exec vitest run client/src/mia/governance/g03Transfer.test.ts
G03_TRANSFER_VIEWPORT=1440x900 G03_TRANSFER_EVIDENCE_DIR=../transfer-evidence-desktop CHROMIUM_PATH=/caminho/chromium node --import ./scripts/g02/local-only-guard.mjs scripts/g03/transfer-browser.mjs
# Repetir a execução de navegador sequencialmente (não em paralelo) com 768x1024 e 390x844.
```

- T01–T11: SQL PGlite, funções reais carregadas em schema sintético de G01/02/L05; transferência imediata/prospectiva, manutenção de vínculos independentes, autorização/município, catálogo, falha de escopo com rollback, repetição/revisão antiga, consulta sem gravação, páginas e período local, privilégios anon/service_role. A autenticação e o histórico de base são artificiais (não GoTrue); repetição não é prova de concorrência de dois processos reais.
- 12 testes Vitest de domínio: validação, mudança de revisão, intervalo local, estado de reconciliação e guarda de envio.
- TB01–TB08: Playwright sobre o Hall real da MIA, Vite local, PGlite fixture, autenticação sintética; identidade, origem, destino e revisão, sucesso, cancelamento, operador sem privilégio, perda de resposta, mudança de estado externo ao resumo, falha de serviço, consulta por secretaria/módulo e auditoria do autor. A primeira rodada registrou 7/8: o seletor textual exato do módulo na consulta não foi encontrado. Corrigido o nome acessível explícito para reteste. Capturas e log da tentativa preservados. Não se conta repetições como cenário adicional.

Homologação real de Renan continua necessária, especialmente confirmação administrativa, concorrência efetiva, acesso ACS com lotação válida, reconsulta pós-transferência e uso de auditoria real. A migração e os scripts não foram executados no projeto ativo.
