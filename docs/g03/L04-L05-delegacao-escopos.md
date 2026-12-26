# G03 · L04/L05 — delegação por módulo e áreas de atuação

## Contratos e limites

Não há catálogo ou módulo paralelo. A G03 preserva as RPCs e o isolamento existentes e não altera ACS/Compras/Biblioteca. A migration incremental `20261226222004_mia_governance_delegation_scopes.sql` depende da base histórica, diagnóstico da lotação (20261225114156), regras de disponibilidade e trava administrativa (20261225122254), e revisão condicional G01 (20261226200142).

| Jornada | Componente/serviço | Contrato do servidor | Permissão, estado, auditoria |
|---|---|---|---|
| Selecionar módulo delegado | G03DelegatedJourney / loadDelegableModules | municipal_governance_mia_delegable_modules() | authenticated; calcula lista por atribuição vigente UNIT_MANAGER na secretaria ativa e mesmo módulo. Administrador continua permitido. Nada gravado. |
| Consultar atribuições e jornadas do módulo | loadScoped | municipal_governance_scoped_task_context(p_module_id) | Contexto anterior, fronteira por descendência, papel e município. Nunca combina papel de uma atribuição com módulo de outra. Operador não recebe diretório. |
| Revisar concessões | saveScoped | municipal_governance_mia_save_scoped_tasks | Recálculo server-side, assinatura das tarefas originais, trava de ciclo administrativo, ator e catálogo, espera para concorrência, revisão da alçada, preserva tarefas de outros módulos. Original app_private.governance_save_scoped_tasks e auditoria SCOPED_TASK_GRANTS. |
| Selecionar área | G03ScopeJourney / scopeService | municipal_governance_mia_scope_context(p_assignment_id) | Administrador do município; atribuição selecionada, catálogo ORG_UNIT descendente/mesma unidade (nome), SECRETARIAT ancestral e registrada no catálogo antigo (nome), MODULE já presente e disponível (nome). |
| Revisar áreas | saveScopeChange | municipal_governance_mia_save_scopes(...) | O servidor trava ciclo administrativo e atribuição, valida estado da conta/vínculo, escopo e conjunto anterior, proíbe duplicação ou extrapolação, grava conjunto desejado em única transação chamando as RPCs existentes save/delete. Eventos SCOPE_SAVE/SCOPE_DELETE preservam ator, alvo, motivo, horário implícito e antes/depois; duplicatas não disparam novos eventos. |
| Conferir acesso | checkScopeEffective | municipal_governance_list_effective_access + diagnóstico existente de ACS | Resultado real calculado pelo contrato existente, filtro por pessoa e atribuição selecionada; não é substituído por cálculo visual. |

As novas funções privadas não são executáveis por authenticated/anon/service_role; as RPCs públicas especificamente necessárias são executáveis somente por authenticated e validam ator/escopo. Nenhuma tabela ou schema privado foi exposto. A retaguarda de escopos existente mantém sua interface e as RPCs históricas; estas passam a serializar com a jornada G03 e rejeitam nova concessão explícita de município Saúde fora do contexto. Não se convertem escopos CUSTOM ou desconhecidos em permissões novas, não se apagam historicamente sem revisão especializada. O catálogo legado genérico não fornece garantia de que ORG_UNIT, SECRETARIAT e MODULE sejam filtros operacionais em todos os módulos; são apresentados como áreas de atuação registradas, não como prova de acesso real. Remover a última área pode ampliar o alcance de módulos que consomem a restrição, sem eliminar as regras de papel, vigência, módulo, município e vínculo. A MIA mostra esse impacto antes de confirmar.

**ACS:** lotação real por equipe, unidade de Saúde e microárea é derivada de `health_professional_assignments` e demais tabelas canônicas. O diagnóstico existente verifica município, papel, unidade, vigência e microárea. O editor genérico nunca cria chaves artificiais de território, nem altera lotes, equipes ou microáreas, pois isso seria modificar o ACS fora do escopo e não surtiria o efeito esperado em runtime. Mostra o nome da equipe e microárea realmente confirmados e explica que mudança de lotação tem de usar o cadastro profissional de Saúde autorizado. Um ACS vinculado à UBS Centro jamais recebe nova área UBS Norte pela jornada, pois está fora da árvore da atribuição. A restrição operacional original por microárea permanece. O identificador técnico só circula como valor opaco selecionado por nome; não é necessário conhecê-lo para editar. A extensão `municipal_governance_mia_scope_destination_options` permite que a transferência revalide o catálogo sem presumir autoridade territorial e reaproveite a validação na transação.

## Continuidade

Módulo mudou → limpa pessoa, tarefas e revisão; a lista vem apenas do servidor. Não há módulo hardcoded na delegação. Se a MIA recebeu uma referência textual exata a ID/rótulo de módulo autorizado, pré-seleciona consulta; não seleciona pessoa automaticamente. Havendo apenas um, pode abrir o único contexto, com seleção humana da atribuição. A entrada readOnly não prepara escrita. Pausar/desconectar invalida a revisão; cancelar limpa o rascunho. Falha ou perda de resposta bloqueia nova tentativa até consultar novamente. A autorização compartilhada `mia.admin.delegated-grants` é obtida por prova read-only de lista de módulos (não lista de servidores) para sessão UNIT_MANAGER. Ela só abre jornada guiada; `verifyAdminDestination` recusa destino retaguarda delegado. A capacidade de gestão territorial de Saúde continua independente.

## Evidências e comandos

Executar exclusivamente em ambiente local, chave sintética e loopback. O fixture `scripts/g01/db.mjs` carrega a migration real sobre PGlite e schema sintético (não é prova de PostgreSQL 17/Auth reais).
```sh
export VITE_SUPABASE_URL=http://127.0.0.1:9 VITE_SUPABASE_PUBLISHABLE_KEY=synthetic-non-secret
node --import ./scripts/g02/local-only-guard.mjs scripts/g03/delegation-scopes-backend.mjs
NODE_OPTIONS="--import ./scripts/g02/local-only-guard.mjs" pnpm test client/src/mia/governance/g03-delegation-scopes.test.ts client/src/mia/space/domains/admin.test.ts
CHROMIUM_PATH=/tmp/chromium G03_SCOPE_VIEWPORT=1440x900 G03_SCOPE_EVIDENCE_DIR=../g03-scope-desktop G03_SCOPE_PORT=4234 node --import ./scripts/g02/local-only-guard.mjs scripts/g03/delegation-scopes-browser.mjs
```
Ajustar o caminho de Chromium local e viewport para tablet 768x1024 e celular 390x844. Não executar navegadores em paralelo se a memória estiver limitada. JSON `results.json` tem id, device, mode, status, screenshot e reason (quando falha). O backend usa saída G03_SCOPE_DB_OUT e registra 14 verificações. O browser executa 12 cenários únicos: seis L04 e seis L05, não substitui homologação real de Renan.

### Cobertura

- L04-01: dois módulos e ACS; preservar concessões Biblioteca ao editar Compras.
- L04-02: módulo sem jornadas; tarefa alheia e justificativa inválida bloqueadas.
- L04-03: UBS de outra secretaria e operador sem autorização; ausência de enumeração.
- L04-04: mudar módulo e cancelar; sem efeito.
- L04-05: autorização retirada ou perda de resposta; consulta obrigatória antes de repetição.
- L04-06: edição concorrente rejeitada, não sobrescreve outro revisor.
- L05-01: adicionar, trocar e retirar área de atuação, com conferência de acesso efetivo e lotação preservada.
- L05-02: duplicação e motivo inválido bloqueados.
- L05-03: unidade fora do vínculo e servidor sem autorização; sem edição de microárea artificial.
- L05-04: cancelamento sem efeito.
- L05-05: falha atômica do serviço ou perda de resposta; reconsulta confirma sem repetição.
- L05-06: revisão desatualizada e preservação de outro vínculo.
- L05-07/08 SQL: preservar escopo histórico desconhecido e conflito com gravação retaguarda.

A execução inicial PGlite aprovou 14/14 antes do reforço adicional das travas. A execução unitária final local aprovou 20/20 (11 escopos/delegação + 9 capabilities, com correção de stub navigator após falha inicial). A execução browser inicial registrou L04-01 a L04-04 aprovados; L04-05 interrompido por crash de alvo e processo 137 em execução paralela excessiva, sem aprovação. Não somar essa execução interrompida com a matriz final. Consulte logs e resultados finais do pacote para a candidata congelada. A homologação real PG17, Auth e verificação de acesso operacional pelo servidor municipal não foi feita aqui. Nenhuma publicação.
