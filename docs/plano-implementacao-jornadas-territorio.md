# Plano de implementação das jornadas do módulo de Território

## Objetivo

Transformar a Mesa de Trabalho de Território, Unidades e Equipes em uma central operacional semelhante às Mesas de Gestão de Pedidos, Saldos e Entregas e de Biblioteca Municipal.

A implementação deve substituir o uso predominante de formulários CRUD por jornadas guiadas. Cada jornada deve conduzir o operador por etapas, validar regras antes da gravação, explicar bloqueios, pedir confirmação, executar uma operação transacional, registrar auditoria e apresentar um recibo.

As telas administrativas atuais continuarão disponíveis como retaguarda. A Mesa será o ponto de entrada para as tarefas do dia.

## Resultado esperado

Ao final do plano, o operador deverá conseguir:

- consultar a situação operacional do território;
- localizar unidades, equipes, profissionais e microáreas;
- identificar pendências acionáveis;
- cadastrar e atualizar entidades com confirmação;
- vincular profissionais a equipes;
- encerrar ou substituir vínculos;
- vincular e transferir microáreas;
- consultar a auditoria e abrir a entidade relacionada;
- retomar uma jornada interrompida;
- receber um resultado claro após cada operação.

## Diretrizes técnicas

O agente deve seguir estes padrões existentes no projeto:

- `client/src/lib/procurementJourney.ts` para o contrato puro de jornada;
- `client/src/components/procurement/journeys/ProcurementDeskPage.tsx` para a Mesa com cards, métricas, busca e retomada;
- `client/src/lib/libraryJourney.ts` para validações e erros amigáveis;
- `client/src/components/LibraryServiceDesk.tsx` para a experiência assistida por etapas;
- RPCs e RLS do Supabase para autorizar e gravar operações.

O cliente pode antecipar validações, mas o banco deve repetir as regras críticas. Operações que alteram mais de uma entidade devem ser transacionais. Histórico nunca deve ser apagado para corrigir cadastro.

# Fase 0 — Preparação e contrato funcional

## Tarefas

1. Ler as jornadas de Compras e Biblioteca antes de criar novos componentes.
2. Mapear os componentes atuais de Território.
3. Mapear tabelas, colunas, constraints, triggers, policies e funções de Saúde.
4. Registrar quais operações já possuem RPC e quais ainda dependem de `insert`, `update` ou `select` direto.
5. Definir as regras operacionais que ainda dependem de decisão da área de Saúde.
6. Separar regras confirmadas, regras pendentes e regras que não devem ser inventadas pelo agente.

## Entregáveis

- documento de mapeamento técnico;
- matriz de regras confirmadas e pendentes;
- lista de jornadas e entidades envolvidas;
- lista de RPCs existentes e necessárias.

## Critério de conclusão

Nenhuma jornada deve ser implementada antes de estar associada a uma fonte de dados, uma permissão, uma regra de validação e uma operação de gravação.

## Regras de validação da Fase 0

A Fase 0 não grava dados e não aplica DDL remoto. Ela produz evidências para que cada jornada possa ser implementada sem inventar regras de negócio ou contornar a segurança existente.

### 0.1 Validação do inventário do domínio

Para cada entidade, registrar tabela, chave primária, município, relacionamentos, situação, campos obrigatórios, campos de identificação e campos de vigência.

| Entidade | Campos que precisam ser confirmados | Relacionamentos mínimos |
|---|---|---|
| Unidade | `id`, `municipality_id`, `name`, `cnes`, `active`, `org_unit_id` | município e unidade organizacional |
| Equipe | `id`, `municipality_id`, `establishment_id`, `name`, `team_type`, `ine`, `active` | unidade e município |
| Profissional | `id`, `user_id`, `municipality_id`, `full_name`, `cns`, `cpf`, `cbo`, `active` | conta municipal e município |
| Vínculo profissional | `professional_id`, `team_id`, `role_id`, `valid_from`, `valid_until`, `active` | profissional, equipe, função e município |
| Microárea | `id`, `municipality_id`, `team_id`, `code`, `name`, `population_reference`, `active` | equipe e município |
| Auditoria | `entity_type`, `entity_id`, `action`, `before_data`, `after_data`, `reason`, `created_at` | entidade alterada e operador |

Uma entidade só pode entrar no catálogo de jornadas quando sua chave, município, estado e relacionamento principal estiverem identificados. Se algum desses dados não existir, a jornada deve ser marcada como pendente e encaminhada para decisão de schema.

### 0.2 Validação da origem de cada dado

Cada campo usado pela Mesa deve ter uma origem classificada como `confirmada`, `derivada`, `pendente` ou `não utilizar`.

- **Confirmada:** existe coluna, view ou RPC documentada e a consulta foi validada.
- **Derivada:** pode ser calculada de registros confirmados, com fórmula registrada e teste.
- **Pendente:** a área de Saúde ainda precisa definir a fonte ou o significado.
- **Não utilizar:** o dado não deve ser inferido pelo cliente.

Exemplos: `teams.length` no cliente não é fonte suficiente para o indicador municipal de equipes; a contagem deve vir de uma consulta autorizada. “População atendida” não deve ser calculada a partir de nomes ou registros incompletos. Coordenadas não devem ser inventadas a partir de endereço sem fonte geográfica aprovada.

Para cada indicador e cada pendência, registrar:

1. consulta ou RPC de origem;
2. filtros de município e situação;
3. regra de contagem;
4. exemplo de resultado;
5. comportamento quando a fonte falhar;
6. responsável por aprovar a regra.

### 0.3 Validação de autorização

Cada jornada deve ter uma matriz de autorização antes da implementação:

| Operação | Leitura municipal | Gestão territorial | Administrador da fundação | Sem escopo |
|---|---:|---:|---:|---:|
| Consultar entidades | validar RLS | validar RLS | validar RLS | negar |
| Criar ou atualizar unidade | conforme policy | conforme policy | conforme policy | negar |
| Criar ou atualizar equipe | conforme policy | conforme policy | validar se permitido | negar |
| Alterar vínculo profissional | conforme policy | conforme policy | validar se permitido | negar |
| Vincular ou transferir microárea | conforme policy | conforme policy | validar se permitido | negar |
| Consultar auditoria de microárea | conforme `municipal_audit_events_read` | conforme policy | conforme policy | negar |

Os termos “conforme policy” devem ser substituídos pela condição concreta encontrada no banco. O agente não deve inferir que um papel pode gravar apenas porque consegue ler o registro.

Para cada operação, comprovar:

- função de autorização usada;
- tabela e policy aplicadas;
- papel mínimo;
- município considerado;
- comportamento para usuário sem escopo;
- mensagem apresentada ao usuário sem permissão.

A validação deve incluir pelo menos um caso permitido, um caso negado por papel e um caso negado por município.

### 0.4 Validação das regras de integridade

As regras encontradas em constraints, triggers e funções devem ser classificadas como obrigatórias no cliente, obrigatórias no banco ou apenas informativas.

Regras já confirmadas para o domínio de Saúde:

- equipe deve pertencer ao município do estabelecimento;
- microárea deve pertencer ao município da equipe;
- vínculo profissional deve pertencer ao município do profissional;
- estabelecimento do vínculo deve pertencer ao município informado;
- equipe do vínculo deve pertencer ao estabelecimento informado quando houver estabelecimento;
- microárea do vínculo deve pertencer à equipe informada quando houver equipe;
- cadastro ACS deve apontar para o mesmo usuário do profissional institucional;
- RLS deve permanecer habilitado nas tabelas protegidas;
- alteração de microárea deve permanecer auditável.

Para cada regra, registrar:

1. expressão ou função que a impõe;
2. tabela e operação afetadas;
3. mensagem técnica atual;
4. mensagem amigável desejada;
5. teste de sucesso;
6. teste de falha;
7. se a operação precisa de RPC transacional.

O cliente pode impedir o avanço antes da chamada. A validação do banco continua obrigatória mesmo quando o cliente já validou o caso.

### 0.5 Validação de estados e transições

Antes de criar cards de alteração, documentar os estados permitidos para cada entidade.

Para cada transição, registrar estado de origem, estado de destino, papel autorizado, campos obrigatórios, impacto e auditoria.

Exemplos mínimos:

| Entidade | Transição | Dados obrigatórios |
|---|---|---|
| Unidade | ativa → inativa | motivo e impacto sobre equipes |
| Unidade | inativa → ativa | unidade organizacional válida |
| Equipe | ativa → inativa | motivo e impacto sobre microáreas e vínculos |
| Profissional | ativo → inativo | motivo e vínculos ativos afetados |
| Vínculo | ativo → encerrado | data de encerramento e motivo |
| Microárea | sem equipe → vinculada | equipe de destino válida |
| Microárea | equipe A → equipe B | motivo, origem, destino e confirmação |

Se o banco não possuir um estado explícito, o agente deve documentar qual combinação de `active`, datas e relacionamentos representa a transição. Não criar uma máquina de estados somente no cliente.

### 0.6 Validação de operações compostas

Classificar como operação composta qualquer jornada que altere mais de um registro ou exija encerramento e criação relacionados.

São compostas, no mínimo:

- substituir profissional;
- transferir microárea;
- inativar unidade com tratamento de equipes afetadas;
- inativar equipe com tratamento de microáreas e vínculos afetados;
- resolver pendência que altera relacionamento e auditoria.

Uma operação composta só pode avançar para implementação quando houver:

- RPC ou plano de transação definido;
- validação do estado atual dentro da transação;
- retorno de resultado canônico;
- auditoria na mesma transação;
- comportamento definido para concorrência;
- teste de rollback;
- teste de repetição idempotente.

Se a operação ainda depender de várias chamadas do cliente, ela deve permanecer fora dos cards de conclusão ou ser apresentada como fluxo de retaguarda explicitamente provisório.

### 0.7 Validação de auditoria

Para cada jornada mutável, confirmar:

- entidade registrada;
- ação registrada;
- operador registrado quando disponível;
- município registrado ou derivável de forma segura;
- estado anterior preservado;
- estado posterior preservado;
- motivo registrado quando a ação exigir justificativa;
- identificador do evento retornado à jornada.

Uma jornada não pode apresentar recibo de conclusão se a operação foi gravada, mas o evento de auditoria falhou, salvo quando a arquitetura existente documentar explicitamente auditoria assíncrona e sua forma de acompanhamento.

### 0.8 Validação do contrato de cada jornada

Criar uma ficha para cada jornada contendo:

| Campo | Pergunta de validação |
|---|---|
| Nome | O nome descreve uma tarefa real do operador? |
| Entrada | A jornada pode ser iniciada por card, busca, pendência ou entidade selecionada? |
| Pré-condições | Quais registros, estados e permissões são necessários? |
| Etapas | Cada etapa coleta uma decisão ou informação pequena? |
| Bloqueios | O sistema explica o problema e oferece solução? |
| Confirmação | O resumo mostra exatamente o que será alterado? |
| Gravação | Existe operação server-side definida? |
| Resultado | Existe recibo com entidade e operação? |
| Retomada | O contexto pode ser salvo sem dados sensíveis? |
| Auditoria | O evento pode ser localizado depois? |
| Cancelamento | O operador consegue sair sem alteração parcial? |
| Testes | Há casos positivos, negativos e de concorrência? |

Qualquer campo sem resposta deve marcar a jornada como `não pronta`.

### 0.9 Validação de pendências

Cada pendência deve ser definida por uma consulta determinística. A ficha da pendência deve conter:

- identificador estável;
- tipo;
- entidade e ID;
- severidade;
- título;
- detalhe;
- regra que produziu a pendência;
- solução;
- jornada de destino;
- condição de resolução;
- consulta de revalidação.

Não liberar o card de pendências quando houver apenas uma lista visual sem regra de desaparecimento. O operador deve conseguir corrigir ou encaminhar cada pendência.

### 0.10 Validação de escopo da primeira entrega

A Fase 0 deve definir o que ficará fora da primeira entrega. Ficam fora até haver regra e fonte aprovadas:

- coordenadas inventadas para unidades ou equipes;
- população atendida calculada por aproximação;
- redistribuição automática de população;
- regras de composição de equipe não confirmadas pela Saúde;
- exclusividade profissional entre equipes sem regra institucional;
- edição de catálogos sem permissionamento e histórico;
- sincronização com fonte externa ainda não especificada.

Esses itens podem permanecer como cards planejados, mas devem explicar que a regra ou a fonte ainda não está disponível.

### 0.11 Evidência mínima exigida

Para cada regra, o agente deve guardar uma referência ao arquivo, consulta, migration, função, policy, teste ou decisão de produto que a sustenta.

A matriz deve usar estes estados:

- `confirmada_no_schema`;
- `confirmada_no_codigo`;
- `confirmada_pela_area`;
- `derivada_com_formula`;
- `pendente_de_decisao`;
- `fora_do_escopo`.

Não usar uma regra marcada como `pendente_de_decisao` para bloquear ou liberar uma operação em produção sem registrar a decisão correspondente.

### 0.12 Critério de aprovação da Fase 0

A Fase 0 estará pronta quando todas as jornadas da primeira entrega tiverem:

1. entidade e fonte de dados definidas;
2. pré-condições documentadas;
3. matriz de autorização preenchida;
4. regras de integridade identificadas;
5. estados e transições definidos;
6. operação de gravação e necessidade de RPC decididas;
7. auditoria especificada;
8. tratamento de erro definido;
9. condição de sucesso definida;
10. condição de revalidação definida;
11. casos de teste positivos e negativos listados;
12. decisão explícita para tudo que ficou fora do escopo.

O resultado final da Fase 0 deve ser uma matriz revisável. O agente só poderá iniciar a Fase 1 quando não existirem lacunas classificadas como bloqueantes nas jornadas escolhidas para a primeira entrega.

# Fase 1 — Infraestrutura comum de jornadas

## Arquivos a criar

- `client/src/lib/territoryJourney.ts`;
- `client/src/lib/territoryJourney.test.ts`;
- `client/src/lib/territoryService.ts`;
- `client/src/lib/territoryFriendlyError.ts`;
- `client/src/components/territory/TerritoryJourneyConsole.tsx`;
- `client/src/components/territory/TerritoryJourney.css`.

## Tipos obrigatórios

Criar tipos para:

- `TerritoryJourneyType`;
- `TerritoryJourneyStatus`;
- `TerritoryJourneyEventName`;
- `TerritoryJourneyContext`;
- `TerritoryJourneyStep`;
- `TerritoryOperationResult`;
- `TerritoryIssue`.

Tipos iniciais de jornada:

- `unidade`;
- `atualizar_unidade`;
- `equipe`;
- `atualizar_equipe`;
- `profissional`;
- `atualizar_profissional`;
- `vincular_profissional`;
- `encerrar_vinculo`;
- `substituir_profissional`;
- `microarea`;
- `atualizar_microarea`;
- `vincular_microarea`;
- `transferir_microarea`;
- `pendencia`;
- `auditoria`;
- `consulta_territorial`.

## Funções obrigatórias

Implementar:

- criação de contexto;
- atualização imutável do contexto;
- registro de eventos;
- serialização;
- restauração;
- expiração;
- armazenamento em `sessionStorage`;
- retomada;
- descarte;
- definição de etapas visíveis;
- rótulos das jornadas.

Usar prazo padrão de 120 minutos. Não salvar CPF, CNS completo ou conteúdo desnecessário no contexto local.

## Critério de conclusão

Uma jornada fictícia deve conseguir iniciar, avançar, salvar, ser retomada, ser cancelada e concluir com um recibo sem acessar o banco.

## Regras de validação da Fase 1

A Fase 1 constrói a infraestrutura reutilizável. Ela não deve implementar ainda as regras específicas de pendências, transferência de microárea ou composição de equipes. Essas regras entram nas fases seguintes. O objetivo desta fase é garantir que todas as jornadas futuras usem o mesmo contrato, os mesmos estados e o mesmo comportamento de retomada.

### 1.1 Condições de entrada

A Fase 1 só pode começar quando a Fase 0 tiver produzido:

1. matriz de autorização para as jornadas iniciais;
2. lista de entidades e IDs que podem aparecer no contexto;
3. regras para não persistir dados sensíveis no navegador;
4. estados e etapas iniciais de cada jornada;
5. decisões sobre RPC, auditoria e resultado;
6. casos de erro conhecidos;
7. lista de jornadas que serão apenas protótipos nesta fase.

Se uma jornada não tiver essas definições, ela pode existir no tipo como `planned`, mas não pode aparecer como card executável no produto.

### 1.2 Regras do contrato serializável

O contexto da jornada deve ser JSON serializável sem funções, componentes React, objetos do Supabase, `Error`, `Date` ou referências circulares.

O contexto deve conter apenas:

- IDs técnicos;
- rótulos necessários para manter a orientação do operador;
- valores de formulário ainda não gravados;
- estado e etapa;
- restrições;
- confirmações;
- eventos;
- prazo de expiração.

Não salvar no contexto:

- CPF completo;
- CNS completo;
- tokens;
- sessão do Supabase;
- senha;
- resposta completa de uma tabela;
- dados que possam ser consultados novamente;
- informações de outro município;
- objetos que possam ficar desatualizados sem identificador.

O contexto deve aceitar dados parciais. Uma jornada em preenchimento não pode exigir que todas as etapas estejam completas para ser salva.

### 1.3 Máquina de estados permitida

Usar somente transições explícitas:

| Estado | Pode avançar para | Condição |
|---|---|---|
| `active` | `active` | etapa válida e ainda sem confirmação final |
| `active` | `awaiting_confirmation` | dados mínimos preenchidos e revisão disponível |
| `awaiting_confirmation` | `active` | operador voltou para corrigir dados |
| `awaiting_confirmation` | `completed` | operação confirmada e resultado válido |
| `active` | `cancelled` | operador saiu sem gravar |
| `awaiting_confirmation` | `cancelled` | operador cancelou a confirmação |
| `active` | `expired` | TTL vencido antes de nova interação |
| `active` | `blocked` | pré-condição não atendida e sem ação automática disponível |
| `blocked` | `active` | bloqueio resolvido ou operador abriu a solução |

Não permitir que o componente altere diretamente `status` sem passar por uma função de transição. A função deve registrar o evento correspondente.

Uma jornada não pode ir de `active` para `completed` sem:

1. validação local dos dados mínimos;
2. confirmação exibida;
3. confirmação aceita;
4. chamada de serviço concluída;
5. resultado canônico validado.

### 1.4 Regras de etapas

Cada jornada deve declarar sua sequência de etapas em uma função pura. As etapas devem ter `id`, `label` e, quando necessário, uma indicação de que são apenas informativas.

Uma etapa deve coletar uma decisão ou um conjunto pequeno de dados relacionados. Não criar uma etapa com todos os campos de unidade, equipe, profissional e microárea juntos.

As etapas devem obedecer a estas regras:

- uma etapa inválida não permite avançar;
- voltar não apaga silenciosamente dados já informados;
- recomeçar cria novo `journeyId`;
- etapa de resultado não deve pedir novos dados;
- etapa de confirmação deve mostrar origem, destino, valores alterados e impacto;
- etapas não disponíveis para a jornada não devem aparecer na trilha;
- rótulos devem ser compreensíveis para o operador da Secretaria.

### 1.5 Regras de eventos

Usar um conjunto pequeno e consistente de eventos:

- `iniciada`;
- `etapa_concluida`;
- `restricao_exibida`;
- `confirmacao_exibida`;
- `confirmacao_aceita`;
- `confirmacao_cancelada`;
- `retomada`;
- `sucesso`;
- `erro`;
- `cancelada`;
- `expirada`.

Cada evento deve conter horário ISO, etapa e detalhe curto quando necessário. Não registrar no detalhe valores sensíveis ou o conteúdo completo dos formulários.

Eventos de interface podem ser locais. Eventos que comprovam uma alteração de dados devem vir do resultado da operação server-side ou apontar para o `auditEventId` retornado pela operação.

### 1.6 Regras de persistência e retomada

Salvar o contexto em `sessionStorage` após cada transição relevante, incluindo avanço de etapa, retorno, bloqueio, erro recuperável e confirmação cancelada.

O armazenamento deve usar uma chave específica do módulo, por exemplo `matrixia:territorio:jornada-ativa`.

Ao carregar o módulo:

1. ler o contexto local;
2. validar sua estrutura;
3. validar o TTL;
4. remover contexto inválido ou expirado;
5. consultar novamente a entidade por ID quando a jornada depender de dados atuais;
6. informar ao operador se o registro mudou;
7. pedir nova confirmação quando os dados do servidor divergirem do snapshot salvo.

Nunca retomar automaticamente uma gravação pendente. Retomar significa recuperar o preenchimento e revalidar o estado atual.

Se houver dois contextos, manter apenas o contexto do módulo de Território. O agente não deve apagar jornadas de Compras ou Biblioteca.

### 1.7 Regras de concorrência e dados desatualizados

O contexto salvo é um rascunho, não uma autorização para gravar. Antes da confirmação final, o serviço deve consultar ou enviar ao servidor a versão atual da entidade.

Quando o registro tiver sido alterado por outro usuário:

- não sobrescrever automaticamente;
- mostrar os valores atuais;
- mostrar que a jornada ficou desatualizada;
- oferecer atualizar e revisar novamente;
- permitir cancelar sem gravação.

Quando a operação for repetida após timeout, o serviço deve usar uma chave idempotente ou consultar o resultado anterior antes de tentar novamente.

### 1.8 Regras do console visual

O console deve:

- receber um contexto e callbacks, sem conhecer regras de SQL;
- renderizar a etapa atual;
- renderizar mensagens de restrição;
- oferecer voltar, cancelar e recomeçar;
- manter o foco dentro de diálogos quando houver diálogo;
- devolver o foco ao acionador ao fechar;
- anunciar mudanças de etapa em `aria-live`;
- informar carregamento e erro;
- impedir duplo clique durante gravação;
- não fechar silenciosamente quando houver dados não gravados.

O botão de confirmação deve ficar desabilitado durante a operação. O operador deve receber resposta de sucesso ou erro, nunca um estado indefinido.

O console não deve assumir que todo tipo de jornada já tem gravação implementada. Tipos sem serviço devem exibir uma mensagem de planejamento e não um botão que pareça concluir a operação.

### 1.9 Regras do serviço de domínio

O `territoryService.ts` deve ser a única camada responsável por:

- consultar dados da jornada;
- chamar RPCs;
- normalizar respostas;
- traduzir erros de transporte;
- preservar o identificador da jornada;
- devolver `TerritoryOperationResult`.

O serviço deve rejeitar respostas incompletas. Um retorno sem `success`, `entityId` ou `operation` não pode ser tratado como sucesso.

O serviço não deve:

- decidir qual card deve aparecer;
- mudar estado React;
- montar mensagens visuais longas;
- ignorar erro de policy;
- substituir uma RPC transacional por várias chamadas do cliente.

### 1.10 Regras de erro amigável

Todo erro deve ser classificado em uma destas categorias:

- autorização;
- validação de negócio;
- conflito de estado;
- registro inexistente;
- concorrência;
- rede ou timeout;
- erro inesperado.

Cada categoria deve indicar se o operador pode:

- corrigir a etapa atual;
- atualizar os dados;
- abrir uma tela de retaguarda;
- tentar novamente;
- cancelar.

O erro original pode ser mantido para logs técnicos, mas não deve ser exibido integralmente quando expuser nomes internos, SQL, nomes de constraints ou dados sensíveis.

### 1.11 Regras de autorização no cliente

O cliente pode ocultar ou desabilitar uma ação quando a permissão já estiver conhecida. Isso é apenas orientação visual.

O servidor continua sendo a autoridade. O console deve tratar `permission denied` como bloqueio normal, explicar a restrição e manter o contexto recuperável.

Não colocar uma decisão de autorização fixa em constante de frontend. A permissão deve ser obtida de uma consulta autorizada, de uma RPC ou da resposta protegida do servidor.

### 1.12 Regras de recibo

O recibo só aparece depois de uma operação confirmada pelo servidor.

Ele deve conter:

- título da operação;
- entidade alterada;
- identificador ou referência pública;
- resumo do que mudou;
- data e hora retornadas pelo servidor;
- identificador de auditoria quando disponível;
- próximo caminho sugerido;
- opção de voltar à Mesa.

Não mostrar recibo de “sucesso local” para uma operação que ainda não foi gravada.

### 1.13 Regras de segurança do armazenamento local

O contexto salvo deve ser considerado acessível a qualquer pessoa que use o mesmo perfil de navegador. Por isso:

- não persistir segredo ou token;
- não persistir CPF ou CNS completo;
- não persistir respostas completas de auditoria;
- não persistir dados de outro município;
- limpar contexto após conclusão, cancelamento ou expiração;
- permitir descarte manual pelo operador;
- tolerar falha de `sessionStorage` sem impedir o trabalho.

Se o armazenamento falhar, a jornada continua em memória e informa apenas que não será possível retomá-la após recarregar a página.

### 1.14 Testes mínimos da infraestrutura

Antes de conectar a primeira jornada real, criar testes para:

1. criação de cada estado inicial;
2. transições válidas;
3. transições inválidas;
4. confirmação sem dados mínimos;
5. cancelamento antes da confirmação;
6. expiração;
7. JSON inválido;
8. contexto com campos desconhecidos;
9. retomada com entidade alterada;
10. armazenamento indisponível;
11. duplo clique na confirmação;
12. resposta server-side incompleta;
13. erro de permissão;
14. erro de validação;
15. erro de rede;
16. recibo sem dado sensível.

### 1.15 O que não implementar na Fase 1

Não implementar nesta fase:

- regras finais de pendências;
- cálculo de indicadores territoriais;
- transferência de microárea;
- substituição de profissional;
- RPCs específicas de cada operação;
- alteração de tabelas remotas;
- novos catálogos;
- coordenadas ou geocodificação;
- atalhos que gravem diretamente no banco sem confirmação.

Esses itens dependem das regras da Fase 0 e serão implementados nas fases de domínio. A Fase 1 deve oferecer o esqueleto que permita conectá-los depois sem criar um segundo padrão de jornada.

### 1.16 Critério de aprovação da Fase 1

A Fase 1 estará pronta quando:

1. o contrato de jornada estiver coberto por testes;
2. estados e transições inválidos forem rejeitados;
3. o contexto puder ser salvo e restaurado com segurança;
4. contexto expirado ou inválido for removido;
5. o console funcionar sem depender de uma operação específica;
6. erros tiverem classificação e ação sugerida;
7. confirmação impedir duplo envio;
8. recibo exigir resultado canônico;
9. autorização continuar sendo validada no servidor;
10. o serviço não espalhar chamadas Supabase pela interface;
11. acessibilidade básica estiver testada;
12. uma jornada demonstrativa passar pelo fluxo completo sem gravar no banco;
13. `pnpm check`, testes e build passarem;
14. não houver alteração remota de schema ou dados apenas para concluir a infraestrutura.

# Fase 2 — Resumo da Mesa e busca operacional

## Resumo server-side

Criar consulta agregada para retornar:

- unidades ativas;
- unidades sem equipe;
- equipes ativas;
- equipes sem profissionais;
- profissionais ativos;
- profissionais sem equipe;
- microáreas ativas;
- microáreas sem equipe;
- vínculos vencidos;
- pendências críticas;
- transferências recentes.

A consulta deve respeitar município, RLS e permissões do usuário. Deve retornar contagens e uma amostra pequena de registros prioritários.

## Busca operacional

Implementar busca por:

- nome e CNES de unidade;
- nome e INE de equipe;
- nome, CNS, CPF e CBO de profissional;
- código e nome de microárea.

A busca deve ter debounce, paginação e abrir uma jornada contextual.

## Alterações na Mesa

Substituir os indicadores locais por dados server-side. Manter a telemetria local somente para adoção, sem dados pessoais.

## Critério de conclusão

Cada indicador da Mesa deve abrir uma lista ou jornada. Nenhum número deve ser apenas informativo.

# Fase 3 — Pendências territoriais

## Objetivo

Ativar o card “Revisar pendências de vínculos”.

## Tipos iniciais

Implementar consultas para:

- unidade sem equipe;
- equipe sem profissional;
- profissional sem equipe;
- microárea sem equipe;
- microárea vinculada a equipe inativa;
- vínculo expirado;
- vínculo sem função;
- CNES ausente;
- INE ausente;
- população de referência ausente;
- equipe sem estabelecimento;
- inconsistência de município.

## Fluxo

1. Selecionar o tipo de pendência.
2. Listar registros afetados.
3. Selecionar um registro.
4. Explicar o problema.
5. Mostrar a solução disponível.
6. Abrir a jornada de correção.
7. Reconsultar a pendência.
8. Mostrar o resultado.

## Critério de conclusão

Cada pendência deve possuir regra, severidade, entidade afetada e destino de resolução. Pendência sem correção implementada deve abrir a retaguarda e explicar o motivo.

# Fase 4 — Jornadas de microáreas

## Etapa 3 — primeira jornada corretiva entregue

A Mesa agora encaminha pendências determinísticas de microárea para a gestão de Áreas de atuação com a microárea afetada já selecionada. O encaminhamento cobre as regras de microárea sem equipe, equipe inativa e população de referência ausente, preserva o município corrente e reutiliza o fluxo existente de seleção de equipe, revisão, confirmação e cancelamento do mapa, sem criar uma jornada paralela. Ao retornar à Mesa, o resumo e as pendências são reconsultados pelo carregamento server-side existente.

O escopo desta etapa não declara concluída a transação de domínio com motivo obrigatório e auditoria explícita. A operação atual de transferência ainda usa a atualização condicional já existente no cliente; a substituição por RPC transacional só deve ocorrer após a confirmação, no schema local/remoto autorizado, dos campos de motivo, autorização e comportamento das triggers de `municipal_audit_events`. Assim, a etapa entrega o contexto corretivo sem inventar contrato de auditoria nem aplicar migration ou DML remoto.

## 4.1 Cadastrar microárea

### Incremento entregue após a Etapa 3

O formulário existente passou a validar, antes da gravação, a duplicidade do código entre as microáreas carregadas do município corrente. Depois da operação autorizada de `insert` ou `update`, a interface apresenta um recibo explícito de criação ou atualização e mantém a geometria cartográfica exclusivamente na fonte publicada de lotes e zonas.

Essa validação é uma proteção antecipada do cliente e não substitui uma constraint, view ou RPC server-side de unicidade. A conclusão integral desta jornada ainda depende da confirmação desse contrato no schema e da adoção de revisão multi-etapas quando a operação exigir gravação composta.

Etapas:

1. código e nome;
2. população de referência;
3. equipe opcional;
4. validação de duplicidade;
5. revisão;
6. confirmação;
7. recibo.

## 4.2 Atualizar ou inativar microárea

Etapas:

1. localizar microárea;
2. mostrar dados atuais;
3. informar alterações ou motivo de inativação;
4. mostrar impacto sobre equipe e população;
5. confirmar;
6. registrar auditoria;
7. apresentar recibo.

## 4.3 Vincular microárea

Etapas:

1. selecionar microárea;
2. mostrar vínculo atual;
3. selecionar equipe;
4. validar município e equipe;
5. informar motivo;
6. confirmar;
7. registrar auditoria.

## 4.4 Transferir microárea

Etapas:

1. selecionar microárea;
2. mostrar equipe e unidade de origem;
3. selecionar equipe de destino;
4. mostrar origem, destino e impacto;
5. informar motivo obrigatório;
6. confirmar operação composta;
7. executar RPC transacional;
8. apresentar recibo;
9. atualizar pendências e contadores.

## RPC prioritária

Criar uma RPC de transferência de microárea que valide:

- usuário autenticado;
- permissão de gestão territorial;
- município da microárea;
- município da equipe de destino;
- equipe ativa;
- estabelecimento relacionado;
- estado atual da microárea;
- motivo obrigatório.

A RPC deve atualizar o vínculo e registrar auditoria na mesma transação.

## Critério de conclusão

Transferência parcialmente executada deve ser impossível. A auditoria deve preservar os valores anteriores e posteriores.

# Fase 5 — Jornadas de equipes e profissionais

## 5.1 Criar ou atualizar equipe

Etapas:

1. localizar ou iniciar equipe;
2. escolher estabelecimento;
3. informar nome, tipo, INE e situação;
4. consultar composição atual;
5. validar duplicidade e município;
6. revisar alterações;
7. confirmar;
8. apresentar recibo.

## 5.2 Cadastrar ou atualizar profissional

Etapas:

1. buscar conta municipal;
2. confirmar identidade;
3. informar categoria, CNS, CPF e CBO;
4. definir situação;
5. validar duplicidade;
6. revisar;
7. confirmar;
8. apresentar recibo.

## 5.3 Vincular profissional

Etapas:

1. selecionar equipe;
2. conferir unidade;
3. selecionar profissional;
4. selecionar função;
5. definir início da vigência;
6. validar conflitos;
7. revisar composição;
8. confirmar;
9. apresentar recibo.

## 5.4 Encerrar vínculo

Etapas:

1. selecionar vínculo;
2. conferir profissional, equipe e função;
3. informar data de encerramento;
4. informar motivo;
5. mostrar impacto na equipe;
6. confirmar;
7. encerrar sem apagar histórico;
8. apresentar recibo.

## 5.5 Substituir profissional

Etapas:

1. selecionar vínculo atual;
2. informar motivo de saída;
3. definir data de encerramento;
4. selecionar substituto;
5. selecionar função;
6. definir início do novo vínculo;
7. comparar composição anterior e posterior;
8. confirmar operação composta;
9. apresentar recibo.

## RPC prioritária

Criar RPC de substituição de profissional. O encerramento e a criação do novo vínculo devem ocorrer na mesma transação.

## Critério de conclusão

A equipe deve refletir a composição atualizada, o histórico deve permanecer íntegro e falhas intermediárias devem desfazer toda a operação.

# Fase 6 — Jornadas de unidades

## 6.1 Cadastrar ou atualizar unidade

Etapas:

1. buscar por nome, CNES ou endereço;
2. iniciar cadastro ou selecionar registro;
3. informar dados básicos;
4. validar CNES e unidade organizacional;
5. mostrar diferenças entre antes e depois;
6. confirmar;
7. apresentar recibo.

## 6.2 Inativar ou reativar unidade

A inativação deve exigir motivo e mostrar equipes afetadas. O sistema deve bloquear ou orientar o operador quando existirem equipes ativas dependentes.

A reativação deve conferir se o estabelecimento continua válido e se a unidade organizacional está ativa.

## Critério de conclusão

Nenhuma unidade será excluída fisicamente. A operação preservará referências e auditoria.

# Fase 7 — Auditoria contextual

## Fluxo

1. filtrar eventos por período, operação, microárea e equipe;
2. selecionar evento;
3. mostrar estado anterior e posterior;
4. mostrar operador, data e motivo;
5. abrir entidade relacionada;
6. iniciar nova jornada de correção quando aplicável.

A auditoria será somente leitura. Uma correção sempre deverá gerar uma nova operação e um novo evento.

## Critério de conclusão

O operador conseguirá sair da auditoria para a microárea, equipe ou jornada de correção sem perder o contexto.

# Fase 8 — Catálogos e regras configuráveis

Começar com consulta aos catálogos existentes. A edição deve ser liberada somente após definir permissões e histórico.

Catálogos previstos:

- tipos de equipe;
- funções profissionais;
- categorias profissionais;
- tipos de estabelecimento;
- motivos de transferência;
- motivos de encerramento.

Itens usados em vínculos existentes não devem ser apagados. Devem ser inativados.

# Fase 9 — Testes e qualidade

## Testes unitários

Cobrir:

- criação e atualização de contexto;
- expiração;
- restauração;
- etapas de cada jornada;
- classificação de pendências;
- validação de transferência;
- validação de conflito de vínculo;
- mensagens de erro.

## Testes de componentes

Cobrir:

- abertura dos cards;
- navegação entre etapas;
- confirmação;
- cancelamento;
- retomada;
- recibo;
- bloqueio com solução;
- retorno para pendência;
- foco e leitor de tela;
- falha de rede sem falsa conclusão.

## Testes de integração

Cobrir:

- usuário gestor territorial;
- administrador da fundação;
- usuário sem escopo;
- transferência no mesmo município;
- rejeição entre municípios;
- duplicidade de CNES, INE e código;
- auditoria antes e depois;
- atomicidade da substituição;
- atualização de pendências após correção.

## Validação local

Executar:

```bash
pnpm check
pnpm test
pnpm build:static
git diff --check
```

Validar também em viewport de 390, 430, 768 e desktop, com teclado, zoom e leitor de tela.

# Fase 10 — Publicação e operação assistida

Antes de publicar:

1. revisar permissões de cada jornada;
2. validar que nenhuma RPC altera dados fora do município permitido;
3. confirmar que as migrations são novas e não reaplicam objetos já versionados;
4. revisar mensagens com operadores da Saúde;
5. verificar que a Mesa não anuncia recursos ainda indisponíveis;
6. executar testes completos;
7. atualizar documentação;
8. criar commit específico por fase;
9. publicar somente após revisão do diff.

Após publicar:

- acompanhar erros de jornada;
- acompanhar cancelamentos e bloqueios sem medir produtividade individual;
- revisar pendências que aparecem com maior frequência;
- ajustar descrições e ordem dos cards com base no uso observado;
- manter as telas de retaguarda disponíveis durante a adoção.

# Sequência final de execução

A ordem obrigatória para outro agente é:

1. preparar o mapeamento técnico;
2. criar o contrato e o console de jornadas;
3. implementar resumo server-side e busca;
4. implementar pendências;
5. implementar transferência e vínculo de microáreas;
6. implementar vínculo, encerramento e substituição de profissionais;
7. implementar manutenção de equipes;
8. implementar manutenção de unidades e profissionais;
9. implementar auditoria contextual;
10. implementar catálogos configuráveis;
11. executar testes e validações de acessibilidade;
12. publicar cada fase somente com código compilável, testes passando e regras documentadas.

## Critério de conclusão do projeto

O projeto estará concluído quando todos os cards ativos da Mesa iniciarem jornadas ou abrirem retaguardas com motivo explícito, todas as operações compostas forem transacionais, as pendências forem acionáveis, as alterações forem auditadas e as jornadas puderem ser confirmadas, canceladas ou retomadas sem perda de contexto.
