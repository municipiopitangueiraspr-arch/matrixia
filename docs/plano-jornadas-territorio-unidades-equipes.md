# Plano de implementação das jornadas de Território, Unidades e Equipes

## Decisão de produto

O módulo deve deixar de ser uma coleção de cadastros acessados por atalhos e passar a operar como uma Mesa de Trabalho. Cada card deve iniciar uma jornada orientada por tarefa, com contexto, etapas, validações, bloqueios explicados, confirmação antes da gravação, resultado persistido e auditoria.

A implementação deve seguir os padrões já usados em `procurementJourney.ts`, `ProcurementDeskPage.tsx`, `libraryJourney.ts` e `LibraryServiceDesk.tsx`. As telas de cadastro continuarão existindo como retaguarda. A Mesa será o ponto de entrada para o trabalho cotidiano.

O primeiro ciclo deve entregar as jornadas que alteram vínculos territoriais e resolvem pendências. Essas operações têm maior risco operacional e maior benefício para a Secretaria de Saúde.

## Estado atual do módulo

O módulo já possui:

- Mesa de Trabalho com cards agrupados;
- telas de Unidades, Equipes, Profissionais, Áreas de atuação, Catálogos e Auditoria;
- cadastro de estabelecimentos, equipes e profissionais;
- inclusão e encerramento direto de vínculos profissionais;
- cadastro e consulta de microáreas;
- auditoria de alterações de microáreas;
- validação de escopo no banco para município, estabelecimento, equipe e microárea;
- RLS e policies para usuários autenticados;
- telemetria local de abertura, início, conclusão, cancelamento e bloqueio;
- controles básicos de acessibilidade.

O módulo ainda não possui:

- contrato serializável de jornada;
- console comum com etapas e mensagens assistidas;
- retomada de jornada salva;
- resumo server-side da situação do território;
- fonte de pendências de vínculos;
- RPCs transacionais para operações compostas;
- recibo padronizado de conclusão;
- busca operacional global;
- fluxo guiado para transferência de microárea;
- fluxo guiado para substituição ou encerramento de vínculo;
- resolução contextual a partir da auditoria.

## Regras que o agente deve seguir

1. Não transformar a jornada em um formulário longo. Cada etapa deve coletar um grupo pequeno de informações.
2. Não gravar parcialmente uma operação composta. A confirmação final deve chamar uma RPC transacional ou uma operação equivalente protegida no servidor.
3. Não confiar em validações feitas somente no cliente. O cliente deve antecipar mensagens, mas o banco deve repetir as regras.
4. Não apagar histórico para corrigir cadastro. Preferir inativação, encerramento com data e auditoria.
5. Não usar `window.confirm` para operações importantes. Usar a etapa de confirmação da jornada.
6. Não simular conclusão quando a fonte de dados ou a regra de negócio ainda não estiver implementada.
7. Toda restrição deve explicar o problema, a causa provável e a próxima ação disponível.
8. Toda jornada mutável deve produzir um resultado identificável, com entidade alterada, operação, data e usuário quando esses dados estiverem disponíveis.
9. As consultas da Mesa devem usar paginação ou agregação server-side. Não carregar tabelas inteiras para calcular indicadores quando houver volume relevante.
10. A jornada deve ser retomável quando houver coleta em múltiplas etapas. O contexto salvo não deve conter CPF, CNS ou dados desnecessários.
11. Respeitar RLS e as policies existentes. Não criar atalhos que contornem `municipal_health_territory_can_manage()` ou `municipal_foundation_can_access_municipality()`.
12. Preservar a separação entre Mesa operacional e telas administrativas de retaguarda.

# 1. Arquitetura comum das jornadas

## 1.1 Novo contrato `territoryJourney.ts`

Criar `client/src/lib/territoryJourney.ts`. O módulo deve ser puro e não deve importar React nem Supabase.

O contrato mínimo deve conter:

```ts
export type TerritoryJourneyType =
  | "unidade"
  | "atualizar_unidade"
  | "inativar_unidade"
  | "equipe"
  | "atualizar_equipe"
  | "profissional"
  | "atualizar_profissional"
  | "vincular_profissional"
  | "encerrar_vinculo"
  | "substituir_profissional"
  | "microarea"
  | "atualizar_microarea"
  | "vincular_microarea"
  | "transferir_microarea"
  | "pendencia"
  | "auditoria"
  | "consulta_territorial";

export type TerritoryJourneyStatus =
  | "active"
  | "awaiting_confirmation"
  | "completed"
  | "cancelled"
  | "expired"
  | "blocked";
```

O contexto deve conter:

- `journeyId`;
- `type`;
- `origin`;
- `operatorId`, quando disponível;
- `step`;
- `ids`, com IDs de município, unidade, equipe, profissional, vínculo e microárea;
- `data`, contendo apenas dados necessários para a jornada;
- `restrictions`;
- `confirmations`;
- `status`;
- `expiresAt`;
- `events`.

Implementar as mesmas operações conceituais dos outros módulos:

- `createTerritoryJourney`;
- `updateTerritoryJourney`;
- `recordTerritoryJourneyEvent`;
- `serializeTerritoryJourney`;
- `restoreTerritoryJourney`;
- `saveTerritoryJourney`;
- `loadTerritoryJourney`;
- `clearTerritoryJourney`;
- `isTerritoryJourneyExpired`;
- `visibleSteps`;
- `journeySteps`;
- `journeyLabel`.

Usar TTL padrão de 120 minutos. A retomada deve registrar o evento `retomada`. Jornadas concluídas, canceladas, expiradas ou inválidas devem ser removidas do armazenamento local.

## 1.2 Estados visuais comuns

Criar um console compartilhado, por exemplo:

`client/src/components/territory/TerritoryJourneyConsole.tsx`

O console deve oferecer:

- cabeçalho com nome da jornada;
- botão para voltar à Mesa;
- botão para recomeçar;
- trilha de etapas;
- área de mensagens assistidas;
- área de escolha ou formulário curto;
- cartões de restrição;
- etapa de confirmação;
- recibo de conclusão;
- tratamento de erro recuperável;
- anúncio por `aria-live`;
- foco inicial e retorno de foco;
- botão para abrir a retaguarda quando a solução não estiver disponível na jornada.

O visual pode reutilizar a estrutura da Biblioteca. A jornada de Território não precisa ser uma conversa livre. Ela precisa ter perguntas curtas, escolhas claras e linguagem de atendimento.

## 1.3 Serviço transacional

Criar um serviço específico, por exemplo:

`client/src/lib/territoryService.ts`

O serviço deve concentrar chamadas ao Supabase ou às RPCs. O console não deve montar SQL nem espalhar chamadas diretas por vários componentes.

Métodos mínimos esperados:

- `loadTerritorySummary`;
- `searchTerritory`;
- `createEstablishment`;
- `updateEstablishment`;
- `setEstablishmentStatus`;
- `createTeam`;
- `updateTeam`;
- `setTeamStatus`;
- `createProfessional`;
- `updateProfessional`;
- `setProfessionalStatus`;
- `createProfessionalAssignment`;
- `closeProfessionalAssignment`;
- `replaceProfessionalAssignment`;
- `createMicroarea`;
- `updateMicroarea`;
- `setMicroareaStatus`;
- `assignMicroarea`;
- `transferMicroarea`;
- `loadTerritoryIssues`;
- `loadAuditEvent`.

Quando uma operação alterar duas ou mais tabelas, criar uma RPC transacional. A RPC deve validar novamente o contexto do usuário, município, escopo, estado atual e pré-condições.

## 1.4 Resultado canônico

Toda RPC mutável deve retornar um objeto com estrutura previsível:

```ts
type TerritoryOperationResult = {
  success: boolean;
  operation: string;
  entityType: string;
  entityId: string;
  journeyId?: string;
  auditEventId?: number | string;
  message: string;
  summary: string;
  changedAt: string;
};
```

O resultado deve ser preservado no contexto da jornada e mostrado no recibo. A interface não deve declarar sucesso apenas porque a chamada HTTP não retornou erro.

## 1.5 Erros amigáveis

Criar `territoryFriendlyError` com regras para:

- falta de permissão;
- município incompatível;
- equipe incompatível com estabelecimento;
- microárea incompatível com equipe;
- profissional incompatível com município;
- registro inexistente ou alterado em outra sessão;
- duplicidade de CNES, INE ou código de microárea;
- vínculo já encerrado;
- conflito de vigência;
- conexão indisponível;
- falha de validação desconhecida.

Cada erro deve informar:

- o que aconteceu;
- o que não foi gravado;
- como o operador pode resolver;
- qual botão ou tela pode ser aberta em seguida.

# 2. Resumo operacional da Mesa

## Jornada de inicialização da Mesa

A Mesa deve carregar um resumo server-side ao abrir e ao atualizar.

Indicadores mínimos:

- unidades ativas;
- unidades sem equipe;
- equipes ativas;
- equipes sem integrantes;
- profissionais ativos;
- profissionais sem equipe;
- microáreas ativas;
- microáreas sem equipe;
- vínculos próximos do encerramento;
- pendências críticas;
- alterações de microáreas recentes.

Cada indicador deve ser acionável. Clicar no número deve abrir uma jornada filtrada ou uma lista de pendências.

A consulta deve retornar contagens agregadas e pequenos exemplos para os painéis de prioridade. A contagem não deve depender do snapshot local completo.

## Critérios de aceite

- A Mesa exibe estado de carregamento, erro e dados atualizados.
- Uma falha no resumo não impede abrir as retaguardas autorizadas.
- Cada indicador possui destino definido.
- O resumo respeita o município e o RLS do usuário.
- A atualização não duplica jornadas nem perde a jornada em andamento.

# 3. Jornada de cadastrar ou atualizar unidade

## Entrada

Cards:

- “Cadastrar ou atualizar unidade”;
- “Corrigir dados da unidade”;
- item selecionado na busca operacional;
- pendência de unidade sem equipe ou sem CNES.

## Etapas

1. **Localizar unidade**
   - Buscar por nome, CNES ou endereço.
   - Oferecer “Cadastrar nova unidade” quando não houver resultado.
2. **Dados básicos**
   - Nome;
   - tipo;
   - CNES;
   - endereço;
   - unidade organizacional.
3. **Validação**
   - Conferir duplicidade de CNES no município.
   - Conferir unidade organizacional ativa.
   - Conferir município do operador.
4. **Revisão**
   - Mostrar valores anteriores e novos quando for edição.
   - Destacar campos alterados.
5. **Confirmação**
   - Pedir confirmação explícita.
6. **Resultado**
   - Mostrar unidade criada ou atualizada.
   - Oferecer abrir equipe, cadastrar equipe ou voltar à Mesa.

## Jornadas relacionadas

- `inativar_unidade`;
- `reativar_unidade`;
- `resolver_unidade_sem_equipe`.

## Regras

- Não permitir CNES duplicado no mesmo município.
- Não excluir unidade com equipes ou histórico.
- Inativação deve exigir motivo.
- Unidade inativa não deve ser oferecida como destino para nova equipe.
- Alteração de unidade deve manter o histórico de auditoria.

## Critérios de aceite

- Criação, edição e inativação possuem etapas distintas.
- A confirmação mostra exatamente o que será gravado.
- A operação falha sem alteração parcial quando houver erro.
- O recibo contém o ID da unidade e a data da operação.
- O erro de duplicidade oferece retorno à etapa de edição.

# 4. Jornada de criar ou atualizar equipe

## Entrada

Cards:

- “Criar ou atualizar equipe”;
- “Resolver equipe sem integrantes”;
- seleção de uma equipe na busca;
- pendência de equipe sem estabelecimento válido.

## Etapas

1. **Selecionar equipe ou iniciar cadastro**
2. **Identificar unidade responsável**
3. **Definir nome, tipo, INE e situação**
4. **Conferir composição atual**
5. **Validar regras**
6. **Revisar alterações**
7. **Confirmar**
8. **Mostrar recibo**

## Regras

- Estabelecimento deve pertencer ao mesmo município.
- INE não pode duplicar dentro do município quando informado.
- Unidade de destino deve estar ativa para nova equipe.
- Equipe inativa deve ser apresentada com impacto sobre microáreas e vínculos.
- Não permitir inativação silenciosa de equipe com microáreas ativas.

## Critérios de aceite

- A jornada mostra a composição antes da confirmação.
- Uma equipe sem integrantes gera orientação para iniciar a jornada de vínculo.
- A inativação apresenta todas as microáreas e vínculos afetados.
- O recibo oferece “Adicionar profissional” e “Gerenciar microáreas”.

# 5. Jornada de cadastrar ou atualizar profissional

## Entrada

Cards:

- “Cadastrar ou atualizar profissional”;
- “Resolver profissional sem equipe”;
- seleção na busca por nome, CNS, CPF ou CBO.

## Etapas

1. **Buscar conta municipal**
2. **Confirmar identidade**
3. **Informar categoria, CNS, CPF e CBO**
4. **Definir situação**
5. **Validar duplicidades e vínculos**
6. **Revisar**
7. **Confirmar**
8. **Mostrar recibo**

## Regras

- A conta municipal deve existir e estar ativa.
- Uma conta não deve possuir dois profissionais institucionais.
- CNS e CPF devem respeitar as regras de formato e unicidade aplicáveis.
- Profissional inativo não pode receber novo vínculo ativo.
- Inativação deve apresentar os vínculos ativos.

## Critérios de aceite

- A identidade selecionada é exibida antes da gravação.
- A jornada não permite confundir contas com nomes semelhantes.
- Erros de duplicidade são explicados na etapa de validação.
- O resultado oferece vincular o profissional a uma equipe.

# 6. Jornada de vincular profissional a equipe

## Entrada

Cards:

- “Adicionar profissional à equipe”;
- “Compor equipe”;
- botão no recibo de criação da equipe;
- pendência de equipe sem integrante.

## Etapas

1. **Selecionar equipe**
2. **Conferir estabelecimento e município**
3. **Selecionar profissional**
4. **Selecionar função**
5. **Definir início da vigência**
6. **Validar conflitos**
7. **Revisar vínculo**
8. **Confirmar**
9. **Mostrar recibo**

## Regras

- Profissional deve pertencer ao mesmo município.
- Profissional deve estar ativo.
- Equipe deve estar ativa.
- Função deve estar ativa.
- A equipe deve pertencer ao estabelecimento informado.
- Não criar vínculo ativo duplicado para a mesma combinação.
- Validar sobreposição de vínculos quando a regra da função exigir exclusividade.

## Critérios de aceite

- A função e a data de início são obrigatórias.
- O operador vê a composição atual antes de confirmar.
- A operação registra auditoria.
- A equipe é atualizada sem exigir recarregamento manual.
- O recibo permite adicionar outro integrante ou encerrar a jornada.

# 7. Jornada de encerrar vínculo profissional

## Entrada

Cards:

- “Encerrar vínculo com equipe”;
- ação sobre integrante da equipe;
- pendência de vínculo vencido;
- consulta do profissional.

## Etapas

1. **Selecionar vínculo**
2. **Conferir profissional, equipe e função**
3. **Informar data de encerramento**
4. **Informar motivo**
5. **Verificar impacto na equipe e microáreas**
6. **Revisar**
7. **Confirmar**
8. **Mostrar recibo**

## Regras

- Não apagar o registro.
- Data de encerramento não pode preceder a data de início.
- O motivo é obrigatório.
- A operação deve ser idempotente.
- Se for o último integrante, informar que a equipe ficará sem profissionais.

## Critérios de aceite

- A operação usa `valid_until` e `active = false`.
- O histórico permanece consultável.
- O recibo mostra a data e o motivo.
- O sistema oferece iniciar a substituição do profissional.

# 8. Jornada de substituir profissional

## Entrada

- Botão “Substituir integrante” após o encerramento ou a partir de uma equipe sem integrante.

## Etapas

1. **Selecionar vínculo atual**
2. **Informar motivo e data de encerramento**
3. **Selecionar substituto**
4. **Selecionar função**
5. **Definir início do novo vínculo**
6. **Comparar composição antes e depois**
7. **Confirmar operação composta**
8. **Mostrar recibo**

## Regras

- Encerramento e criação do novo vínculo devem ocorrer na mesma transação.
- Substituto deve estar ativo e pertencer ao município.
- O novo vínculo não pode ser criado se a validação da equipe falhar.
- A auditoria deve registrar as duas alterações com referência à mesma jornada.

## Critérios de aceite

- Falha em qualquer parte desfaz toda a operação.
- O resumo mostra quem sai, quem entra, função e datas.
- O recibo mostra o vínculo encerrado e o novo vínculo criado.

# 9. Jornada de cadastrar ou atualizar microárea

## Entrada

Cards:

- “Cadastrar microárea”;
- “Atualizar ou inativar microárea”;
- pendência de microárea sem equipe;
- item selecionado no mapa ou na busca.

## Etapas

1. **Localizar microárea ou iniciar cadastro**
2. **Informar código e nome**
3. **Informar população de referência**
4. **Selecionar equipe opcional**
5. **Validar código, município e equipe**
6. **Revisar**
7. **Confirmar**
8. **Mostrar recibo**

## Regras

- Código deve ser único dentro da equipe conforme constraint existente.
- População não pode ser negativa.
- Equipe deve pertencer ao mesmo município.
- Equipe inativa não deve ser destino de nova microárea.
- Inativação deve exigir motivo e mostrar o impacto operacional.

## Critérios de aceite

- O operador pode cadastrar a microárea sem equipe somente quando a regra permitir.
- Uma microárea sem equipe gera pendência acionável.
- Alterações de código, nome e população aparecem na revisão.
- Auditoria registra antes e depois.

# 10. Jornada de vincular microárea a equipe

## Entrada

- “Vincular microárea a uma equipe”;
- ação em microárea sem equipe;
- ação em equipe selecionada.

## Etapas

1. **Selecionar microárea**
2. **Conferir situação atual**
3. **Selecionar equipe de destino**
4. **Validar município, unidade e situação da equipe**
5. **Informar motivo**
6. **Revisar alteração**
7. **Confirmar**
8. **Mostrar recibo**

## Regras

- A equipe deve pertencer ao mesmo município da microárea.
- Código não pode entrar em conflito com outra microárea da equipe.
- A operação deve alterar somente o vínculo necessário.
- A alteração deve gerar auditoria de transferência quando houver equipe anterior.

# 11. Jornada de transferir microárea entre equipes

## Entrada

- “Transferir microárea entre equipes”;
- ação sobre uma microárea já vinculada;
- resultado de pendência de reorganização territorial.

## Etapas

1. **Selecionar microárea**
2. **Mostrar origem**
   - equipe;
   - unidade;
   - município;
   - população de referência.
3. **Escolher destino**
4. **Validar destino**
5. **Informar motivo da transferência**
6. **Mostrar impacto**
7. **Confirmar**
8. **Executar transação**
9. **Mostrar recibo**

## Impacto que deve ser exibido

- equipe que perde a microárea;
- equipe que recebe a microárea;
- unidade de origem e destino;
- alteração da contagem de microáreas;
- população de referência afetada;
- profissional ACS relacionado, se houver regra aplicável.

## Regras

- Origem e destino devem estar no mesmo município, salvo futura jornada específica de mudança municipal.
- Destino deve estar ativo.
- A função `health_foundation_validate_scope()` deve continuar protegendo a operação no banco.
- O motivo deve ser obrigatório.
- A auditoria deve preservar `before_data` e `after_data`.

## Critérios de aceite

- Não é possível confirmar sem equipe de destino e motivo.
- O resumo diferencia claramente origem e destino.
- A operação é atômica.
- A auditoria pode ser aberta diretamente do recibo.
- A contagem da Mesa é atualizada após a conclusão.

# 12. Jornada de pendências territoriais

## Objetivo

Ativar o card hoje bloqueado e transformá-lo no principal ponto de saneamento do módulo.

## Tipos iniciais de pendência

- `unidade_sem_equipe`;
- `equipe_sem_profissional`;
- `profissional_sem_equipe`;
- `microarea_sem_equipe`;
- `microarea_com_equipe_inativa`;
- `vinculo_expirado`;
- `vinculo_sem_funcao`;
- `cnes_ausente`;
- `ine_ausente`;
- `populacao_ausente`;
- `inconsistencia_municipio`;
- `equipe_sem_estabelecimento`.

## Etapas

1. **Escolher tipo de pendência**
2. **Listar registros afetados**
3. **Selecionar registro**
4. **Explicar a pendência**
5. **Oferecer solução disponível**
6. **Executar ou abrir a jornada relacionada**
7. **Recalcular a pendência**
8. **Mostrar resultado**

## Contrato de pendência

```ts
type TerritoryIssue = {
  id: string;
  type: string;
  severity: "critical" | "warning" | "info";
  entityType: string;
  entityId: string;
  title: string;
  detail: string;
  solution: string;
  action: TerritoryJourneyType | "retaguarda" | null;
  createdAt?: string;
};
```

## Regras

- Pendência sem solução implementada deve explicar o bloqueio e abrir a retaguarda correspondente.
- A pendência deve desaparecer somente após nova consulta confirmar a correção.
- O operador deve poder filtrar por severidade, unidade, equipe e tipo.
- O contador da Mesa deve usar a mesma fonte da lista detalhada.

## Critérios de aceite

- O card deixa de ser tratado como indisponível quando existir fonte e ação implementadas.
- Cada tipo possui teste de regra.
- Cada pendência possui destino.
- A correção retorna ao mesmo contexto sempre que possível.

# 13. Jornada de investigação da auditoria

## Entrada

- card “Investigar auditoria de microáreas”;
- botão “Ver auditoria” no recibo;
- pendência ou alteração recente.

## Etapas

1. **Filtrar eventos**
2. **Selecionar evento**
3. **Ver estado anterior e posterior**
4. **Ver operador, data, motivo e entidade**
5. **Abrir entidade relacionada**
6. **Iniciar correção, se autorizada**
7. **Registrar nova operação relacionada**

## Regras

- A auditoria é somente leitura por padrão.
- Correções devem iniciar uma nova jornada, nunca editar o evento antigo.
- O acesso deve respeitar a policy `municipal_audit_events_read`.
- Eventos de microáreas devem ser destacados como transferências quando `team_id` mudar.

## Critérios de aceite

- O operador consegue diferenciar criação, alteração, transferência e exclusão.
- A comparação mostra campos relevantes com valores anteriores e novos.
- O evento abre a microárea ou equipe relacionada.
- O sistema não permite apagar ou modificar evento de auditoria.

# 14. Jornada de busca territorial

## Entrada

- botão de busca na Mesa;
- atalho de teclado, seguindo `Ctrl+K` da Mesa de Compras.

## Fontes pesquisadas

- unidades por nome, CNES e endereço;
- equipes por nome e INE;
- profissionais por nome, CNS, CPF e CBO;
- microáreas por código e nome.

## Resultado

Cada resultado deve mostrar:

- tipo do registro;
- nome principal;
- unidade ou equipe relacionada;
- situação;
- pendência relevante, se houver;
- próxima jornada possível.

## Critérios de aceite

- A busca consulta o servidor para termos com pelo menos dois caracteres.
- O resultado respeita o escopo do usuário.
- O operador pode abrir uma jornada contextual diretamente do resultado.
- A busca não expõe CPF ou CNS completos em contexto indevido.

# 15. Jornada de catálogos

A seção de Catálogos deve começar como consulta operacional. A edição deve ser uma etapa posterior e restrita.

## Consultas

- tipos de equipe;
- funções profissionais;
- categorias profissionais;
- tipos de estabelecimento;
- motivos de transferência;
- motivos de encerramento de vínculo.

## Se a edição for liberada

Implementar jornadas para:

- criar item de catálogo;
- atualizar item;
- inativar item;
- reativar item.

Toda alteração deve preservar referências históricas. Um item usado em vínculos existentes não deve ser excluído.

# 16. Banco de dados e RPCs

## RPCs de leitura

Criar funções ou views controladas para:

- resumo da Mesa;
- lista paginada de pendências;
- busca territorial;
- composição de equipe;
- situação consolidada do profissional;
- histórico de microárea.

## RPCs de escrita

Priorizar:

- `health_create_or_update_establishment`;
- `health_set_establishment_status`;
- `health_create_or_update_team`;
- `health_set_team_status`;
- `health_create_or_update_professional`;
- `health_set_professional_status`;
- `health_assign_professional`;
- `health_close_professional_assignment`;
- `health_replace_professional_assignment`;
- `health_create_or_update_microarea`;
- `health_set_microarea_status`;
- `health_assign_microarea`;
- `health_transfer_microarea`.

Os nomes podem ser adaptados ao padrão do repositório. Cada RPC deve:

- validar usuário autenticado;
- validar papel e escopo;
- validar estado atual;
- validar município;
- validar entidades relacionadas;
- executar em transação;
- registrar auditoria;
- retornar resultado canônico.

As RPCs de substituição e transferência devem ser as primeiras operações compostas a serem criadas.

# 17. Testes obrigatórios

## Testes puros

Criar `territoryJourney.test.ts` cobrindo:

- criação de cada tipo de jornada;
- etapas visíveis;
- atualização de contexto;
- expiração;
- serialização e restauração;
- descarte de contexto inválido;
- classificação de pendências;
- validação de conflito de vínculo;
- validação de transferência;
- mensagens amigáveis de erro.

## Testes de componente

Criar ou ampliar testes para:

- abertura de cada card;
- etapa de confirmação;
- cancelamento;
- retomada;
- recibo;
- bloqueio com solução;
- retorno à pendência original;
- acessibilidade de foco e `aria-live`;
- falha de rede sem falsa conclusão.

## Testes de integração

Validar:

- RLS para gestor territorial;
- RLS para administrador da fundação;
- bloqueio para usuário sem escopo;
- transferência entre equipes do mesmo município;
- rejeição de município incompatível;
- auditoria antes e depois;
- atomicidade da substituição de profissional;
- reconsulta das pendências após correção.

## Comandos de validação

Executar pelo menos:

```bash
pnpm check
pnpm test
pnpm build:static
pnpm exec prettier --check client/src/lib/territoryJourney.ts client/src/components/territory
 git diff --check
```

# 18. Plano de entrega por fases

## Fase 6A — Contrato e infraestrutura

Entregas:

- `territoryJourney.ts`;
- persistência local e retomada;
- console compartilhado;
- tipos de resultado;
- tratamento de erros;
- testes puros.

Pronto quando:

- uma jornada de demonstração percorre etapas, salva, retoma, confirma e exibe recibo;
- nenhuma operação real é gravada pela jornada de demonstração.

## Fase 6B — Pendências e resumo operacional

Entregas:

- resumo server-side;
- modelo de pendência;
- consultas paginadas;
- card de pendências ativo;
- filtros e prioridades;
- testes de classificação.

Pronto quando:

- o operador consegue abrir uma pendência;
- cada pendência tem uma solução ou destino de retaguarda;
- os contadores da Mesa e a lista usam a mesma fonte.

## Fase 6C — Microáreas e transferências

Entregas:

- cadastrar/atualizar microárea;
- vincular microárea;
- transferir microárea;
- RPC transacional;
- auditoria contextual;
- recibo.

Pronto quando:

- uma transferência é atômica;
- origem, destino e motivo aparecem na confirmação;
- a auditoria registra antes e depois;
- a pendência é recalculada após a operação.

## Fase 6D — Profissionais e equipes

Entregas:

- cadastrar/atualizar profissional;
- criar/atualizar equipe;
- vincular profissional;
- encerrar vínculo;
- substituir profissional;
- composição da equipe.

Pronto quando:

- a equipe mostra integrantes e vigências;
- substituição não gera estado intermediário inválido;
- o histórico permanece preservado;
- pendências de equipe e profissional são atualizadas.

## Fase 6E — Unidades e manutenção cadastral

Entregas:

- cadastrar/atualizar unidade;
- inativar/reativar unidade;
- busca de unidade;
- correção de CNES e endereço;
- impactos sobre equipes.

Pronto quando:

- a unidade possui jornada completa;
- inativação mostra impacto;
- o operador pode voltar às equipes afetadas.

## Fase 6F — Busca, mapa e auditoria avançada

Entregas:

- busca global;
- investigação de auditoria;
- links contextuais;
- mapa conectado às entidades;
- filtros por pendência.

Pronto quando:

- uma busca abre uma jornada adequada;
- auditoria abre a entidade relacionada;
- o mapa não exibe coordenada inventada;
- os dados geográficos têm fonte e regra definidas.

# 19. Critérios finais de aceite do módulo

O módulo será considerado equivalente às Mesas de Compras e Biblioteca quando:

- todos os cards ativos iniciarem jornadas ou abrirem uma retaguarda explicitamente justificada;
- nenhuma operação composta depender de edição manual em múltiplas telas;
- as jornadas exibirem etapas, restrições, confirmação e resultado;
- jornadas longas puderem ser retomadas;
- a Mesa apresentar pendências server-side acionáveis;
- transferências e encerramentos tiverem motivo e auditoria;
- o banco repetir as validações críticas do cliente;
- erros mostrarem solução ou próximo destino;
- as operações forem cobertas por testes puros, de componente e integração;
- o módulo preservar acessibilidade, RLS, histórico e idempotência.

# 20. Ordem recomendada para o próximo agente

O agente que implementar o plano deve executar nesta ordem:

1. Ler `territoryJourney.ts` inexistente como tarefa de criação e comparar os contratos de Compras e Biblioteca.
2. Mapear as tabelas, policies, triggers, RPCs e constraints atuais de Saúde.
3. Definir e testar o resumo server-side e o contrato de pendências.
4. Criar a infraestrutura da jornada sem alterar ainda as operações existentes.
5. Implementar a jornada de transferência de microárea.
6. Implementar o painel de pendências e ligá-lo à transferência de microárea.
7. Implementar vinculação, encerramento e substituição de profissional.
8. Implementar cadastro e manutenção de equipes.
9. Implementar cadastro e manutenção de unidades e profissionais.
10. Implementar busca global, auditoria contextual e integração do mapa.
11. Executar os testes completos, revisar RLS e validar o comportamento em viewport pequeno e desktop.
12. Atualizar a documentação com o que foi implementado e o que permanecer pendente.

Cada fase deve terminar com código compilável, testes passando e uma Mesa que não anuncie como concluída uma jornada ainda não suportada pelo servidor.
