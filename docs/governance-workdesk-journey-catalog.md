# Catálogo de jornadas da Mesa de Trabalho de Governança

## Decisão de produto

A Governança deve ter uma **Mesa de Trabalho** como entrada operacional. O menu lateral continua reunindo a retaguarda administrativa, enquanto a Mesa de Trabalho apresenta o que o gestor precisa resolver agora.

A Mesa não deve duplicar os cadastros existentes. Cada cartão deve levar a uma jornada guiada, com coleta passo a passo, validação imediata, resumo antes da gravação, confirmação para alterações sensíveis, execução por RPC protegida e resultado auditável.

A primeira versão pode usar as RPCs que já existem no módulo. A persistência de uma jornada interrompida, a retomada em outra sessão e filas mais avançadas entram em uma segunda onda quando houver contrato server-side para isso.

## Organização proposta para o menu lateral

```text
Visão geral
  Mesa de trabalho
  Resumo

Pessoas
  Usuários
  Convites e solicitações

Catálogo de acesso
  Módulos
  Estrutura organizacional

Concessões
  Atribuições de acesso
  Permissões por tarefa
  Acessos efetivos

Controle
  Auditoria
  Informativos da abertura
```

A Mesa de Trabalho deve ser o primeiro item operacional da Governança e a abertura padrão do módulo para administradores. O Resumo permanece como painel de indicadores e diagnóstico.

## Catálogo priorizado

| Prioridade | Jornada | Intenção do operador | Operação | Situação técnica |
|---|---|---|---|---|
| P0 | **Convidar usuário para o ambiente** | Criar uma identidade municipal com módulos, papel, unidade e tarefas escolhidas | Sensível, com envio externo e gravação | A Mesa agora permite selecionar tarefas por módulo a partir do catálogo server-side, incluindo Compras; criação inline de unidade e demais validações continuam pendentes |
| P0 | **Revisar convite delegado** | Aprovar ou rejeitar uma solicitação recebida | Sensível | RPC de aprovação/rejeição já existe; falta transformar a fila em jornada |
| P0 | **Corrigir acessos solicitados** | Revisar módulos e tarefas inválidos antes da decisão | Alteração sensível | RPC de atualização de tarefas já existe; falta etapa guiada e resumo |
| P0 | **Resolver usuário sem acesso efetivo** | Entender por que uma pessoa não acessa o ambiente e corrigir a causa | Diagnóstico com alteração | Dados de usuários, atribuições, módulos, vigência e acessos efetivos já existem |
| P0 | **Conceder ou alterar atribuição** | Definir papel, unidade, módulos, tarefas, datas, justificativa e escopos | Sensível | A jornada conduz a seleção individual, por módulo ou global das tarefas ativas, inclui escopos e compara o estado atual com a proposta; a sincronização de escopos continua separada da RPC transacional da atribuição |
| P1 | **Revisar acessos efetivos** | Ver quem acessa cada módulo, unidade e tarefa | Consulta operacional | RPC de acessos efetivos já existe |
| P1 | **Ativar, inativar, reativar e manter atribuições** | Alterar o estado da conta e depois revisar os vínculos existentes | Sensível e reversível | Jornada guiada local usa a RPC existente para o estado da conta, apresenta as atribuições afetadas e encaminha para manutenção; contas inativas não recebem nova atribuição. Sem alteração de contrato ou validação autenticada remota |
| P1 | **Renovar atribuição** | Estender a vigência de uma atribuição próxima do vencimento | Sensível e reversível | A lógica de renovação já existe no módulo administrativo |
| P1 | **Encerrar atribuição** | Remover um acesso organizacional sem apagar o histórico | Sensível | RPC existente, com proteção contra remoção da última atribuição |
| P1 | **Conceder permissões por tarefa** | Ajustar tarefas específicas de uma atribuição | Sensível | Painel de grants já existe, inclusive para Compras |
| P1 | **Alterar área de atuação** | Incluir ou remover escopos organizacionais de uma atribuição | Sensível | RPCs de salvar e remover escopo já existem |
| P2 | **Cadastrar ou reorganizar unidade** | Criar, editar, ativar ou inativar uma unidade municipal | Sensível | RPC e painel de unidades existem; exige jornada própria de impacto |
| P2 | **Publicar informativo de abertura** | Informar uma orientação institucional na abertura do ambiente | Alteração administrativa | RPC e painel de informativos existem |
| P2 | **Administrar catálogo de módulos** | Disponibilizar, descrever ou retirar módulo do catálogo | Sensível | RPC existente; precisa explicar impacto nos acessos |
| P2 | **Investigar histórico de acesso** | Responder quem concedeu, alterou ou removeu um acesso | Consulta auditável | Auditoria canônica e filtros já existem |

## Primeira entrega recomendada

A primeira versão da Mesa deve começar com seis cartões. Eles cobrem o ciclo de trabalho mais frequente e já têm suporte no backend:

1. **Convites e solicitações pendentes** — mostra a fila e inicia aprovação, rejeição ou correção.
2. **Convidar usuário** — inicia o convite global com seleção explícita de módulos e tarefas.
3. **Acessos para revisar** — reúne usuários inativos, atribuições inconsistentes, módulos indisponíveis e vigências próximas do fim.
4. **Conceder ou alterar atribuição** — conduz a escolha de pessoa, unidade, papel, módulos, tarefas e vigência.
5. **Permissões por tarefa** — abre a revisão de grants sem conceder tarefas automaticamente pelo papel.
6. **Consultar acessos efetivos** — permite responder rapidamente quem pode fazer o quê e onde.

Os cartões devem exibir contagens reais vindas do servidor. Quando não houver itens, devem apresentar estado vazio com uma ação de início, como “Convidar usuário” ou “Criar atribuição”.

### Checkpoint — Compras nos fluxos gerais (17/12/2026)

Consulta somente leitura ao projeto Supabase `qgkjnzcqjhhqdgxmvtew` confirmou `municipal_modules.id = 'compras'` com `is_ready = true` e 34 tarefas ativas em `municipal_module_tasks`. Os formulários gerais de atribuição já percorriam o catálogo completo; a lacuna era a Mesa assistida, cujo convite enviava `task_ids` vazio e cuja atribuição reaproveitava as tarefas existentes sem permitir alterá-las. A implementação agora carrega o mesmo catálogo genérico, permite selecionar/desmarcar tarefas por módulo e marcar todas as tarefas ativas do módulo, mostra a seleção antes da confirmação e encaminha os IDs à Edge Function ou à RPC existente. A migration `20261217122500_governance_seed_compras_tasks.sql` versiona, sem sobrescrever registros existentes, os metadados do módulo e o seed das 34 tarefas para instalações reproduzíveis; ela ainda não foi aplicada ao Supabase remoto.

## Contrato de cada jornada

Cada jornada deve usar um contexto serializável com os seguintes campos:

```ts
type GovernanceJourneyContext = {
  journeyId: string;
  type: GovernanceJourneyType;
  origin: "mesa" | "resumo" | "retaguarda";
  step: string;
  selectedIds: Record<string, string[]>;
  collectedData: Record<string, unknown>;
  status: "active" | "awaiting_confirmation" | "completed" | "cancelled" | "expired" | "blocked";
  expiresAt: string | null;
  events: Array<{ at: string; type: string; data?: Record<string, unknown> }>;
  error: string | null;
};
```

A implementação deve manter o contexto durante a navegação e permitir voltar uma etapa sem perder as seleções. O servidor continua sendo a autoridade para autorização, validação, idempotência e auditoria.

## Fluxos das jornadas P0

### Convidar usuário para o ambiente

A jornada coleta nome, e-mail, perfil municipal, unidade, papel, módulos e tarefas. Ela valida o catálogo antes de avançar, mostra o resumo final e confirma o envio. No convite global do Admin, usuário e atribuição são registrados ativos antes do aceite; a efetividade é calculada pelo servidor. O aceite registra a conclusão do primeiro acesso.

### Revisar convite delegado

A jornada começa pela fila de solicitações pendentes. Ela mostra solicitante, pessoa convidada, módulos, unidade, papel e tarefas. Antes da decisão, revalida tarefas ativas e pertencentes aos módulos. Aprovar e rejeitar exigem confirmação e exibem o efeito da decisão. No fluxo delegado, a aprovação administrativa cria/ativa a atribuição e efetiva o acesso; o aceite do e-mail permanece como estado separado.

### Corrigir acessos solicitados

A jornada permite retirar tarefa inválida, adicionar tarefa válida ou corrigir o conjunto de módulos. A lista deve impedir tarefas fora dos módulos escolhidos e deve informar quando uma tarefa deixou de existir ou foi inativada. A decisão final deve mostrar a diferença em relação ao pedido original.

### Resolver usuário sem acesso efetivo

A jornada identifica a causa: conta inativa, atribuição inativa, unidade inválida, papel inativo, módulo indisponível, ausência de tarefa ou vigência encerrada. Cada causa oferece somente a ação compatível. O resultado deve apresentar a alteração feita e o acesso efetivo recalculado.

### Conceder ou alterar atribuição

A jornada coleta pessoa, unidade, papel, módulos, tarefas, datas, justificativa e escopos quando aplicável. Alterações de alto impacto exigem justificativa e confirmação. A validação final ocorre no servidor antes da gravação.

### Consultar acessos efetivos

A jornada começa pela pergunta operacional: pessoa, módulo, unidade ou tarefa. O resultado deve mostrar a origem do acesso, a atribuição responsável, a vigência e as restrições de escopo. É uma consulta e não deve oferecer concessão implícita.

## Regras de experiência

- A Mesa mostra trabalho pendente e ações frequentes, não todos os cadastros.
- Cada cartão informa a consequência da ação e sua origem de dados.
- Nenhuma tarefa é concedida automaticamente por papel ou lotação.
- Operações sensíveis pedem confirmação depois do resumo e antes da RPC.
- Erros de autorização e inconsistências do catálogo aparecem na etapa em que foram detectados.
- Falhas de envio não devem ser apresentadas como sucesso.
- Toda alteração deve retornar ao operador com evento de auditoria e próximo passo.
- O CRUD continua disponível como retaguarda para administração detalhada.

## Critérios de aceite da Mesa de Trabalho

- O menu lateral contém “Mesa de trabalho” e abre essa tela por padrão.
- A tela carrega contagens server-side e não usa listas truncadas como indicadores.
- Cada cartão P0 inicia a jornada correspondente sem duplicar a lógica das telas atuais.
- Voltar e avançar preservam o contexto coletado.
- Confirmações exibem pessoa, escopo, módulos, tarefas, vigência e impacto.
- O backend rejeita módulos, tarefas, papéis, unidades e decisões não autorizados.
- A conclusão mostra o resultado persistido e o evento auditável.
- Existem testes para início, retomada local, bloqueio, confirmação, cancelamento, sucesso, erro, idempotência e estado vazio.

## Ordem de implementação

**Onda 1 — fundação:** criar tipos de jornada, catálogo estático, cartões da Mesa, estado de jornada e navegação com os painéis existentes.

**Onda 2 — convites:** integrar convite global, fila delegada, correção de tarefas, aprovação e rejeição.

**Onda 3 — acessos:** integrar diagnóstico de acesso, atribuições, renovação, encerramento, ativação e grants por tarefa.

**Onda 4 — retaguarda orientada:** integrar unidades, módulos, informativos e consulta de auditoria quando houver uma intenção operacional clara.

## Pendências antes do código

A persistência server-side de jornadas interrompidas ainda não faz parte do contrato atual. Para a primeira onda, o contexto pode permanecer no estado React e na navegação da sessão. Se a retomada entre sessões for requisito, será necessário aprovar uma tabela ou RPC própria antes de implementar essa parte.


### Checkpoint — Fase 3 local (18/12/2026)

A jornada de atribuição agora carrega, inclui e remove escopos na revisão e confirmação. Escopos são sincronizados por diferenças usando as RPCs existentes, depois de a RPC da atribuição retornar seu UUID. Como as RPCs são separadas, falhas parciais preservam o UUID e permitem retry sem salvar a atribuição novamente. A seleção global de tarefas ativas funciona entre os módulos escolhidos. Implementação e validações estão documentadas em `docs/checkpoint-governanca-fase-2-jornada-configuracao-acesso.md`; nada foi enviado ao Supabase nem publicado.
