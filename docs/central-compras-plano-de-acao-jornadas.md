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
| Abrir pedido | busca item-first, carrinho multi-Ata e pedidos-filhos por Ata | `pedido` | pronto na Onda 2 |
| Decidir pedido (aprovar/devolver/rejeitar) | console com riscos e quantidades sugeridas | `aprovacao` | pronto |
| Acompanhar recebimentos | monitor de consulta dos lançamentos feitos pelo almoxarifado | — | implementado localmente na Onda 4; não registra entrada nem altera estoque |
| Conciliar consumo | console limitado ao entregue | `consumo` | pronto |
| Encerrar pedido | console com pré-condições completas | `encerramento` | pronto |
| Solicitar/decidir estorno | console com segregação de funções | `estorno` | pronto |
| Liberar reserva | RPC transacional com escopo, motivo e auditoria; console ainda pendente | — | backend pronto; jornada pendente |
| Cancelar pedido | console com motivo e checagem de entrega | `cancelamento` | pronto |
| Abrir/resolver pendência | console com tipo, severidade e bloqueio | `pendencia` | pronto |
| **Enviar pedido para aprovação** | conferência do rascunho, itens, total, prazo e saldo; confirmação e recibo | `enviar_pedido` | pronto na Onda 1 |
| **Ajustar itens do pedido** | quantidades com saldo disponível; diff; justificativa fora de rascunho; confirmação | `ajustar_itens` | pronto na Onda 1 |
| **Responder devolução** (aceitar/contestar) | escolha explícita; contestação exige justificativa; confirmação e recibo | `responder_devolucao` | pronto na Onda 1 |
| **Carrinho de compras** | busca global por item; grava lista-mãe com pedidos-filhos por Ata | `pedido` | pronto localmente na Onda 2 |
| **Cadastrar/importar ata** | formulário ou JSON em staging, revisão e publicação explícita | `cadastro_ata` | pronto localmente; falta homologação |
| Consulta de atas, todos os pedidos, relatórios, FAQ | leitura e retaguarda | — | ok |

## 2.1 Regras de operação definidas para a Onda 4

- Qualquer pessoa usuária do sistema pode iniciar uma solicitação de compra. A jornada não restringe a abertura do pedido à Secretaria solicitante.
- A decisão de aprovação pertence à Secretaria responsável pelo departamento do pedido.
- Nesta Central, recebimentos são apenas consultados e acompanhados. Registro de entrada, baixa de estoque e gestão da entrega pertencem ao módulo do almoxarifado.
- As jornadas legadas e seus contratos permanecem no código para compatibilidade; os pontos de entrada da Central encaminham recebimentos ao monitor e não abrem a jornada antiga de registro.
- Conforme confirmado pela usuária, `ADMIN` também pode aprovar pedidos, além de `SECRETARIO`; ambos dependem da ação granular e do escopo de unidade/departamento. A pré-verificação da Onda 4 respeita essa regra e a RPC de aprovação continua sendo a autoridade final na gravação.

## 3. Lacunas priorizadas

**P0 — fechar o ciclo do pedido (concluído na Onda 1).** As três operações sensíveis agora passam por jornadas com resumo, validações locais, confirmação explícita, recibo e tratamento de erro. A retaguarda abre as jornadas, sem prompts ou chamadas diretas dessas operações.

**P1 — remover duplicidades e cobrir o cadastro (implementado e publicado na Onda 2).** A busca item-first reúne itens de várias Atas em uma lista; ao gravar, o serviço agrupa pedidos-filhos por Ata. O cadastro manual ou via JSON passa por staging, revisão e publicação explícita. As migrations foram aplicadas ao Supabase de homologação e o frontend foi publicado no Pages; faltam testes funcionais autenticados de escrita, RLS, upload, transação, idempotência e concorrência.

**P2 — escala e dados reais.** `loadAtasWorkspace` carrega snapshots limitados (500 atas, 2.000 itens, 1.500 reservas, 1.000 ocorrências). Com o volume atual (162 atas, 931 itens, 9 pedidos) funciona, mas a mesa e as listas passam a mentir quando o município crescer.

**P3 — confiança e auditoria.** A Onda 5 começou a substituir o protocolo local por identificadores presentes no payload real da RPC, preservar o resultado jsonb na jornada, exibir evento/entidade no recibo, tratar SQLSTATEs de concorrência sem retry automático e emitir telemetria somente com metadados não sensíveis. Permanecem pendentes a execução autenticada dos cenários contra o Supabase e o atalho navegável para a trilha de auditoria.

## 4. Melhorias de experiência propostas

1. **Modo fila**: depois do recibo, "próxima decisão" já abre o próximo pedido aguardando aprovação sem voltar à mesa. É o maior ganho de produtividade para quem trabalha em lote.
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

### Onda 2 — Busca global, carrinho multi-Ata e cadastro de Ata (implementada localmente)

**Objetivo:** começar a compra pelo item e permitir cadastro seguro de novas Atas sem fabricar histórico.

**Entregue localmente:**
- Busca item-first por descrição e especificação; cada variante apresenta Ata, fornecedor e saldo disponível. O operador informa item e quantidade, sem escolher Ata primeiro.
- Carrinho aceita itens de várias Atas; grava uma lista-mãe idempotente e pedidos-filhos agrupados por Ata. PDFs podem ser separados por pedido/Ata ou unificados em seções por Ata.
- Recibos e PDFs usam snapshots canônicos persistidos no servidor; não há geração de PDF para snapshot incompleto.
- Cadastro de Ata por formulário ou JSON, com `source_json`, staging, revisão, validação, resolução de fornecedor/órgão e publicação explícita. Número da contratação e data de homologação são tratados na criação e edição.
- Saldo de abertura representa a fotografia da extração; consumos históricos permanecem como agregado legado, sem pedidos/consumos fictícios. Reservas ativas não são subtraídas duas vezes quando vinculadas a consumo posterior à abertura.

**Validação local:** `pnpm check`, `pnpm test -- --run` (288 testes em 32 arquivos), `pnpm build:static`, `git diff --check` e análise da gramática SQL externa das três migrations passaram. O build mantém avisos não bloqueantes de bundle grande e de jsPDF.

**Homologação/publicação:** aplicadas no Supabase `qgkjnzcqjhhqdgxmvtew` as versões `20261211024220` (`compras_onda2_staging_listas`), `20261211024246` (`compras_saldos_abertura`), `20261211024304` (`compras_consumo_reservas_coerentes`) e `20261211024424` (`compras_onda2_publicacao_ata_acl`). O pós-check confirmou grants de sete RPCs (authenticated sim, anon não), RLS nas duas tabelas de listas, trigger de consumo habilitado e MIME JSON no bucket. PR #19 foi integrado em `main` pelo merge `12a2d30d6af9d53a673d31ebf522c9f7e612eb59`; CI `48701375866` e deploy Pages `48701574328` concluíram com sucesso. A página e os bundles JS/CSS responderam HTTP 200, e o bundle aponta para o projeto acima. Não foram criadas listas, pedidos, consumos ou fixtures. Os checks read-only não substituem testes autenticados de PL/pgSQL, RLS, upload, transação, idempotência ou concorrência; a publicação permite à equipe iniciar homologação, não certifica esses cenários.

### Onda 3 — Escala e dados reais

**Objetivo:** a mesa e as listas continuam corretas com volume grande.

**Escopo:**
- Consultas server-side com `range`/`count` para atas, itens, pedidos, reservas, entregas e ocorrências; filtros por estado na consulta.
- Indicadores da mesa calculados por `count`/agregação, não por snapshot completo.
- Paginação visível nas listas de retaguarda e busca com debounce.

**Aceite:** listas paginadas, contagens conferidas contra o banco, tempo de abertura da mesa estável com 10× o volume atual.

**Risco:** exige revisar as views/RPCs de listagem; pode precisar de migration (fora do escopo atual).

**Andamento em 11/12/2026:** primeira fatia: tela de saldos por RPC paginada, busca debounced, resumo agregado do recorte e dez consumos recentes no detalhe; a fixture sintética contém 9.310 itens (10× os 931 documentados), mas não mede desempenho real. Segunda fatia: fila principal de pendências/ocorrências paginada no servidor (`range`/`count: exact`), com filtros de abertas e severidade, busca debounced por tipo/descrição e KPIs exatos para pendências abertas, críticas e pedidos em recebimento. A página consulta os pedidos relacionados somente para a página visível. Os testes de frontend usam mocks. A migration da RPC de saldos foi aplicada ao Supabase `qgkjnzcqjhhqdgxmvtew` e registrada como `20261211111544`; inspeção read-only confirmou a função `SECURITY DEFINER`, o `search_path` restrito e execução por `authenticated`, sem execução por `anon` ou `PUBLIC`. O PR [#20](https://github.com/municipiopitangueiraspr-arch/matrixia/pull/20) foi integrado em `main` no commit `d66cece`; CI `48771753683` e deploy do Pages `48771946257` concluíram com sucesso. A página e os bundles JS/CSS responderam HTTP 200, e o bundle contém a RPC e a interface da Onda 3. Isso não substitui testes autenticados, conferência de contagens reais nem benchmark.

**Pendências antes de considerar a onda homologável:** executar a nova RPC em sessão autenticada e conferir retorno, filtros, contagens e desempenho real; substituir snapshots limitados usados pelo carregador global e filtros; paginar server-side atas, itens, pedidos, reservas e entregas; paginar também a lista auxiliar de pedidos elegíveis na tela de pendências (ela ainda usa o snapshot e mostra até 30); migrar indicadores globais da Mesa para agregações; conferir contagens contra o banco e executar benchmark real 10×. A busca nova da fila de ocorrências cobre tipo/descrição, não número do pedido; decidir e implementar busca global por número com contrato server-side adequado. A aplicação da migration validou sua execução DDL, mas não substitui a chamada autenticada da função nem a homologação funcional.

### Onda 4 — Experiência operacional

**Objetivo:** transformar a mesa em posto de trabalho diário.

**Escopo:** modo fila, link direto e retomada após recarregar, permissões antes da jornada, busca global, acessibilidade e layout mobile. A solicitação continua aberta a qualquer pessoa usuária; decisões de aprovação passam por pré-verificação para o pedido e o escopo autorizados.

**Aceite:** operadora conclui dez decisões sem voltar à mesa; jornada sobrevive ao F5; cartões sem permissão explicam o motivo; navegação por teclado completa.

**Implementado localmente em `feat/compras-onda-4-experiencia`:**
- A fila de aprovação avança após cada decisão e guarda os pedidos concluídos em `sessionStorage`, evitando repeti-los com o snapshot atual da sessão.
- URLs diretas são geradas para jornadas; rotas antigas de entrega levam ao monitor de recebimentos. Contextos ativos da jornada continuam persistidos em `sessionStorage` e podem ser retomados após recarregar a página.
- A entrada em aprovação consulta a RPC de pedidos autorizados antes de abrir o console. A RPC de aprovação permanece a autoridade final na gravação.
- A busca `Ctrl+K` localiza pedidos, Atas e itens do snapshot carregado. O diálogo recebe foco, mantém Tab/Shift+Tab dentro dele, fecha com Esc e devolve o foco ao acionador ao fechar sem navegar.
- O layout inclui regras responsivas para a Mesa, o console e o monitor de recebimentos.
- A tela Recebimentos permite consulta e acompanhamento. Não oferece ação para registrar entrada, alterar estoque ou iniciar entrega na Central. Jornadas salvas da versão antiga são identificadas e podem ser descartadas, mas não retomadas.

**Limites e autorização:** busca, fila e monitor usam os registros carregados pela Central, que ainda tem limites de snapshot definidos na Onda 3. A interface informa esse recorte e não declara cobertura completa. A usuária confirmou que `ADMIN` também pode aprovar; a RPC `compras_aprovar_pedido` e a pré-verificação aceitam `ADMIN` e `SECRETARIO`, condicionados à ação granular e ao escopo organizacional do pedido. A migration `20261211130000_compras_onda4_preflight_aprovacao.sql` foi aplicada ao Supabase `qgkjnzcqjhhqdgxmvtew` e registrada como `20261211135824` (`compras_onda4_preflight_aprovacao`). O pós-check confirmou `SECURITY DEFINER`, `search_path` fixo, execução permitida a `authenticated` e negada a `anon`.

**Validação em 11/12/2026:** `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm exec vitest run` (306 testes em 36 arquivos), `pnpm build:static` e `git diff --check` passaram. O build mantém avisos não bloqueantes de imports mistos do jsPDF e do bundle principal (2,61 MB minificado; 667 kB gzip). Os testes do servidor registram avisos de configuração OAuth ausente, mas passam. A migration acima foi aplicada e verificada no projeto Supabase informado. Não foram criados nem alterados pedidos, recebimentos ou estoque.

### Onda 5 — Confiança e auditoria

**Objetivo:** o recibo prova o que aconteceu.

**Escopo:** protocolo real da RPC, trilha de auditoria visível, teste de concorrência e teste ponta a ponta contra o Supabase, telemetria de erros de jornada.

**Aceite:** recibo mostra id/evento retornado; dois usuários no mesmo pedido recebem erro tratado; E2E cobre ajuste, aprovação, conciliação de consumo e encerramento. O registro de recebimento é validado no módulo próprio do almoxarifado.

**Implementado localmente nesta etapa:**
- O console passa o retorno efetivo de cada RPC ao recibo, sem fabricar `EST-*`, `PEN-*`, `LISTA-*` ou outros protocolos como terceiro argumento de `complete`. Quando a RPC não devolve identificador, o recibo informa explicitamente “Não fornecido pela RPC”.
- `resultadoOperacao`, `eventoId` e `entidadeId` são preservados no contrato serializável da jornada e sobrevivem à persistência/retomada. O payload é limitado ao objeto retornado pela operação e não é usado para inventar um protocolo.
- O recibo agora exibe a trilha canônica carregada pela Mesa: eventos de `pedidos_eventos` para pedidos e histórico `AJUSTE_SALDO` de `atas_historico` para ajustes de item, com ID, mudança de estado/saldo, data e justificativa registrada. Quando o snapshot ainda não contém o evento, a interface oferece atualização explícita da Mesa.
- Códigos de concorrência (`40001`, `40P01`, `23505`, `55P03` e equivalentes classificados pelo contrato de erros) recebem orientação para atualizar a Mesa e não repetir automaticamente a gravação.
- Erros de jornada emitem `matrixia:journey-error` com tipo, etapa, código e presença de pedido/item; não são enviados mensagem, justificativa, número do pedido ou payload de negócio. A entrega continua restrita ao módulo próprio do almoxarifado.

**Validação local:** `pnpm check`, `pnpm exec vitest run` (**309 testes em 36 arquivos**), `pnpm build:static` e `git diff --check` passaram. O console cobre payload `{ evento_id: "evt-1", pedido_id: 1 }`, ausência de identificador, conflito `40001`, ausência de retry, telemetria sem dados sensíveis e exibição dos eventos canônicos de pedido/histórico de saldo. Os cenários H13-09, H13-11 e H13-13 também verificam a auditoria persistida após aprovação, consumo/encerramento e ajuste de saldo, respectivamente. A listagem da configuração H13 confirmou os testes registrados; a execução remota continua condicionada ao preflight de ambiente e fixtures privadas.

**Homologação pendente:** `pnpm test:h13` não pôde executar os testes remotos neste ambiente porque a suíte exige opt-in explícito (`H13_ENABLE_REMOTE_TESTS=1`) e credenciais/fixtures privadas. Portanto, ainda não há evidência aceitável de concorrência real entre dois usuários nem do E2E autenticado de ajuste, aprovação, conciliação de consumo e encerramento. O aceite completo da Onda 5 não é declarado nesta etapa.

## 6. Ordem sugerida

1. Homologar e publicar a Onda 2 no ambiente correto antes de habilitar seu uso pela equipe.
2. Onda 3 (escala), antes de ampliar para mais secretarias, para não publicar indicadores truncados.
3. Onda 4 (experiência), com modo fila, retomada e acessibilidade.
4. Onda 5 (confiança), com auditoria e testes de concorrência/E2E.

## 7. Decisões e limites operacionais

- A usuária confirmou que o override de `ADMIN` na decisão de pedidos deve ser mantido, condicionado à ação granular e ao escopo organizacional do pedido.
- A Central não registra recebimentos nem altera estoques. A gestão de entrega deve ser implementada no módulo próprio do almoxarifado.

## 8. Fase 1 — persistência server-side do contexto (implementada localmente)

Nesta etapa, a retomada das jornadas deixou de depender exclusivamente de `sessionStorage`. A migration `20261214210000_compras_jornadas_persistencia.sql` cria `public.compras_jornadas` com `journey_id`, identidade resolvida no servidor, tipo/origem/etapa, IDs, dados, estado, expiração, eventos e erro; inclui índices por proprietário/estado e expiração; habilita RLS; permite somente leitura própria pela policy e revoga DML direto para clientes.

As RPCs `compras_salvar_jornada`, `compras_obter_jornada_ativa`, `compras_obter_jornada` e `compras_cancelar_jornada` são `SECURITY DEFINER`, usam `app_private.current_municipio_id()` e `app_private.current_user_id()`, validam o payload e têm execução concedida somente a `authenticated`. A migration foi aplicada com sucesso no projeto de testes `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`); a inspeção confirmou a policy de isolamento, `SECURITY DEFINER`, execução autenticada e ausência de execução anônima.

No frontend, `client/src/lib/procurementJourneyServer.ts` faz o mapeamento entre o contrato camelCase da jornada e o retorno snake_case do banco. O envelope reservado em `data` preserva metadados que não têm coluna própria (`operatorId`, restrições e confirmações). A Mesa tenta carregar a jornada ativa remotamente, salva cada mudança nas RPCs e marca estados finais antes de limpar o armazenamento local. Em falha de rede, sessão ou RPC, o contexto local permanece disponível como fallback.

Validação local desta etapa: `pnpm check`, suíte Vitest completa, `pnpm build:static` e `git diff --check`. O build mantém apenas os avisos preexistentes de bundle grande/imports mistos do jsPDF. Permanece pendente o E2E autenticado com fixture descartável e dois contextos de usuário/município; não declarar essa homologação até obter credenciais/fixtures de teste.

## 9. Fase 3 — Onda 2: controle operacional (implementada localmente)

Esta fatia fecha os controles operacionais que dependem das RPCs já existentes, sem simular gravações no frontend:

- `previsao_entrega` foi adicionada ao contrato, às URLs, ao catálogo e ao console. A jornada seleciona o pedido, coleta uma nova data, mostra a previsão atual, exige confirmação e chama `compras_atualizar_data_prevista_entrega(integer,date)`.
- `consumo` passou a chamar `compras_conciliar_consumo_pedido_idempotente` e `encerramento` passou a chamar `compras_encerrar_pedido_idempotente`. O `journeyId` é reutilizado como `p_request_id` quando a jornada ainda não possui request id próprio, evitando efeitos duplicados em uma nova tentativa após falha de rede.
- A resolução e a abertura de ocorrência permanecem nas jornadas `pendencia`, usando `compras_resolver_ocorrencia` e `compras_registrar_ocorrencia`; a interface não inventa responsável ou prazo porque essas colunas não fazem parte das assinaturas atuais.
- A confirmação recusada continua sem chamar RPC, e erros preservam o contexto da jornada para retomada. A atualização de previsão também aparece como operação distinta da entrega: ela não registra recebimento nem encerra pedido.

Validação local desta fatia: `pnpm check`, `pnpm test -- --run` (319 testes em 39 arquivos), `pnpm build:static` e `git diff --check`. A suíte cobre o catálogo da nova jornada e mantém os fluxos existentes de confirmação, resolução e falha. Ainda não foi declarada a parte de histórico/auditoria paginado nem a fila de atrasos server-side: o snapshot global continua limitado e essas consultas exigem uma RPC/listagem própria e integração de estado assíncrono no monitor.

## 10. Fase 4 — Onda 3: operações sensíveis (implementada no backend e integrada ao frontend)

Esta onda fechou a idempotência e o controle transacional das operações que alteram saldo, itens, devoluções, estornos e reservas. A migration `20261215100000_compras_onda3_operacoes_sensiveis.sql` amplia o ledger `app_private.compras_operacoes_idempotencia` e cria wrappers `SECURITY DEFINER` para `gestao_atas_ajustar_saldo`, solicitação/decisão de estorno, ajuste/substituição de itens, resposta/devolução de pedido e liberação de reserva. Os wrappers recebem `p_request_id`, validam o hash do payload e devolvem o mesmo resultado em repetição; payload diferente para a mesma chave é recusado.

O serviço `client/src/lib/procurementService.ts` passou a chamar os wrappers idempotentes. A console repassa o `requestId` persistido ou, na ausência dele, o `journeyId` estável para ajuste de saldo, correção de itens, devolução, resposta de devolução e estorno. A confirmação explícita permanece anterior à chamada; falhas preservam o contexto da jornada. O backend recalcula as regras da operação original e mantém os locks/checagens de concorrência existentes, em vez de confiar em totais calculados no cliente.

A nova RPC `compras_liberar_reserva(uuid,text)` valida município, perfil `ADMIN`/`SECRETARIO`, escopo do pedido, status `ATIVA`, motivo mínimo de 10 caracteres e lock da reserva; grava `LIBERADA`, data/motivo e evento `RESERVA_LIBERADA`. Seu wrapper é `compras_liberar_reserva_idempotente(uuid,uuid,text)`. A RPC está publicada e protegida (`authenticated` sim, `anon` não), mas ainda não foi adicionada como cartão/jornada própria na Mesa: não há botão que simule essa operação.

**Validação desta onda:** migration aplicada no projeto de testes `qgkjnzcqjhhqdgxmvtew`; inspeção confirmou nove RPCs com retorno `jsonb`, execução para `authenticated` e negação para `anon`. Localmente, `pnpm check` e `pnpm test -- --run` passaram com 319 testes em 39 arquivos. A suíte da console verifica que as operações sensíveis recebem chave idempotente estável. Ainda falta teste autenticado com fixtures descartáveis para repetição concorrente, ajuste de saldo, estorno, devolução, correção de itens e liberação de reserva; também falta implementar a jornada visual de liberação de reserva antes de declarar a cobertura de frontend completa.

## 11. Fase 5 — Onda 4: governança e escala (primeira fatia implementada)

Os relatórios da Central já são calculados por RPC no Supabase, com filtros de período, Ata e órgão, catálogo protegido por perfil e exportações CSV/PDF precedidas e finalizadas por auditoria. Nesta fatia, a migration `20261215103000_compras_onda4_relatorios_paginacao.sql` criou `compras_relatorio_pagina`, com `offset`, limite máximo de 100, total derivado no backend e execução somente para `authenticated`. A tabela não usa mais o padrão “mostrar mais” nem fatia uma lista integral do navegador: cada página é solicitada ao Supabase, exibindo faixa, total, página atual e controles anterior/próxima. Nenhuma fórmula é recalculada no navegador.

A fila de pendências já usa consultas server-side com `count: exact` e `range` de 25 registros, filtros de abertas/severidade/busca, KPIs separados e encaminhamento para a jornada compatível. A tela de saldos também usa RPC paginada. A exportação continua autorizada pelo contrato existente: registra tipo, formato, filtros permitidos, quantidade, `request_id` e status sem gravar linhas ou valores no ledger de auditoria.

**Limites explícitos desta fatia:** a RPC de página reutiliza os builders legados com uma janela interna segura de até 5.000 linhas; quando o relatório excede essa janela, a API pede refinamento de filtros em vez de exibir uma página falsa. Ainda faltam filtros server-side por unidade, fornecedor, pedido e responsável quando aplicáveis, builders nativos com contagem sem janela interna de 5.000, uma fila server-side específica para saldo insuficiente e vencimentos atrasados, e uma jornada de liberação de reserva. Nenhum desses pontos foi simulado no frontend.
