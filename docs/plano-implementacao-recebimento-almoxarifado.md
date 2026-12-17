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
