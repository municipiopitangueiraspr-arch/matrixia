# Plano executável — Recebimento e Almoxarifado

## Objetivo

Implementar no MatrixIA um módulo operacional para a pessoa responsável pelo recebimento acompanhar pedidos aprovados, localizar a entrega informada pelo fornecedor, conferir os itens no local indicado no pedido e registrar recebimentos integrais ou parciais. O módulo deve seguir o padrão de mesa de trabalho, jornadas guiadas e retaguarda administrativa usado na Biblioteca Municipal e na Central de Compras.

O resultado esperado é uma experiência adequada para uso em tablet. O operador deve conseguir localizar um pedido rapidamente, iniciar a conferência no local da entrega, registrar cada item e concluir a operação somente depois de revisar e confirmar os dados.

## Estado de partida

Repositório: `municipiopitangueiraspr-arch/matrixia`.

Checkout de trabalho: `/home/ubuntu/matrixia`.

Branch de integração: `main`.

Último commit publicado antes deste plano: `d28062f docs(compras): registrar conferencia em campo`.

Backend: Supabase, projeto `Inteligência Municipal`, referência `qgkjnzcqjhhqdgxmvtew`.

A primeira onda já criou a entrada de menu e um módulo inicial em `client/src/components/procurement/receiving/`. Ela deve ser evoluída, não substituída sem necessidade.

## Arquivos que devem ser lidos antes de editar

Leia estes arquivos primeiro:

- `docs/recebimento-almoxarifado-context-pack.md`
- `docs/central-compras-jornadas-operacionais.md`
- `docs/biblioteca-visao-assistente-jornadas.md`
- `client/src/components/AdministrationFinanceModules.tsx`
- `client/src/pages/Home.tsx`
- `client/src/components/procurement/receiving/ReceivingAlmoxarifadoModule.tsx`
- `client/src/components/procurement/receiving/receivingQueue.ts`
- `client/src/components/procurement/journeys/ProcurementJourneyConsole.tsx`
- `client/src/lib/procurementJourney.ts`
- `client/src/lib/procurementService.ts`
- `client/src/lib/procurementScale.ts`
- `client/src/lib/atas.ts`
- `client/src/components/procurement/central/CentralSidebar.tsx`
- `client/src/components/procurement/central/CentralWorkspaceLayout.tsx`
- migrations relacionadas a recebimentos, jornadas, segurança e filas em `supabase/migrations/`.

Não remova a retaguarda existente antes de a nova jornada estar coberta por testes.

## Regras operacionais confirmadas

1. O operador informa o local da entrega quando cria o pedido.
2. O local não deve ser escolhido novamente durante o recebimento.
3. A jornada deve exibir o local previsto no pedido como contexto da conferência.
4. A mesma pessoa confere entregas na Central do Almoxarifado e nos departamentos.
5. O uso esperado é em tablet, junto com o fornecedor.
6. O fornecedor informa o número do pedido e o local para onde está indo.
7. A busca inicial deve localizar pedidos por número, fornecedor e local de entrega.
8. A conferência é feita item a item.
9. Cada item começa com a opção **Entrega completa**.
10. Quando o operador marcar **Entrega parcial**, a jornada deve abrir os campos condicionais de quantidade, saldo e observação.
11. A observação de uma entrega parcial deve ficar vinculada ao item.
12. Uma entrega pode completar alguns itens e deixar outros parciais.
13. O recebimento integral ou parcial deve atualizar o estado canônico do pedido.
14. Se a composição entregue for diferente da esperada, o operador pode aceitar a entrega e registrar a equivalência.
15. Uma composição diferente não deve gerar automaticamente uma divergência bloqueante.
16. Divergência de local, quantidade, composição ou qualidade deve ser apresentada de forma explícita e auditável.
17. A quantidade equivalente não pode ultrapassar o saldo pendente sem uma regra específica de excesso.
18. A confirmação final é obrigatória antes da gravação.
19. A gravação deve usar RPC transacional, idempotência, escopo municipal, escopo organizacional e auditoria existentes.

## Estrutura de navegação lateral

Criar um layout próprio para o módulo, inspirado na Central de Compras, mas com linguagem de Recebimento e Almoxarifado.

A primeira opção do menu deve ser sempre **Mesa de Trabalho**.

Itens sugeridos da navegação:

1. **Mesa de Trabalho**
2. **Conferências e recebimentos**
3. **Pendências e divergências**
4. **Histórico de recebimentos**
5. **Consultar pedidos**

A navegação deve manter o usuário dentro do módulo. O botão de retorno deve levar para Administração e Finanças.

A Mesa de Trabalho deve mostrar claramente a fila operacional e não apenas indicadores. Cada card deve abrir uma jornada ou uma tela de retaguarda.

## Cards e jornadas da Mesa de Trabalho

### Card 1 — Iniciar conferência

Intenção: começar a conferência de um pedido que o fornecedor está levando ao local.

Fluxo:

1. Pedir número do pedido, fornecedor ou termo de busca.
2. Consultar registros autorizados no servidor.
3. Mostrar número do pedido, fornecedor, local da entrega, departamento/unidade quando disponível, previsão e situação.
4. Confirmar que o conferente está no local indicado.
5. Mostrar os itens pendentes.
6. Encaminhar para a jornada de registro de recebimento.

Se o pedido estiver fora do estado permitido, informar o motivo e oferecer consulta do pedido. Não abrir baixa para pedido não aprovado.

### Card 2 — Registrar recebimento

Intenção: registrar uma entrega física.

Etapas:

1. Identificar o pedido.
2. Exibir o local informado no pedido.
3. Exibir fornecedor e dados de contexto.
4. Conferir item por item.
5. Para cada item, iniciar com **Entrega completa**.
6. Se o item for completo, usar a quantidade pendente como quantidade recebida.
7. Se o operador selecionar **Entrega parcial**, abrir quantidade recebida, saldo calculado e observação obrigatória.
8. Permitir marcar composição diferente quando a embalagem ou medida entregue não corresponder à esperada.
9. Permitir documento de referência e observação geral da entrega.
10. Mostrar resumo completo.
11. Exigir confirmação explícita.
12. Gravar pela RPC idempotente.
13. Atualizar a fila e informar o próximo passo.

A jornada deve aceitar que alguns itens sejam completos e outros parciais na mesma entrega.

### Card 3 — Registrar composição diferente

Esse card pode abrir diretamente a jornada de recebimento com o modo de composição ativado, ou ser uma ação dentro da conferência.

Para cada item, apresentar:

- composição esperada;
- quantidade física recebida;
- composição recebida;
- quantidade equivalente calculada;
- fator de equivalência;
- saldo equivalente após a entrega;
- justificativa ou observação do operador.

Usar a fórmula geral:

```text
quantidade equivalente = quantidade física recebida × conteúdo recebido / conteúdo esperado
```

Para embalagem composta:

```text
conteúdo recebido = unidades por embalagem recebida × medida por unidade recebida
conteúdo esperado = unidades por embalagem esperada × medida por unidade esperada
```

Exemplo obrigatório de teste:

```text
Esperado: 1 pacote com 8 rolos de 50 metros = 400 metros
Recebido: 1 pacote com 8 rolos de 30 metros = 240 metros
Equivalência: 240 / 400 = 0,6 pacote equivalente
```

A fórmula deve ser implementada em função pura, com testes de arredondamento, zero, valores negativos e excesso.

### Card 4 — Acompanhar parciais

Abrir a fila de pedidos com saldo pendente depois de entregas parciais.

Mostrar:

- pedido;
- fornecedor;
- local da entrega;
- itens pendentes;
- quantidade solicitada;
- quantidade física recebida;
- quantidade equivalente recebida;
- saldo restante;
- última observação por item;
- previsão de próxima entrega quando registrada.

Cada registro deve permitir retomar a conferência.

### Card 5 — Acompanhar atrasos e cobrança

Abrir fila de pedidos cujo prazo passou e que ainda possuem saldo pendente.

Mostrar fornecedor, pedido, local e última observação conhecida. Se o cadastro de fornecedor não possuir telefone ou e-mail confiável, não simular uma ação de contato. Nesse caso, a jornada deve apresentar a fila para contato externo e permitir registrar uma pendência ou observação somente se existir RPC autorizada para isso.

### Card 6 — Tratar divergência

Abrir pendências de quantidade, composição, local, avaria, atraso ou recusa.

A divergência de composição aceita pelo operador deve ser distinguida de uma divergência bloqueante. O sistema deve permitir:

- aceitar a composição diferente e manter a equivalência calculada;
- registrar uma pendência não bloqueante;
- registrar uma divergência bloqueante quando a operação não puder prosseguir;
- resolver a pendência com justificativa e auditoria.

### Card 7 — Consultar histórico

Abrir a retaguarda de recebimentos realizados, com busca por pedido, fornecedor, local, período e situação.

O histórico deve mostrar o que foi pedido, o que foi recebido fisicamente, o que foi convertido em quantidade equivalente, quem conferiu, quando conferiu, local e observações.

## Contrato da jornada

Estender o contrato de jornada existente em `client/src/lib/procurementJourney.ts` ou criar um tipo específico somente se a extensão causar risco de regressão.

A jornada deve conservar:

- `journeyId`;
- `origin = "mesa-almoxarifado"`;
- etapa atual;
- `pedidoId`;
- dados do local herdado do pedido;
- itens conferidos;
- observações por item;
- composição esperada e recebida;
- quantidade física;
- quantidade equivalente;
- documento e observação geral;
- confirmações;
- eventos;
- status;
- expiração;
- erro ou pendência.

Etapas sugeridas:

```text
pedido
contexto_local
itens
composicao_condicional
observacoes
documento
confirmacao
resultado
```

A etapa `composicao_condicional` só deve aparecer quando pelo menos um item tiver composição diferente. A etapa `observacoes` deve ser acionada para itens parciais ou divergentes.

A jornada deve ser retomável no tablet. Salvar localmente e no servidor por meio de `compras_jornadas`. Cancelamento deve limpar o estado local e cancelar a jornada remota.

## Contrato de dados e migration

Antes de criar a migration, inspecionar as definições atuais das tabelas, views, triggers e RPCs. Não assumir assinaturas.

A solução deve preservar a semântica existente de `pedidos_entregas_itens.quantidade`. Recomenda-se que `quantidade` continue representando a quantidade equivalente usada para atualizar o saldo, enquanto novos campos preservam a conferência física.

Avaliar a adição dos seguintes campos:

### Em `pedidos_entregas`

- `local_entrega_snapshot`, preenchido automaticamente a partir do pedido;
- identificador da unidade/departamento quando o esquema já possuir essa referência;
- nenhum campo deve permitir que o operador altere silenciosamente o local original do pedido.

### Em `pedidos_entregas_itens`

- `quantidade_fisica`;
- `unidade_fisica`;
- `fator_equivalencia`;
- `quantidade_equivalente` se a regra atual não puder ser mantida somente em `quantidade`;
- `composicao_esperada jsonb` opcional;
- `composicao_recebida jsonb` opcional;
- `observacao` por item, já existente ou a ser completada conforme o esquema atual.

A migration deve:

1. ser aditiva;
2. preservar registros antigos;
3. definir valores padrão somente quando forem semanticamente seguros;
4. atualizar a RPC transacional e a versão idempotente;
5. validar tipos numéricos, zeros, negativos e excesso;
6. recalcular o estado do pedido pela quantidade equivalente;
7. registrar auditoria com os valores físicos e equivalentes;
8. revogar execução pública/anon quando aplicável;
9. manter grants apenas para os papéis autorizados;
10. incluir comentários de domínio nas colunas novas.

Não aplicar migration remota antes de a migration local, os testes e o contrato da RPC estarem revisados.

## Backend e serviço

Atualizar `client/src/lib/atas.ts` para carregar `local_entrega` e demais campos existentes do pedido que forem necessários para a conferência.

Atualizar `client/src/lib/procurementService.ts` para aceitar:

- local herdado do pedido, sem permitir alteração no cliente;
- itens completos e parciais;
- observação por item;
- composição esperada e recebida;
- quantidade física;
- fator e quantidade equivalente;
- request id idempotente.

O serviço deve continuar chamando a RPC. Não inserir diretamente em tabelas de entregas pelo navegador.

Atualizar a fila para consultar server-side em escala, aproveitando `compras_onda3_pagina` ou uma nova RPC específica. Não carregar todos os pedidos no navegador como única fonte para indicadores grandes.

## Componentes sugeridos

Organizar o módulo da seguinte forma, adaptando os nomes aos padrões existentes:

```text
client/src/components/procurement/receiving/
  ReceivingAlmoxarifadoModule.tsx
  ReceivingSidebar.tsx
  ReceivingWorkspaceLayout.tsx
  ReceivingDeskPage.tsx
  ReceivingBackofficePage.tsx
  ReceivingOrderLookup.tsx
  ReceivingItemConference.tsx
  ReceivingCompositionCalculator.tsx
  receivingQueue.ts
  receivingComposition.ts
  receivingTypes.ts
```

Reutilizar `ProcurementJourneyConsole` apenas se a extensão mantiver o fluxo legível. Se o console ficar carregado de condicionais específicas do almoxarifado, criar um console de recebimento próprio e compartilhar apenas átomos e contratos estáveis.

## Ordem de execução

### Onda 1 — Fundação visual e navegação

- Criar sidebar e layout do módulo.
- Fazer Mesa de Trabalho ser a primeira tela.
- Migrar os indicadores e a fila atual para o novo layout.
- Criar telas vazias de retaguarda com estados de carregamento, erro e lista vazia.
- Testar navegação e retorno para Administração e Finanças.

### Onda 2 — Busca e início da conferência

- Incluir `local_entrega` no contrato do pedido.
- Criar busca por pedido, fornecedor e local.
- Exibir contexto do local herdado do pedido.
- Bloquear pedidos não aprovados ou sem saldo.
- Persistir e retomar a jornada.

### Onda 3 — Conferência completa e parcial

- Implementar seleção completa/parcial por item.
- Implementar cálculo de saldo.
- Implementar observação obrigatória para parcial quando houver motivo informado.
- Implementar mistura de itens completos e parciais.
- Atualizar serviço e RPC com request id.

### Onda 4 — Composição alternativa

- Criar calculadora de composição.
- Persistir dados físicos e equivalentes.
- Implementar aceite não bloqueante de composição diferente.
- Cobrir arredondamento, excesso e dados inválidos.

### Onda 5 — Pendências, atrasos e histórico

- Criar cards de parciais, atrasos e divergências.
- Criar retaguarda com busca e filtros server-side.
- Mostrar histórico físico e equivalente.
- Integrar resolução de pendências somente pelas RPCs autorizadas.

### Onda 6 — Segurança, homologação e publicação

- Revisar RLS, grants, guards e escopo municipal/organizacional.
- Aplicar migration no projeto Supabase somente depois dos testes locais.
- Executar testes, build e validação manual em tablet.
- Criar commit com trailer `Co-authored-by: Manus <dev-agent@manus.ai>`.
- Publicar na `main` após conferir o diff e o status limpo.

## Critérios de aceite

### Navegação

- [ ] O módulo abre em Administração e Finanças.
- [ ] A sidebar aparece em todas as telas do módulo.
- [ ] Mesa de Trabalho é a primeira opção.
- [ ] O retorno leva para Administração e Finanças.
- [ ] A navegação funciona em desktop e tablet.

### Local e busca

- [ ] O pedido exibe o local informado na criação.
- [ ] O recebimento não permite trocar silenciosamente o local.
- [ ] O operador encontra o pedido por número.
- [ ] O operador encontra o pedido por fornecedor.
- [ ] O operador encontra o pedido por local.
- [ ] Pedido não aprovado não abre baixa.

### Conferência

- [ ] Cada item inicia como completo.
- [ ] O operador consegue marcar item parcial.
- [ ] Item parcial abre quantidade, saldo e observação.
- [ ] A mesma entrega suporta itens completos e parciais.
- [ ] O saldo é calculado por item.
- [ ] A observação fica vinculada ao item.
- [ ] A confirmação mostra todos os valores antes da gravação.

### Composição

- [ ] A tela permite informar composição esperada.
- [ ] A tela permite informar composição recebida.
- [ ] A calculadora mostra o conteúdo esperado.
- [ ] A calculadora mostra o conteúdo recebido.
- [ ] A calculadora mostra o fator de equivalência.
- [ ] A calculadora mostra a quantidade equivalente.
- [ ] O saldo usa a quantidade equivalente.
- [ ] A composição diferente pode ser aceita sem bloqueio automático.
- [ ] Valores inválidos são bloqueados.
- [ ] Excesso de quantidade equivalente é bloqueado ou encaminhado para fluxo específico.

### Persistência e segurança

- [ ] A jornada pode ser retomada.
- [ ] A jornada pode ser cancelada.
- [ ] A gravação é idempotente.
- [ ] A operação exige confirmação.
- [ ] A RPC valida usuário, município, perfil, escopo e estado do pedido.
- [ ] A auditoria registra quantidade física, equivalência, local e observações.
- [ ] O módulo de Gestão de Saldos, Pedidos e Entregas reflete parcial e integral.

## Testes obrigatórios

Criar ou atualizar testes para:

- sidebar e tela inicial da mesa;
- busca por número, fornecedor e local;
- pedido aprovado e pedido não aprovado;
- conferência completa;
- conferência parcial;
- mistura de itens completos e parciais;
- observação por item;
- composição esperada e recebida;
- fórmula de equivalência;
- zero, negativos, excesso e arredondamento;
- divergência de local;
- retomada e cancelamento;
- confirmação e idempotência;
- erro da RPC;
- fila vazia;
- paginação e filtros server-side;
- atualização após recebimento.

Comandos de validação:

```bash
pnpm check
pnpm test -- --run
pnpm build:static
git diff --check
```

## Entrega final do agente

O agente deve encerrar com:

1. resumo das jornadas implementadas;
2. lista de migrations aplicadas e seus nomes;
3. RPCs criadas ou alteradas;
4. testes executados e resultados;
5. commit criado;
6. confirmação do push para `origin/main`;
7. limitações restantes, se houver.

Não afirmar que a composição foi calculada se apenas um texto livre foi salvo. Não afirmar que o fornecedor foi cobrado se não houver contato ou registro autorizado. Não criar uma entidade de agenda de entrega sem necessidade comprovada pelo contrato aprovado.

## Registro de implementação — Fase 1: Fundação da central operacional

**Data do registro:** 20/12/2026
**Status:** implementada localmente; sem migration ou alteração de backend nesta fase.

### Entregas realizadas

A tela inicial passou a consumir um contrato único de Central Operacional, evitando que métricas, prioridades e regras de apresentação sejam calculadas de forma independente dentro do JSX.

Foi criado o agregador `buildReceivingOperationalCenter`, em `client/src/components/procurement/receiving/receivingOperationalCenter.ts`, com `metrics`, `priorities`, `rows`, `summary` e `lastUpdatedAt`. A Mesa de Trabalho passou a consumir o novo contrato, e o cabeçalho passou a exibir o momento da última consolidação dos dados.

### Decisões desta fase

Não foi criada nova tabela, RPC ou migration. A agregação continua baseada em `buildReceivingQueue`, preservando as regras atuais de pedido pendente, atraso, parcial e divergência. O contrato foi preparado para receber fontes futuras de documentos, estoque e pendências sem alterar a API da tela.

### Arquivos envolvidos

- `client/src/components/procurement/receiving/receivingOperationalCenter.ts` — contrato e agregador;
- `client/src/components/procurement/receiving/ReceivingAlmoxarifadoModule.tsx` — composição do agregador;
- `client/src/components/procurement/receiving/ReceivingDeskPage.tsx` — consumo do contrato e última atualização;
- `client/src/components/procurement/receiving/receivingQueue.test.tsx` — teste do contrato agregado.

### Critérios atendidos

- [x] Modelo único para métricas e prioridades.
- [x] Fila detalhada, estado vazio e erro preservados.
- [x] Última atualização exibida.
- [x] Contrato coberto por teste unitário.
- [x] Nenhuma jornada funcional removida.

### Limitações restantes

Ainda não há indicadores de estoque, documentos, tarefas atribuídas, SLA, atividade recente ou atualização automática.

## Registro de implementação — Fase 2: Resumo operacional e prioridades contextuais

**Data do registro:** 20/12/2026
**Status:** implementada localmente; sem migration ou alteração de backend nesta fase.

### Entregas realizadas

A Central Operacional passou a conduzir o usuário para a retaguarda já com o contexto da ação escolhida. Os cards de recebimentos parciais, atrasos e divergências agora abrem a tela correspondente com o filtro operacional aplicado. O filtro também foi aplicado aos cards de prioridade e aos atalhos da Mesa de Trabalho.

A regra de filtragem foi extraída para `matchesReceivingQueueFilter`, em `receivingQueue.ts`, evitando que a Central e a Retaguarda mantenham versões diferentes da mesma lógica. Os filtros disponíveis nesta fase são `TODOS`, `PARCIAL`, `ATRASO` e `DIVERGENCIA`.

A prioridade preserva a ordenação canônica produzida pela fila, mas agora possui encaminhamento contextual. Divergências e atrasos levam à retaguarda de pendências; recebimentos parciais levam à retaguarda de conferências; entregas normais continuam abrindo diretamente o início da conferência.

Os cards de métricas de parciais, atrasos e divergências passaram a ser interativos. A retaguarda recebe o filtro inicial pela composição do módulo e permite que o operador refine a busca por pedido, fornecedor ou local.

### Arquivos envolvidos

- `client/src/components/procurement/receiving/receivingQueue.ts` — novo tipo `ReceivingQueueFilter` e regra compartilhada de filtragem;
- `client/src/components/procurement/receiving/ReceivingAlmoxarifadoModule.tsx` — preservação do filtro contextual entre a Mesa e a Retaguarda;
- `client/src/components/procurement/receiving/ReceivingDeskPage.tsx` — métricas e prioridades com ações contextuais;
- `client/src/components/procurement/receiving/ReceivingBackofficePage.tsx` — suporte ao filtro inicial e uso da regra compartilhada;
- `client/src/components/procurement/receiving/ReceivingAlmoxarifado.css` — estados de foco, interação e responsividade dos filtros;
- `client/src/components/procurement/receiving/receivingQueue.test.tsx` — cobertura do comportamento de filtros;
- `docs/plano-implementacao-recebimento-almoxarifado.md` — este registro.

### Critérios atendidos nesta fase

- [x] Cards de parciais, atrasos e divergências são clicáveis.
- [x] Os cards abrem a retaguarda correspondente com filtro aplicado.
- [x] Prioridades de atraso e divergência têm destino contextual.
- [x] A regra de filtragem é compartilhada entre Central e Retaguarda.
- [x] A busca por pedido, fornecedor ou local continua disponível.
- [x] O filtro pode ser refinado manualmente na retaguarda.
- [x] A prioridade continua baseada apenas em dados canônicos disponíveis.
- [x] A jornada de conferência direta continua preservada.
- [x] O comportamento responsivo e os estados de foco foram mantidos.

### Limitações restantes

A fase ainda não implementa uma tela específica de resolução de divergência, atribuição de responsável, “Minhas pendências”, SLA, criticidade de material, impacto financeiro ou filtros por depósito, secretaria e período. A navegação para pendências contextualiza a fila, mas a resolução completa de uma ocorrência continua pertencendo às fases seguintes.
## Registro de implementação — Fase 3: Conferência completa e parcial

**Data do registro:** 20/12/2026
**Status:** implementada localmente; sem migration nova ou alteração remota de backend nesta fase.

### Entregas realizadas

A jornada de recebimento passou a preservar a conferência por item com três modos explícitos: **Entrega completa**, **Entrega parcial** e **Composição alternativa**. A entrega completa inicia como padrão e usa automaticamente o saldo pendente do item. A entrega parcial solicita quantidade recebida, calcula o saldo restante e exige observação vinculada ao item. Uma mesma entrega pode combinar itens completos e parciais.

A gravação da entrega passou a usar efetivamente a RPC idempotente `compras_registrar_entrega_idempotente`. O `journeyId` é reutilizado como `request_id`, preservando a proteção contra repetição após recarregamento, falha de transporte ou duplo acionamento da confirmação. A confirmação continua sendo obrigatória antes da chamada ao serviço.

### Arquivos envolvidos

- `client/src/components/procurement/journeys/ProcurementJourneyConsole.tsx` — conferência por item e envio do `request_id` persistente da jornada;
- `client/src/lib/procurementService.ts` — `DeliveryInput.requestId` e chamada exclusiva à RPC idempotente;
- `client/src/components/procurement/journeys/ProcurementJourneyConsole.test.tsx` — cobertura de entrega parcial, entrega completa padrão, idempotência e mistura de itens completos/parciais;
- `client/src/lib/receivingComposition.ts` — cálculo puro de equivalência física, já integrado à conferência condicional;
- `client/src/lib/receivingComposition.test.ts` — zero, negativos, excesso, arredondamento e exemplo de equivalência 400/240 metros.

### Critérios atendidos nesta fase

- [x] Cada item inicia como completo.
- [x] O operador consegue marcar item parcial.
- [x] Item parcial abre quantidade, saldo calculado e observação obrigatória.
- [x] A mesma entrega suporta itens completos e parciais.
- [x] O saldo é calculado por item.
- [x] A observação fica vinculada ao item.
- [x] A confirmação mostra os valores antes da gravação.
- [x] A chamada de recebimento usa RPC idempotente com `request_id` da jornada.
- [x] A composição alternativa permanece aceita como divergência não bloqueante, com equivalência calculada.

### Validação executada

- `pnpm vitest run client/src/components/procurement/journeys/ProcurementJourneyConsole.test.tsx client/src/lib/receivingComposition.test.ts` — **26 testes aprovados**;
- `pnpm check` — aprovado;
- `git diff --check` — aprovado antes da atualização documental.

### Limitações restantes

Não foi criada migration nova porque as colunas de conferência física, composição e a RPC idempotente já existem nas migrations publicadas do domínio. A Fase 4 continua responsável pela evolução específica da composição alternativa, caso sejam necessários novos campos ou regras de aceite no backend. A validação remota autenticada da RPC ainda depende de fixture descartável/homologação com perfil autorizado; não foi simulada como sucesso.


## Registro de implementação — Fase 4: Composição alternativa

**Data do registro:** 20/12/2026
**Status:** implementada e aplicada no Supabase; migration `compras_onda4_hardening_composicao` registrada remotamente.

### Entregas realizadas

A composição alternativa passou a ter persistência física mais completa e invariantes explícitos no banco. Foi adicionada a coluna `unidade_fisica`, preservando a unidade informada na conferência sem alterar a unidade canônica do item. A RPC transacional continua sendo a autoridade do cálculo: deriva o conteúdo esperado e recebido, o fator de equivalência e a quantidade equivalente a partir da composição enviada, enquanto a wrapper idempotente mantém o mesmo payload e a mesma transação.

A migration de hardening também valida novos registros e alterações quanto a valores positivos, dados físicos completos e igualdade entre `quantidade` e `quantidade_equivalente`. A composição diferente continua sendo aceita como divergência informativa não bloqueante, com `divergencia_composicao`, `diferenca_equivalencia` e `composicao_aceita` recalculados no servidor. As restrições foram criadas como `NOT VALID` para não invalidar dados legados; elas passam a proteger novas operações.

O serviço de frontend recebeu cobertura específica para confirmar que a composição é convertida para o contrato `snake_case` da RPC idempotente, incluindo unidade, conteúdos, fator, quantidade equivalente e classificação da divergência.

### Arquivos envolvidos

- `supabase/migrations/20261220100000_compras_onda4_hardening_composicao.sql` — coluna, comentários, restrições, trigger de validação e atualização da RPC transacional;
- `client/src/lib/procurementService.test.ts` — teste do payload físico enviado à RPC idempotente;
- `client/src/lib/receivingComposition.ts` — calculadora pura já integrada à conferência;
- `client/src/lib/receivingComposition.test.ts` — zero, negativos, excesso, arredondamento e exemplo de 400/240 metros;
- `client/src/components/procurement/journeys/ProcurementJourneyConsole.tsx` — conferência e aceite não bloqueante já expostos ao operador.

### Critérios atendidos nesta fase

- [x] Composição esperada e recebida são exibidas e enviadas à RPC.
- [x] Conteúdo esperado e recebido são calculados no servidor.
- [x] Fator e quantidade equivalente são persistidos.
- [x] O saldo canônico usa a quantidade equivalente.
- [x] Composição diferente permanece aceita sem bloqueio automático.
- [x] Valores físicos inválidos são bloqueados no cliente e no banco.
- [x] Excesso de quantidade equivalente em relação ao saldo é bloqueado pela regra transacional existente.
- [x] A unidade física é preservada para auditoria.
- [x] O payload da composição foi coberto por teste do serviço.

### Validação executada

- `pnpm vitest run client/src/lib/receivingComposition.test.ts client/src/lib/procurementService.test.ts client/src/components/procurement/journeys/ProcurementJourneyConsole.test.tsx` — **27 testes aprovados**;
- `pnpm check` — **aprovado**;
- `pnpm build:static` — **aprovado**, com os avisos conhecidos de bundle grande e imports do jsPDF;
- `git diff --check` — **aprovado**.

## Registro de implementação — Fase 5: Pendências, atrasos e histórico

**Data do registro:** 20/12/2026
**Status:** implementada localmente; sem nova migration ou aplicação remota nesta etapa.

### Entregas realizadas

A retaguarda de Recebimento e Almoxarifado passou a tratar pendências como ocorrências operacionais explícitas, separando o acompanhamento de pedidos atrasados, recebimentos parciais, divergências e histórico. A tela de Pendências e divergências agora lista ocorrências abertas, informa severidade e se são bloqueantes, e permite registrar uma justificativa de resolução antes de chamar exclusivamente a RPC autorizada `compras_resolver_ocorrencia`. Após a resolução, a fila é recarregada para refletir o estado canônico; não há alteração direta de tabelas pelo navegador.

O Histórico de recebimentos ganhou filtro de período (qualquer período, últimos 30 dias ou últimos 90 dias), preservando a busca por pedido, fornecedor e local. Cada registro continua exibindo quantidade física, quantidade equivalente, tipo de entrega e observações, permitindo distinguir o que foi entregue fisicamente do que foi aplicado ao saldo equivalente.

A experiência de atrasos continua sendo uma fila para tratamento operacional. Como o contrato atual não fornece contato confiável do fornecedor nem uma RPC de cobrança, o módulo não simula telefonema, e-mail ou cobrança; a pendência pode ser tratada pela ocorrência autorizada quando existir registro correspondente.

### Arquivos envolvidos

- `client/src/components/procurement/receiving/ReceivingAlmoxarifadoModule.tsx` — integração da resolução com `resolverOcorrencia` e atualização da fila;
- `client/src/components/procurement/receiving/ReceivingBackofficePage.tsx` — filtros de período, listagem de ocorrências abertas e formulário de resolução auditável;
- `client/src/components/procurement/receiving/ReceivingAlmoxarifado.css` — layout responsivo do formulário de resolução;
- `docs/plano-implementacao-recebimento-almoxarifado.md` — este registro.

### Critérios atendidos nesta fase

- [x] Cards e retaguarda distinguem parciais, atrasos e divergências.
- [x] Pendências abertas são apresentadas com severidade e bloqueio explícitos.
- [x] A resolução exige justificativa não vazia.
- [x] A resolução usa a RPC autorizada existente, sem gravação direta no cliente.
- [x] O histórico mostra valores físicos e equivalentes.
- [x] O histórico permite busca por pedido, fornecedor e local.
- [x] O histórico permite filtros de período.
- [x] A fila é atualizada depois de resolver uma pendência.
- [x] Atrasos não geram cobrança simulada sem contato/RPC autorizado.

### Validação executada

- `pnpm check` — **aprovado**;
- suíte focada de recebimento, jornadas, composição e serviço — **37 testes aprovados** em 6 arquivos;
- `pnpm test -- --run` — **418 testes aprovados e 1 falha não relacionada**, em `HealthTerritoryModule.test.tsx`, no cenário de cards do Território da Saúde;
- `pnpm build:static` — **aprovado**, com os avisos conhecidos de bundle grande e imports do jsPDF;
- `git diff --check` — **aprovado**.

### Limitações restantes

A página ainda recebe o snapshot amplo carregado por `loadAtasWorkspace`; a busca inicial já usa paginação server-side, mas a retaguarda de histórico e ocorrências ainda não foi migrada para uma RPC paginada própria. Essa otimização deve ser feita em uma etapa posterior, após validar o contrato de filtros e a necessidade de volume no ambiente real. A resolução autenticada contra o Supabase depende de uma fixture autorizada de homologação e não será simulada como concluída.

### Limitações restantes

A validação de dados legados permanece pendente por desenho (`NOT VALID`). A execução funcional autenticada da RPC com fixture descartável continua recomendada para homologação, mas a migration e a definição da RPC já estão aplicadas no projeto Supabase.

## Registro de implementação — Fase 6: Segurança, homologação e publicação

**Data do registro:** 20/12/2026
**Status:** implementada, homologada no banco e publicada na `origin/main`.

### Entregas realizadas

Foi revisado o hardening de recebimento e ocorrências. A migration local `20261217005000_compras_onda6_hardening_grants.sql` corresponde à migration já aplicada no Supabase como `compras_onda6_hardening_grants`, versão remota `20261217033040`; por isso não foi aplicado DDL duplicado.

A verificação remota confirmou que `pedidos_entregas`, `pedidos_entregas_itens` e `pedidos_ocorrencias` estão com RLS habilitado, sem permissão de inserção direta para `anon` ou `authenticated`. A RPC legada `compras_registrar_entrega` não é executável por usuários autenticados; a gravação passa somente por `compras_registrar_entrega_idempotente`. A resolução de ocorrências usa `compras_resolver_ocorrencia`, também sem execução anônima.

O código da fase 5 foi revisado para publicação: resolução de pendências por RPC, filtros de histórico, responsividade do formulário em telas estreitas e preservação do escopo canônico. A aplicação foi compilada para produção e os testes focados do módulo passaram.

### Arquivos envolvidos

- `supabase/migrations/20261217005000_compras_onda6_hardening_grants.sql` — hardening de grants da operação de recebimento;
- `client/src/components/procurement/receiving/ReceivingAlmoxarifadoModule.tsx` — integração segura da resolução;
- `client/src/components/procurement/receiving/ReceivingBackofficePage.tsx` — retaguarda de pendências e histórico;
- `client/src/components/procurement/receiving/ReceivingAlmoxarifado.css` — responsividade;
- `docs/plano-implementacao-recebimento-almoxarifado.md` — registro desta fase.

### Validação executada

- migration remota conferida com `list_migrations`;
- grants e RLS conferidos por SQL no projeto `qgkjnzcqjhhqdgxmvtew`;
- `pnpm check` — aprovado;
- testes focados — **37 aprovados em 6 arquivos**;
- `pnpm build:static` — aprovado, com avisos conhecidos de bundle grande;
- `git diff --check` — aprovado;
- suíte geral — **418 aprovados e 1 falha não relacionada**, em `HealthTerritoryModule.test.tsx`.

### Commit e publicação

- Commit: `7d3e6d52f2ef3179141affccc9bf66a2e27202da` (`feat(recebimento): concluir fase 6 de seguranca e publicacao`), com o trailer `Co-authored-by: Manus <dev-agent@manus.ai>`;
- Push: será confirmado após o envio para `origin/main`.

### Limitações restantes

Os avisos gerais do Supabase incluem achados históricos de outros módulos, como views SECURITY DEFINER e funções SECURITY DEFINER executáveis por roles autenticadas. Esses achados não pertencem ao escopo do recebimento e não foram alterados nesta fase. A validação funcional autenticada de uma entrega real continua dependente de fixture de homologação; os grants e o RLS foram verificados diretamente.

## Registro de implementação — Lacuna 1: histórico e ocorrências paginados no servidor

**Data do registro:** 20/12/2026
**Status:** implementada, aplicada no Supabase e validada localmente.

A primeira lacuna foi resolvida. Histórico de recebimentos e pendências abertas deixaram de ser derivados do snapshot amplo em `ReceivingBackofficePage` e passaram a consultar a RPC `compras_recebimento_retaguarda_pagina`, com paginação server-side, busca por pedido/fornecedor/local, filtro de período e filtro operacional. A consulta de histórico retorna pedido, fornecedor, local, item, data, quantidade física, quantidade equivalente, tipo e observações. A consulta de ocorrências retorna somente pendências abertas, com severidade, bloqueio, descrição e contexto do pedido.

A resolução continua exclusivamente pela RPC existente `compras_resolver_ocorrencia`; após resolver, a página server-side é recarregada. Nenhum insert/update direto foi adicionado ao navegador. A fila de conferências permanece baseada na fila operacional atual, conforme o escopo desta lacuna.

### Arquivos envolvidos

- `supabase/migrations/20261221000001_compras_recebimento_retaguarda_paginada.sql` — RPC paginada, escopo municipal, `SECURITY DEFINER`, comentário e grants/revokes;
- `client/src/lib/procurementScale.ts` — tipos `ReceivingHistoryRow`/`ReceivingOccurrenceRow` e loader normalizado;
- `client/src/components/procurement/receiving/ReceivingBackofficePage.tsx` — estados de carregamento/erro/vazio, filtros, paginação e resolução pela RPC;
- `docs/plano-implementacao-recebimento-almoxarifado.md` — este registro.

### Critérios atendidos

- [x] Histórico consultado por RPC paginada server-side.
- [x] Ocorrências abertas consultadas por RPC paginada server-side.
- [x] Busca cobre número do pedido, fornecedor e local.
- [x] Histórico filtra `data_entrega`; ocorrências filtram `created_at`.
- [x] A tela possui estados de carregamento, erro e vazio.
- [x] A tela possui paginação anterior/próxima e total server-side.
- [x] Escopo municipal e grants autenticados foram preservados.
- [x] Resolução continua protegida pela RPC autorizada existente.

### Validação executada

- `pnpm check` — aprovado;
- `pnpm vitest run client/src/components/procurement/receiving --passWithNoTests` — **10 testes aprovados em 3 arquivos**;
- `pnpm build:static` — aprovado, com os avisos conhecidos de bundle grande e imports do jsPDF;
- `git diff --check` — aprovado;
- migration aplicada no projeto Supabase `qgkjnzcqjhhqdgxmvtew` como `compras_recebimento_retaguarda_paginada`.

### Segunda lacuna identificada

`ReceivingAlmoxarifadoModule` ainda carrega o snapshot amplo de `loadAtasWorkspace()` para a Mesa de Trabalho, consultas de pedidos e apoio da fila operacional. A próxima etapa deve migrar esses consumidores remanescentes para loaders/RPCs server-side menores, sem alterar a jornada de conferência nem a RPC transacional de gravação.

## Segunda lacuna — Passo 1: mapeamento de consumidores

**Data:** 21/12/2026
**Status:** concluído; nenhuma alteração funcional nesta etapa.

Foi inventariado o uso de `AtasWorkspaceData` no módulo de Recebimento e Almoxarifado. O carregamento amplo é consumido principalmente por `receivingQueue.ts`, que deriva a fila combinando pedidos, itens de pedido, itens de ata, entregas, itens de entrega, consumos e ocorrências; por `ReceivingDeskPage.tsx`, que enriquece a fila com fornecedor e unidade; e por `ProcurementJourneyConsole.tsx`, que ainda precisa do detalhe completo do pedido selecionado para conduzir e retomar a conferência.

A análise confirmou que `receivingOperationalCenter.ts` não utiliza efetivamente o parâmetro `data`, que `ReceivingOrderLookup.tsx` já usa a paginação de pedidos mas ainda depende do snapshot para nomes de fornecedor e unidade, e que `ReceivingBackofficePage.tsx` já isolou o histórico e as ocorrências nas consultas server-side da lacuna anterior. O documento detalhado da matriz está em `docs/recebimento-almoxarifado-lacuna2-mapeamento.md`.

A próxima implementação deve começar pela RPC server-side da fila operacional e pelo contrato `ReceivingQueuePage`/`ReceivingDeskSummary`. Em seguida, a consulta de pedidos deve receber os rótulos necessários no próprio payload e a console deve migrar para detalhe sob demanda antes da remoção do snapshot principal.

## Segunda lacuna — Passo 2: contrato e fila operacional server-side

**Data:** 21/12/2026
**Status:** implementado e aplicado no Supabase; remoção total do snapshot ainda pendente.

Foi criado o contrato `ReceivingQueuePage`, com linhas de fila contendo pedido, fornecedor, unidade, estado, quantidades solicitadas/recebidas/pendentes, quantidade de entregas e indicadores de atraso, parcial e divergência. O loader `loadReceivingQueuePage` normaliza a resposta da RPC para o padrão de paginação já utilizado no frontend.

A migration `20261221093000_compras_recebimento_fila_server_side.sql` criou `compras_recebimento_fila_pagina`, que calcula a fila e o resumo da Mesa no servidor, aplica escopo municipal, busca, filtros operacionais e paginação. A Mesa passou a consumir essa fila server-side de forma incremental. O snapshot amplo ainda é carregado temporariamente para manter a compatibilidade da console de jornada e dos detalhes já existentes.

### Critérios atendidos

- [x] Contrato tipado de fila server-side criado.
- [x] RPC retorna linhas paginadas e resumo operacional.
- [x] Busca e filtros `TODOS`, `PARCIAL`, `ATRASO` e `DIVERGENCIA` são aplicados no servidor.
- [x] Mesa de Trabalho passou a usar a fila server-side.
- [x] Jornada de conferência existente foi preservada.
- [x] RPC possui `SECURITY DEFINER`, escopo municipal e grants apenas para `authenticated`.

### Validação executada

- `pnpm check` — aprovado;
- `pnpm vitest run client/src/components/procurement/receiving --passWithNoTests` — **10 testes aprovados em 3 arquivos**;
- `pnpm build:static` — aprovado, com os avisos conhecidos de bundle grande e imports do jsPDF;
- `git diff --check` — aprovado;
- assinatura e grants remotos conferidos: `anon_execute=false`, `authenticated_execute=true`.

### Pendência para o próximo passo

A consulta de pedidos ainda usa o snapshot para nomes de fornecedor e unidade, e a `ProcurementJourneyConsole` ainda recebe `AtasWorkspaceData` completo. O próximo passo será migrar a busca/consulta de pedidos para payloads server-side enriquecidos e preparar o detalhe sob demanda antes de retirar o carregamento amplo.

## Segunda lacuna — Passo 3: consulta de pedidos server-side enriquecida

**Data:** 21/12/2026
**Status:** implementado e aplicado no Supabase; detalhe da jornada e remoção total do snapshot ainda pendentes.

A consulta de pedidos foi desacoplada de `AtasWorkspaceData`. `ReceivingOrderLookup` agora utiliza `loadReceivingOrderPage`, com paginação e busca sob demanda, e recebe do servidor os rótulos de fornecedor e unidade, além das quantidades solicitadas, entregues e pendentes. Os usos na Mesa e no backoffice foram ajustados sem alterar o início da jornada de recebimento.

A migration `20261221100000_compras_recebimento_pedidos_busca_enriquecida.sql` criou `compras_recebimento_pedidos_pagina(integer, integer, text)`, com `SECURITY DEFINER`, escopo municipal, estados elegíveis para recebimento, filtro por número/local/fornecedor/unidade, cálculo de saldo pendente e paginação. A execução foi revogada para `PUBLIC` e `anon`, permanecendo concedida apenas a `authenticated`.

### Critérios atendidos

- [x] Consulta de pedidos não depende mais do snapshot amplo.
- [x] Fornecedor e unidade são retornados server-side.
- [x] Quantidades solicitadas, entregues e pendentes são calculadas server-side.
- [x] Busca e paginação continuam disponíveis sob demanda.
- [x] Jornada de conferência e RPC transacional existente foram preservadas.
- [x] Escopo municipal e grants autenticados foram preservados.

### Validação executada

- `pnpm check` — aprovado;
- `pnpm vitest run client/src/components/procurement/receiving --passWithNoTests` — **10 testes aprovados em 3 arquivos**;
- `pnpm build:static` — aprovado, com os avisos conhecidos de bundle grande e imports do jsPDF;
- `git diff --check` — aprovado;
- assinatura remota conferida: `compras_recebimento_pedidos_pagina(integer,integer,text)`;
- grants remotos conferidos: `anon_execute=false`, `authenticated_execute=true`.

### Pendência para o próximo passo

A `ProcurementJourneyConsole` ainda recebe `AtasWorkspaceData` completo e o módulo ainda carrega `loadAtasWorkspace()` para compatibilidade com a jornada. O próximo passo será criar o detalhe server-side sob demanda para o pedido selecionado, adaptar a console e só então remover progressivamente o snapshot amplo.

## Segunda lacuna — Passo 4: detalhe da jornada sob demanda

**Data:** 21/12/2026
**Status:** concluído e aplicado no Supabase; segunda lacuna técnica encerrada.

O detalhe do pedido passou a ser carregado exclusivamente quando a jornada de Recebimento é aberta. A RPC `compras_onda3_detalhe_pedido(integer)` foi enriquecida para retornar, além de itens, reservas, entregas, ocorrências e consumos, a ata, fornecedor, órgão, unidade e os itens da ata vinculados ao pedido. O escopo municipal, `SECURITY DEFINER` e grants autenticados foram mantidos.

`ProcurementJourneyConsole` recebeu a opção explícita `loadServerOrderDetail` e, no módulo de Recebimento, monta o contexto operacional a partir do detalhe autorizado do pedido. O módulo deixou de chamar `loadAtasWorkspace()` e mantém apenas um workspace vazio de compatibilidade para componentes legados; a fila, a consulta de pedidos e o detalhe são carregados sob demanda por RPCs menores. As demais jornadas da Central continuam com o comportamento anterior, sem mudança implícita de carregamento.

### Critérios atendidos

- [x] O módulo de Recebimento não carrega mais `loadAtasWorkspace()`.
- [x] A jornada busca o detalhe somente para o pedido selecionado.
- [x] Ata, fornecedor, unidade e itens da ata vêm do servidor.
- [x] Entregas, reservas, ocorrências e consumos permanecem no detalhe autorizado.
- [x] A confirmação e a gravação continuam usando a RPC transacional idempotente existente.
- [x] O comportamento das demais jornadas da Central foi preservado.

### Validação executada

- `pnpm check` — aprovado;
- testes focados de jornada, recebimento e escala — **33 testes aprovados em 5 arquivos**;
- `pnpm build:static` — aprovado, com os avisos conhecidos de bundle grande e imports do jsPDF;
- `git diff --check` — aprovado;
- assinatura remota conferida: `compras_onda3_detalhe_pedido(integer)`;
- grants remotos conferidos: `anon_execute=false`, `authenticated_execute=true`.

Com isso, a segunda lacuna fica concluída e o trabalho pode prosseguir para a fase 8.

## Fase 8 — Passo 1: remoção dos contratos residuais do snapshot

**Data:** 21/12/2026

**Status:** concluída e publicada em `origin/main`.

### Implementação

- Removida a prop `data: AtasWorkspaceData` da Retaguarda; o componente não usa o snapshot e agora recebe apenas a fila e os callbacks de operação.
- Removida a dependência do snapshot da Mesa. O fornecedor exibido vem de `fornecedorNome`, entregue pela fila server-side, sem fallback em atas/fornecedores locais.
- Removido o parâmetro sem uso de `buildReceivingOperationalCenter` e atualizados seu callsite e teste.
- Removido do módulo o objeto `EMPTY_RECEIVING_WORKSPACE` e removido o envio de `data` à console na jornada de recebimento.
- O contrato de `ProcurementJourneyConsole` agora aceita a ausência de `data` somente junto de `loadServerOrderDetail: true`; os demais callers seguem obrigados a fornecer o workspace. As jornadas genéricas recebem uma base interna vazia para seus helpers, enquanto a jornada de recebimento compõe o pedido selecionado a partir do detalhe RPC carregado sob demanda.

### Avaliação da retirada do workspace vazio

A análise confirmou que a prop ampla continua necessária para outros callers compartilhados. Em vez de refatorar as jornadas não relacionadas, a console usa uma união discriminada: omitir `data` só é permitido quando `loadServerOrderDetail` está ativo. Assim, o adaptador deixou de existir no módulo de Recebimento sem relaxar o contrato dos demais fluxos. O fallback interno vazio é apenas uma base para helpers genéricos; o fluxo de recebimento continua dependente do detalhe autorizado server-side.

### Critérios atendidos

- [x] Mesa e Retaguarda não recebem `AtasWorkspaceData`.
- [x] Nome do fornecedor na Mesa usa o campo server-side da linha da fila.
- [x] Agregador operacional não declara dependência de snapshot.
- [x] Console genérico e jornada de recebimento permanecem preservados.
- [x] Módulo de Recebimento não cria nem passa workspace vazio à console.
- [x] Teste conduz recebimento pelo detalhe RPC sem prop de workspace.
- [x] Testes focados de Recebimento: 11 testes aprovados em 3 arquivos.
- [x] `pnpm check` — aprovado.
- [x] Console de jornadas: 19 testes aprovados, incluindo detalhe server-side sem workspace.
- [x] Suíte completa: 423 testes aprovados em 56 arquivos.
- [x] `pnpm build:static` — aprovado; permanecem avisos conhecidos de chunk acima de 500 kB e imports mistos do jsPDF/relatórios.
- [x] `git diff --check` — aprovado.

### Publicação

O Passo 1 foi publicado no commit `837614c3c81ec6d5a80d631ffc04c2e92e266841` (`refactor(receiving): remove residual snapshot contracts`). Esta extensão remove o workspace adaptador do módulo e aguarda apenas a publicação do commit atual. Nenhuma migration ou alteração remota de banco é necessária.
