# Checkpoint — Fase 2: Jornada principal de configuração de acesso

**Data:** 17 de dezembro de 2026
**Repositório:** MatrixIA (`/tmp/matrixia-admin-merge-20261213`)
**Branch/base:** `main`, HEAD de referência `866bfffa5df38808f22e15f5b43a3dfc231d59a2`
**Estado da entrega:** implementação somente local; sem commit, push, migration ou publicação.

## Objetivo e fontes

Implementar a jornada principal de concessão ou alteração de atribuição sem substituir os contratos server-side. Foram usados como referência `docs/governance-workdesk-journey-catalog.md` (fluxo “Conceder ou alterar atribuição”), `docs/plano-implementacao-fluxo-usuarios-governanca.md` (seções 5–7), as implementações da Mesa e do formulário administrativo, e as skills `governanca-municipal-por-tarefas` e `jornadas-operacionais-assistidas`.

## Implementado localmente

- Separação da jornada em pessoa, escolha entre nova atribuição ou edição de uma existente, lotação/papel, módulos/tarefas, vigência/justificativa, revisão comparativa, confirmação explícita e resultado.
- Edição carrega os módulos, tarefas, papel, unidade, estado e datas existentes. Criar uma nova atribuição fica explícito; módulos continuam sem conceder tarefas implicitamente.
- Seletores de início/fim da vigência e estado ativo/inativo agora compõem o payload já aceito pela RPC. A revisão mostra os valores anteriores e propostos, contagem e lista de módulos/tarefas e justificativa.
- Inclusão inline de unidade na etapa organizacional. O rascunho é serializado no contexto; antes de chamar a RPC, a interface mostra os dados e exige confirmação separada. A confirmação explica que a unidade é gravada imediatamente e continuará cadastrada se a atribuição falhar depois. UUID estável é reutilizado em retry; a unidade criada é selecionada e aparece na revisão/confirmação da atribuição.
- Após confirmação, o resultado somente afirma que a RPC confirmou a persistência. O acesso efetivo permanece sujeito ao cálculo do servidor e à atualização da consulta.
- Erros de validação/gravação mantêm o fluxo ativo e os dados preenchidos para correção e nova tentativa.
- A retaguarda CRUD continua disponível.

## Contratos Supabase verificados

**Fonte:** consultas somente de leitura ao projeto de testes Supabase `qgkjnzcqjhhqdgxmvtew` (`Inteligência Municipal`) via Supabase MCP em 17/12/2026. Nenhum DML/DDL, convite ou escrita remota foi executado.

- `municipal_governance_save_assignment(uuid, integer, text, text, text[], boolean, date, date, text, text[])`: `SECURITY DEFINER`; `authenticated` pode executar e `anon` não. A versão com `p_task_ids` valida usuário municipal, unidade ativa, papel ativo, compatibilidade de módulos, tarefas ativas pertencentes aos módulos e vigência; persiste atribuição, módulos, tarefas e auditoria na mesma função.
- Também existe a sobrecarga legada sem `p_task_ids`, com execução por `authenticated` e sem execução por `anon`. O fluxo novo usa a assinatura de dez parâmetros.
- `municipal_governance_validate_assignment(text, text[])`: `SECURITY DEFINER`; valida papel e compatibilidade de módulos; execução por `authenticated`, não por `anon`.
- `municipal_governance_save_org_unit(text, text, text, text, text, text, integer, boolean)`: `SECURITY DEFINER`; execução por `authenticated`, não por `anon`. Exige `p_id` não vazio, valida a existência de eventual unidade superior e o tipo organizacional; retorna `void` e grava auditoria.
- **Escopos específicos ficaram fora da gravação desta jornada.** `municipal_governance_save_assignment_scope(uuid, text, text, text)` é uma RPC separada. Não foi confirmada transação conjunta entre essa operação e o salvamento da atribuição; portanto, a jornada informa a limitação e deixa a gestão de escopos na retaguarda, sem risco de sucesso parcial silencioso.

### Correção de contrato identificada

O helper local preexistente de criação inline enviava `p_id: null`, embora a RPC remota exija ID não vazio. A jornada agora fornece um ID estável gerado no início do rascunho e o helper usa esse ID; manter o mesmo valor em retry evita criar outro registro caso uma resposta anterior tenha se perdido. A RPC continua sendo a autoridade de validação e persistência.

## Limites e itens não realizados

- Não foram criadas RPCs nem migrations. Não houve alteração de dados remotos.
- Não foram alterados os contratos de convite, aprovação, grants por tarefa ou consulta de acesso efetivo.
- Escopos específicos ainda não são coletados nem alterados na jornada principal; são administrados pela retaguarda própria porque a operação confirmada é separada.
- Não foi feita homologação autenticada de escrita contra o Supabase. Os testes locais exercitam os componentes com callbacks simulados.
- Não foi feito commit, push, merge, deploy nem publicação no GitHub Pages. A Fase 2 ainda não foi publicada.

## Validações

- `pnpm check`: aprovado.
- Testes focados `GovernanceJourneyConsole.test.tsx`: 5 aprovados, incluindo edição, nova atribuição, preservação do contexto em falha, serialização do rascunho e confirmação separada da unidade.
- Suíte completa `pnpm test`: 50 arquivos e 371 testes aprovados. Houve logs/avisos de `server/platform.test.ts`, sem falhas.
- `pnpm build:static`: aprovado; permanecem avisos Vite de imports estático/dinâmico de `jspdf` e chunk principal acima de 500 kB.
- `git diff --check`: aprovado.

A árvore permanece em `main...origin/main`, sem commit novo. Arquivos locais alterados: `client/src/components/GovernanceModule.tsx`, `client/src/components/governance/GovernanceJourneyConsole.tsx`, `client/src/components/governance/GovernanceJourneyConsole.test.tsx` e este checkpoint.


## Fase 3 — Marcar todas as tarefas, escopo e revisão (18/12/2026)

### Implementado localmente

- As jornadas de convite e configuração de atribuição permitem marcar ou desmarcar, em uma ação global, todas as tarefas ativas dos módulos selecionados. Os controles individuais por módulo e por tarefa foram preservados.
- A jornada de atribuição carrega os escopos da atribuição escolhida, permite adicionar e remover escopos e serializa a proposta no contexto da jornada.
- A revisão compara os escopos atuais e propostos junto com papel, lotação, módulos, tarefas, vigência e justificativa. A confirmação explica que a atribuição e os escopos usam RPCs separadas.
- O fluxo reutiliza `municipal_governance_list_assignment_scopes`, `municipal_governance_save_assignment_scope` e `municipal_governance_delete_assignment_scope`; cada escrita envia `p_assignment_id`, tipo, chave e justificativa. Nenhuma RPC nova ou migration foi criada.
- A reconciliação atualiza primeiro os escopos desejados ausentes e só depois remove os escopos excedentes. O fluxo relê o estado persistido antes da sincronização. Em falha, conserva o UUID da atribuição, apresenta salvamento parcial e permite retry apenas dos diffs restantes, sem chamar novamente a RPC de atribuição.
- Se a RPC da atribuição confirmar a gravação sem devolver UUID, a repetição fica bloqueada para evitar duplicidade. A jornada orienta conferir a atribuição na retaguarda.

### Limites preservados

A atribuição, sua auditoria, módulos e tarefas são persistidos pela RPC transacional existente. A sincronização de escopos ocorre em chamadas subsequentes e não é atômica com a atribuição. A interface informa essa condição e não apresenta falha parcial como sucesso completo. Não houve gravação remota, alteração de migration, commit, push ou publicação.

### Validações da Fase 3

- `pnpm check`: aprovado.
- Testes focados da jornada e do helper de reconciliação: 10 testes aprovados.
- `pnpm test`: 51 arquivos e 376 testes aprovados. Os logs informativos de configuração OAuth em `server/platform.test.ts` permaneceram sem falhas.
- `pnpm build:static`: aprovado. O Vite manteve avisos preexistentes sobre importação mista de `jspdf` e chunk principal maior que 500 kB.
- `git diff --check`: aprovado.

### Arquivos Fase 3

`client/src/components/governance/GovernanceJourneyConsole.tsx`, `client/src/components/governance/GovernanceJourneyConsole.test.tsx`, `client/src/components/GovernanceModule.tsx`, `client/src/lib/governanceAssignmentScopes.ts`, `client/src/lib/governanceAssignmentScopes.test.ts` e `client/src/index.css`.

A entrega permanece somente local na branch `main`, sem commit, push ou publicação. As alterações anteriores da Fase 2 permanecem preservadas na mesma worktree.


## Fase 4 — Ativar, inativar, reativar e manter atribuições (18/12/2026)

### Implementado localmente

- A Mesa de Trabalho inclui um cartão para revisar o estado de usuários inativos, com contagem derivada da lista de usuários retornada pelo módulo.
- A jornada de estado conduz a seleção da conta, a leitura dos estados das atribuições vinculadas, a revisão da mudança, a confirmação explícita e o resultado. A confirmação lista a pessoa, o novo estado e o impacto nos vínculos; não apaga nem encerra atribuições.
- A gravação reutiliza `municipal_governance_set_user_active(integer, boolean)` pela chamada existente do cliente. O módulo recarrega os dados após a resposta do servidor. Proteções de auto-inativação e do último administrador ativo permanecem sob responsabilidade da RPC.
- No resultado, “Manter atribuições” inicia a jornada de manutenção com o usuário já selecionado. Essa jornada permite editar uma atribuição existente de uma conta inativa, mas bloqueia a criação de outra e informa que a conta inativa não recebe acesso efetivo.
- A retomada de jornadas conduzidas volta à Mesa, onde o console da jornada é renderizado com o contexto mantido na sessão. Foram acrescentados testes para iniciar e retomar a nova jornada.
- O helper `governanceAssignmentScopes` e os fluxos da Fase 3 continuam presentes e cobertos. A alteração da retomada não substitui o retry parcial de escopos.

### Contrato e limites

A implementação não cria RPC, migration ou payload novo. Ela reutiliza a RPC de estado e as RPCs de atribuição já chamadas pelo cliente. A definição SQL da RPC de estado não está versionada neste clone; comportamento e proteções são os que já estão registrados na documentação local de validação do backend. Não foi executada chamada autenticada remota nesta fase.

A persistência da jornada continua restrita ao estado React da sessão atual. Não há garantia de retomada após recarregar a página ou em outra sessão. A edição de atribuição de usuário inativo segue o contrato atual de `municipal_governance_save_assignment`; o frontend não concede acesso efetivo nem ignora as regras server-side.

Nenhuma migration foi aplicada. Não houve DML remoto, commit, push, merge, deploy ou publicação. As alterações das Fases 2 e 3 permanecem na mesma worktree local.

### Validações da Fase 4

- `pnpm check`: aprovado.
- Testes focados do console, Mesa e catálogo: 15 aprovados.
- `pnpm test`: 52 arquivos e 380 testes aprovados. `server/platform.test.ts` emitiu avisos de configuração OAuth ausente, sem falhas.
- `pnpm build:static`: aprovado. Permanecem avisos Vite existentes sobre importação mista de `jspdf` e chunk principal acima de 500 kB.
- `git diff --check`: aprovado.

### Arquivos da Fase 4

`client/src/components/GovernanceModule.tsx`, `client/src/components/governance/GovernanceJourneyConsole.tsx`, `client/src/components/governance/GovernanceJourneyConsole.test.tsx`, `client/src/components/governance/GovernanceWorkDesk.tsx`, `client/src/components/governance/GovernanceWorkDesk.test.tsx`, `client/src/lib/governanceJourneys.ts`, `client/src/lib/governanceJourneys.test.ts`, `client/src/index.css`, `docs/governance-workdesk-journey-catalog.md` e este checkpoint. Os arquivos `client/src/lib/governanceAssignmentScopes.ts` e `client/src/lib/governanceAssignmentScopes.test.ts` permanecem como trabalho local da Fase 3.

A árvore continua na branch `main`, no HEAD-base `866bfffa5df38808f22e15f5b43a3dfc231d59a2`, igual a `origin/main`; as alterações desta tarefa são locais e não commitadas.


## Fase 5 — Ciclo de convite e efetivação do acesso (18/12/2026)

### Decisão de produto aplicada

- **Convite global enviado pelo Admin:** o backend atual registra usuário e atribuição ativos antes do aceite. O aceite registra a conclusão do primeiro acesso; não é apresentado como gatilho de efetivação.
- **Solicitação delegada:** permanece pendente até a aprovação administrativa. A aprovação efetiva a atribuição e o acesso; o aceite do convite continua como estado separado.
- A efetividade exibida no diretório e a contagem de usuários sem acesso usam a consulta server-side de acessos efetivos. O frontend não infere efetividade a partir do aceite ou apenas da configuração local da atribuição.

### Implementado localmente

- Integrado `governanceInviteLifecycle.ts` ao diretório para separar conta inativa, convite sem evento, aceite pendente e acesso efetivo confirmado pelo servidor.
- O diretório apresenta o cenário de convite global com acesso efetivo antes do aceite e distingue convite aceito sem acesso efetivo de convite aceito com acesso efetivo.
- Atualizadas as mensagens de confirmação e resultado do convite global e da aprovação de solicitação delegada.
- Alinhados o plano de implementação e o catálogo de jornadas à regra atual. A decisão substituída de efetivar o convite global apenas no aceite não permanece como regra vigente.
- Não houve mudança na Edge Function, nas RPCs, em migrations ou em dados remotos. As Fases 2–4 e seus arquivos locais foram preservados.

### Validações da Fase 5

- Testes focados do helper de ciclo de vida e do console da jornada: 14 aprovados.
- `pnpm check`: aprovado.
- `pnpm test`: 53 arquivos e 384 testes aprovados.
- `pnpm build:static`: aprovado. Permanecem avisos Vite existentes de imports mistos de `jspdf` e do bundle principal acima de 500 kB.
- `git diff --check`: aprovado.

### Arquivos da Fase 5

`client/src/components/GovernanceModule.tsx`, `client/src/components/governance/GovernanceJourneyConsole.tsx`, `client/src/lib/governanceInviteLifecycle.ts`, `client/src/lib/governanceInviteLifecycle.test.ts`, `docs/plano-implementacao-fluxo-usuarios-governanca.md`, `docs/governance-workdesk-journey-catalog.md` e este checkpoint.

A entrega continua somente local na branch `main`, sobre o HEAD-base `866bfffa5df38808f22e15f5b43a3dfc231d59a2`. Não houve commit, push, merge, alteração remota, publicação ou aplicação de migration.
