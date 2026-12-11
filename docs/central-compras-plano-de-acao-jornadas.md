# Plano de ação — jornadas da Central de Compras

## 1. Correção desta entrega

O módulo abria na **Visão geral** quando a entrada vinha do cartão da Secretaria de Administração e Finanças: aquele caminho chamava `onMinutes("inicio")`. A entrada agora é sempre a **Mesa de trabalho**, inclusive quando algum ponto antigo pedir `"inicio"` — a Central normaliza essa tela para `"balcao"` e a Visão geral continua acessível pela navegação lateral, como retaguarda. O botão **Reconciliar** da página Saúde das Atas também passou a abrir a jornada de reconciliação, em vez de chamar a RPC sem confirmação.

Cobertura de teste: `CentralFluxosComprasModule.test.tsx` (abre na mesa, trata `"inicio"` como mesa, Visão geral acessível) e `ProcurementDeskPage.test.tsx` (grupos de jornada, abertura do console, retomada, descarte e atalhos da retaguarda).

## 2. Onde estamos

| Operação | Como está hoje | Jornada | Situação |
| --- | --- | --- | --- |
| Consultar saldo do item | console com fórmula, reservas e consumo | `saldo` | pronto |
| Ajustar saldo documental | console com piso, teto e justificativa | `ajuste_saldo` | pronto |
| Reconciliar saldos | console com escopo e confirmação | `reconciliacao` | pronto |
| Abrir pedido | console (ata, itens, órgão, unidade, prazo) | `pedido` | pronto |
| Decidir pedido (aprovar/devolver/rejeitar) | console com riscos e quantidades sugeridas | `aprovacao` | pronto |
| Registrar entrega | console com divergência e documento | `entrega` | pronto |
| Conciliar consumo | console limitado ao entregue | `consumo` | pronto |
| Encerrar pedido | console com pré-condições completas | `encerramento` | pronto |
| Solicitar/decidir estorno | console com segregação de funções | `estorno` | pronto |
| Cancelar pedido | console com motivo e checagem de entrega | `cancelamento` | pronto |
| Abrir/resolver pendência | console com tipo, severidade e bloqueio | `pendencia` | pronto |
| **Enviar pedido para aprovação** | conferência do rascunho, itens, total, prazo e saldo; confirmação e recibo | `enviar_pedido` | pronto na Onda 1 |
| **Ajustar itens do pedido** | quantidades com saldo disponível; diff; justificativa fora de rascunho; confirmação | `ajustar_itens` | pronto na Onda 1 |
| **Responder devolução** (aceitar/contestar) | escolha explícita; contestação exige justificativa; confirmação e recibo | `responder_devolucao` | pronto na Onda 1 |
| **Carrinho de compras** | tela paralela que chama `finalizeCart` e duplica a jornada de pedido | `pedido` | **duplicado** |
| **Cadastrar/importar ata** | formulário + revisão com `window.confirm` na publicação | — | **lacuna** |
| Consulta de atas, todos os pedidos, relatórios, FAQ | leitura e retaguarda | — | ok |

## 3. Lacunas priorizadas

**P0 — fechar o ciclo do pedido (concluído na Onda 1).** As três operações sensíveis agora passam por jornadas com resumo, validações locais, confirmação explícita, recibo e tratamento de erro. A retaguarda abre as jornadas, sem prompts ou chamadas diretas dessas operações.

**P1 — remover duplicidades e cobrir o cadastro.** O carrinho repete a jornada de pedido com outro código e outro comportamento de erro; o cadastro de ata (importação, revisão e publicação) continua formulário puro. Enquanto os dois existirem, a mesma regra tem dois lugares para divergir.

**P2 — escala e dados reais.** `loadAtasWorkspace` carrega snapshots limitados (500 atas, 2.000 itens, 1.500 reservas, 1.000 ocorrências). Com o volume atual (162 atas, 931 itens, 9 pedidos) funciona, mas a mesa e as listas passam a mentir quando o município crescer.

**P3 — confiança e auditoria.** O protocolo exibido no recibo é gerado no navegador; o ideal é mostrar o identificador e o evento devolvidos pela RPC, com atalho para a trilha de auditoria. Falta também teste de concorrência real (dois usuários decidindo o mesmo pedido) e teste ponta a ponta contra o Supabase.

## 4. Melhorias de experiência propostas

1. **Modo fila**: depois do recibo, "próximo da fila" já abre a próxima decisão/entrega sem voltar à mesa. É o maior ganho de produtividade para quem trabalha em lote.
2. **Link direto e retomada após recarregar**: hoje a jornada vive em `sessionStorage`. Endereço por jornada (`/compras/aprovacao?pedido=12`) permite favoritar, compartilhar com a equipe e recuperar depois de um F5.
3. **Permissão antes da jornada**: desabilitar o cartão sem permissão, com explicação, em vez de descobrir na confirmação. Reduz frustração e chamado para a TI.
4. **Recibo verificável**: protocolo real da RPC, data/hora, operador e link "ver auditoria" (eventos do pedido/ata).
5. **Busca global** (`Ctrl+K`) por pedido, ata e item, levando direto à jornada com o contexto preenchido.
6. **Acessibilidade e mobile**: foco automático no campo da pergunta, `aria-live` nas bolhas, navegação por teclado e layout do console em coluna no celular.
7. **Mensagens consistentes**: um único componente para bloqueio, aviso e erro, com causa, solução e atalho — já existe no console e deve valer também para a retaguarda.

## 5. Ondas de desenvolvimento

### Onda 1 — Fechar o ciclo do pedido (implementada)

**Objetivo:** nenhuma operação sensível de pedido fora de jornada.

**Escopo:**
- Jornada `enviar_pedido`: confere rascunho, itens, total, prazo e saldo; exige confirmação para enviar.
- Jornada `ajustar_itens`: valida quantidades por item e saldo disponível; exige justificativa fora de rascunho; mostra diff antes/depois e pede confirmação.
- Jornada `responder_devolucao`: permite aceitar ou contestar; exige justificativa para contestação e confirmação para ambas as respostas.
- Serviço: `enviarAprovacao`, `ajustarItensPedido` e `responderDevolucao` em `procurementService.ts`; as três chamadas não fazem retry automático.
- Retaguarda: botões das três operações abrem as jornadas; `window.prompt` e chamadas diretas foram removidos desta página.
- Mesa: atalhos para as jornadas e rótulos que permitem retomá-las com o pedido selecionado.

**Validação local:** 274 testes passaram em 30 arquivos; `pnpm check`, `pnpm build:static` e `git diff --check` passaram. O build ainda avisa que o bundle principal excede 500 kB.

**Publicação:** PR [#17](https://github.com/municipiopitangueiraspr-arch/matrixia/pull/17), commit de merge `60a36c05cb116ebe178334d6d608e9aeecd84ad6`. O workflow [48679190218](https://github.com/municipiopitangueiraspr-arch/matrixia/actions/runs/48679190218) concluiu build e deploy; a página e o bundle com as três jornadas responderam HTTP 200.

**Limites remanescentes:** o saldo apresentado vem do snapshot carregado no frontend e pode ficar desatualizado; a RPC continua sendo a autoridade final. As assinaturas constam na documentação local, mas não houve chamada autenticada ao Supabase nesta entrega. O payload jsonb de retorno não é usado para recibo real, e não há idempotência confirmada para essas três RPCs; as novas chamadas, portanto, não fazem retry automático. Se a conexão cair, a interface informa que o resultado é incerto e orienta atualizar o pedido antes de tentar novamente. Concorrência, auditoria e confirmação dos estados pós-RPC ficam para homologação e Onda 5.

### Onda 2 — Unificar carrinho e cadastrar ata

**Objetivo:** uma única porta para criar pedido e uma jornada para publicar ata.

**Escopo:**
- Carrinho passa a abrir a jornada `pedido` com os itens já escolhidos (ou é removido da navegação, deixando a jornada como único caminho).
- Jornada `cadastro_ata`: importar documento, revisar campos, resolver conflitos e publicar com confirmação explícita (substitui o `window.confirm`).
- Indicadores da Visão geral passam a apontar para as jornadas correspondentes.

**Aceite:** carrinho e jornada gravam pelo mesmo serviço; publicação de ata com conflito mostra resumo e exige confirmação; nenhum `window.prompt`/`window.confirm` restante no módulo.

**Risco:** a importação de ata tem muitas etapas e validações de arquivo; pode exigir duas sessões.

### Onda 3 — Escala e dados reais

**Objetivo:** a mesa e as listas continuam corretas com volume grande.

**Escopo:**
- Consultas server-side com `range`/`count` para atas, itens, pedidos, reservas, entregas e ocorrências; filtros por estado na consulta.
- Indicadores da mesa calculados por `count`/agregação, não por snapshot completo.
- Paginação visível nas listas de retaguarda e busca com debounce.

**Aceite:** listas paginadas, contagens conferidas contra o banco, tempo de abertura da mesa estável com 10× o volume atual.

**Risco:** exige revisar as views/RPCs de listagem; pode precisar de migration (fora do escopo atual).

### Onda 4 — Experiência operacional

**Objetivo:** transformar a mesa em posto de trabalho diário.

**Escopo:** modo fila, link direto e retomada após recarregar, permissões antes da jornada, busca global, acessibilidade e layout mobile.

**Aceite:** operadora conclui dez decisões sem voltar à mesa; jornada sobrevive ao F5; cartões sem permissão explicam o motivo; navegação por teclado completa.

### Onda 5 — Confiança e auditoria

**Objetivo:** o recibo prova o que aconteceu.

**Escopo:** protocolo real da RPC, trilha de auditoria visível, teste de concorrência e teste ponta a ponta contra o Supabase, telemetria de erros de jornada.

**Aceite:** recibo mostra id/evento retornado; dois usuários no mesmo pedido recebem erro tratado; E2E cobre ajuste, aprovação, entrega e encerramento.

## 6. Ordem sugerida

1. Onda 1 (fechar o ciclo do pedido) — maior impacto por esforço.
2. Onda 3 (escala) antes de abrir para mais secretarias, para não publicar indicadores truncados.
3. Onda 2 (unificar carrinho e cadastro) — reduz dívida e duplicidade.
4. Onda 4 (experiência) — ganho de produtividade quando o fluxo já estiver completo.
5. Onda 5 (confiança) — consolida auditoria e testes de produção.

## 7. Decisões que dependem do responsável

- Priorizar o cadastro de ata ou a unificação do carrinho depois da Onda 1?
- Manter o carrinho como retaguarda ou removê-lo da navegação assim que a jornada de pedido cobrir o caso?
- Quem são os perfis que podem aprovar, entregar e encerrar, para a mesa esconder o que não é permitido?
- O recibo precisa imprimir/compartilhar (PDF) ou basta o histórico do pedido?
