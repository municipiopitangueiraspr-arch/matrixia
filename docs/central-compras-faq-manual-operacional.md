# Central de Gestão de Saldos, Pedidos e Entregas
## FAQ e manual operacional

**Versão: 30/11/2026**

> **Importante:** este manual descreve o comportamento indicado pelo código e pela documentação examinados. Não representa homologação funcional. A homologação autenticada por usuário, papel e município, incluindo autorizações, transições, concorrência, Storage e retries, continua pendente. A existência de tela, RPC, migration ou grant não comprova que uma ação esteja autorizada ou funcione em produção.

## 1. Finalidade e escopo

A Central reúne fluxos de consulta e cadastro de atas, monitoramento e consulta de saldos/consumo, montagem e tramitação de pedidos, aprovações, recebimentos, ocorrências, encerramento e relatórios. A navegação é apresentada dentro da aplicação Matrixia, em um shell com workspaces internos.

A Central atual **não contém fluxo de aditivos no frontend**: esse fluxo foi retirado da interface e o backend foi preservado para eventual módulo separado. Não trate tabelas ou RPCs preservadas como uma funcionalidade operacional desta Central. Relatórios de aditivos também são removidos da lista pelo frontend observado.

Aplicativos, adaptadores e rotas legados são preservados enquanto a migração e a cobertura pelo shell atual não estiverem comprovadas. A existência dos caminhos legados não confirma que todos os workspaces tenham rota própria; os workspaces observados alternam por estado interno.

As telas podem exibir dados e ações, mas **não há mapeamento confirmado de papéis organizacionais para permissões efetivas**. Não atribua funções de administrador, gestor, aprovador ou solicitante a um perfil sem confirmação autoritativa e homologação.

**Fontes desta seção:** `client/src/components/procurement/CentralFluxosComprasModule.tsx`; `client/src/components/ProcurementOperationsModule.tsx`; `docs/central-compras-matriz-tecnica-item-13.md`; `docs/central-compras-homologacao-item-13.md`.

## 2. Como acessar e navegar

1. Acesse a aplicação Matrixia e autentique-se.
2. No dashboard, selecione **Administração e Finanças** para chegar à área da Central.
3. Use a navegação lateral para alternar entre Visão geral, Consulta de Atas, Cadastrar Ata, Saúde das Atas, Saldos e consumo, Meu Carrinho, Solicitações, Aprovações, Recebimentos, Pendências, Todos os pedidos, Relatórios e FAQ e manual.
4. **Voltar aos módulos** retorna ao nível de módulos; **Atualizar dados** solicita nova carga dos dados da Central.
5. Se a carga inicial falhar, a interface informa o erro e oferece nova tentativa. Para sair, use **Sair da conta** no cabeçalho.

A navegação entre workspaces é local à Central; não há rota individual observada para cada workspace. Os caminhos do roteador observados são `/`, `/matrixia`, `/matrixia/` e `/matrixia/governanca`; não use isso como garantia de que não existam adaptadores ou links legados em outras partes da aplicação.

O cabeçalho mostra identidade/e-mail da sessão, não um papel organizacional. O catálogo lateral observado não filtra opções por papel. Isso não prova autorização para executar as ações correspondentes.

**Fontes:** `client/src/App.tsx`; `client/src/components/procurement/CentralFluxosComprasModule.tsx`; `client/src/components/procurement/central/CentralSidebar.tsx`; `client/src/components/procurement/central/CentralHeader.tsx`; `client/src/components/procurement/central/CentralWorkspaceLayout.tsx`.

## 3. Procedimentos

### 3.1 Consultar atas e documentos disponíveis

1. Abra **Consulta de Atas** e aguarde o carregamento da lista autorizada pelo backend.
2. Pesquise por número, processo, pregão, objeto ou fornecedor; use os filtros de situação, fornecedor e órgão responsável. A lista também oferece favoritas/todas e visualização em cards ou lista.
3. Abra uma ata para consultar vigência, fornecedor, processo/pregão, valor, itens/saldos, consumo, órgãos consumidores, pedidos/reservas/entregas, documentos e histórico.
4. A abertura de documento usa URL assinada do Storage privado. No detalhe, documentos são apresentados para leitura; abrir um documento não altera os dados publicados da ata.

A visualização inicial de favoritas não deve ser interpretada como ausência de atas: se o usuário ainda não tiver favoritas, a tela não oculta a lista por esse motivo; também é possível escolher todas.

**Fontes:** `client/src/components/ProcurementMinutesModule.tsx`; `client/src/components/ProcurementMinuteDetailPage.tsx`; `client/src/lib/atas.ts`.

### 3.2 Cadastrar ata

1. Em **Cadastrar Ata**, inicie cadastro ou edição pela listagem disponível.
2. Preencha número, objeto, fornecedor, órgão responsável, vigência e ao menos um item.
3. A validação visível verifica vigência não invertida, campos do item, quantidade positiva, valor não negativo e número de item sem repetição.
4. Salvar é uma operação diferente de consultar uma ata. A interface encaminha as mutações ao Supabase; a implementação descrita não substitui homologação autenticada.

Não presuma que o perfil que vê o formulário está autorizado a publicar ou editar. A autorização por usuário/papel/município permanece pendente de confirmação.

**Fontes:** `client/src/components/procurement/ProcurementRegistrationPage.tsx`; `TODO.md`; `docs/central-compras-homologacao-item-13.md`.

### 3.3 Revisar saúde e saldos

1. Em **Saúde das Atas**, examine indicadores e alertas de vigência encerrada/próxima, ausência de data, risco de vencimento em até 90 dias, saldo crítico, divergência e documentos ausentes.
2. Use os filtros e o detalhamento da linha para investigar; abrir o detalhe é consulta, não ajuste.
3. **Reconciliar** aciona uma RPC. **Corrigir saldo** solicita valor não negativo e justificativa com pelo menos 10 caracteres antes de chamar a RPC de ajuste.
4. Em **Saldos e consumo**, consulte por ata, item, órgão ou período. A tela usa consulta canônica do backend e não substitui falha da fonte por cálculo local.
5. Observe saldo oficial, reservado, consumo e estado de divergência. Ajuste de saldo e reconciliação são ações transacionais separadas da consulta.

Os filtros de órgão/período da tela de saldos não limitam o alcance da reconciliação: a chamada usa a ata selecionada ou nulo e limite 2000. Valores de detalhe e snapshot canônico podem ter bases distintas; considere a fórmula e o indicador de divergência, sem tratá-los como intercambiáveis.

Alertas de vigência/saldo são monitoramento; não há confirmação de bloqueio automático de novos pedidos por vencimento.

**Fontes:** `client/src/components/procurement/ProcurementHealthPage.tsx`; `client/src/components/procurement/ProcurementBalancesPage.tsx`; `client/src/lib/atas.ts`; `ATA_BACKEND_CONTRACTS.md`.

### 3.4 Criar pedido no carrinho e enviar

1. Em **Meu Carrinho**, selecione ata (ou todas), item, órgão solicitante e unidade organizacional. Informe número-base, e, quando aplicável, local e data prevista de entrega. O número-base inicial observado é `PED-AAAAMMDD`.
2. Adicione itens disponíveis. Um mesmo item não pode ser repetido no carrinho; quantidades inválidas, não positivas ou maiores que o saldo são bloqueadas na revisão/finalização. É possível alterar quantidade ou remover linha.
3. Revise agrupamentos e estimativas. A estimativa do navegador não é valor final: o backend revalida disponibilidade e valor. Itens de atas diferentes originam pedidos separados; quando aplicável, os números recebem sufixos `-1`, `-2` etc.
4. Confirme para criar rascunho(s). A RPC agrupa e grava cabeçalho/itens transacionalmente; se um grupo falhar, o contrato versionado prevê rollback. O carrinho é local à tela e se esvazia após sucesso. Criar rascunho **não** envia o pedido nem cria reserva.
5. Em **Solicitações**, para pedido em Rascunho, use **Enviar** para encaminhar à análise. É uma etapa distinta da confirmação do carrinho.

**Fontes:** `client/src/components/procurement/ProcurementCartPage.tsx`; `client/src/lib/atasOperations.ts`; `supabase/migrations/20261129005000_compras_finalizar_carrinho.sql`; `client/src/components/procurement/ProcurementOrdersPage.tsx`.

### 3.5 Aprovar, devolver, contestar, ajustar ou reprovar

1. Em **Aprovações** ou na tela do pedido, examine o estado apresentado antes de escolher uma ação.
2. Em Enviado para análise/Em análise, as ações exibidas podem incluir Aprovar, Devolver, Ajustar itens ou Reprovar. A disponibilidade visual não confirma autorização efetiva.
3. **Aprovar** pede confirmação. O contrato de aprovação consultado valida saldo e cria reserva ativa; não baixa saldo nem registra consumo.
4. **Devolver** solicita justificativa de pelo menos 10 caracteres e retorna o pedido para ajuste administrativo. **Reprovar** também solicita justificativa mínima de 10 caracteres.
5. Ajuste de itens fora de Rascunho exige quantidades positivas e justificativa mínima de 10 caracteres. Em Rascunho, a substituição de itens é uma chamada distinta.
6. Para pedido Devolvido, a interface permite **Aceitar devolução** ou **Contestar devolução**; contestar exige justificativa mínima de 10 caracteres. A interface informa que ambas as respostas retornam o pedido à aprovação.
7. Cancelamento é oferecido em estados anteriores à conclusão indicados pela interface e solicita justificativa mínima de 10 caracteres.

Essas condições descrevem a interface e os contratos citados, não uma validação funcional concluída. A revisão de transições canônicas/legadas segue pendente, especialmente a inconsistência documentada relativa a `EM_ANALISE`.

**Fontes:** `client/src/components/procurement/ProcurementOrdersPage.tsx`; `supabase/migrations/20261128223259_compras_fluxo_solicitacao_aprovacao.sql`; `client/src/lib/procurementStates.ts`; `docs/central-compras-matriz-tecnica-item-13.md`.

### 3.6 Registrar e receber entrega

1. No pedido, acione o fluxo de registrar entrega/conferência.
2. Informe data não futura e quantidade positiva para pelo menos um item. A interface examinada encaminha o tipo `PARCIAL`; isso não confirma, por si só, as transições finais aceitas pelo backend.
3. Documento e observação podem ser informados conforme os campos apresentados. O campo de referência de documento de entrega é texto; não comprova upload de arquivo.
4. Quando registrar divergência junto ao recebimento, informe tipo, descrição (mínimo observado: 5 caracteres) e severidade. O payload observado marca essa ocorrência como bloqueante.

**Importante — planejamento versus recebimento real:** `entregas_fracionadas` é planejamento/programação de entregas. Não é registro de recebimento real. A operação de recebimento é a conferência/registro de entrega, com quantidades efetivamente recebidas.

**Fontes:** `client/src/components/procurement/ProcurementOrdersPage.tsx`; `client/src/components/ProcurementMinutesModule.tsx`; `docs/central-compras-matriz-tecnica-item-13.md`; `supabase/migrations/20261128235000_compras_recebimentos_divergencias_pendencias.sql`.

### 3.7 Registrar e resolver ocorrência

1. Em **Pendências**, localize o pedido/entrega e use o fluxo de registro de ocorrência, ou registre a divergência durante a conferência quando essa opção estiver disponível.
2. Informe tipo, descrição e severidade. A interface da fila valida descrição de pelo menos 5 caracteres.
3. Use filtros de aberta/resolvida, severidade ou texto para localizar a ocorrência.
4. Para resolver, informe texto de resolução de pelo menos 5 caracteres e envie a ação. A interface informa que o estado do pedido é recalculado pelo backend.

Ocorrências são eventos operacionais de pedido/entrega; não são tarefas ou obrigações de processos/contratos e não há conversão automática confirmada. Campos de responsável, prazo, instrução e evidência constam do tipo de dados, mas não são preenchidos pela tela de fila examinada.

**Fontes:** `client/src/components/procurement/ProcurementIssuesPage.tsx`; `client/src/components/procurement/ProcurementOrdersPage.tsx`; `docs/central-compras-matriz-tecnica-item-13.md`.

### 3.8 Conciliar consumo e encerrar pedido

1. Após recebimento, use **Conciliar consumo** no pedido/entrega. O frontend propõe por item quantidade entregue menos consumo já lançado, limitada à quantidade solicitada; é possível editar quantidade e observação.
2. A conciliação é vinculada ao item de entrega selecionado. Não a confunda com consulta de saldo ou com o planejamento `entregas_fracionadas`.
3. Na tela que aplica as verificações documentadas, o encerramento exige pedido em estado RECEBIDO, consumo integral de cada item e nenhuma ocorrência bloqueante não resolvida. Outra interface também desabilita Encerrar enquanto houver reserva ATIVA.
4. Se as condições não forem atendidas, não trate o pedido como encerrado. As invariantes finais dependem da RPC e ainda não foram homologadas funcionalmente.

**Fontes:** `client/src/components/procurement/ProcurementOrdersPage.tsx`; `client/src/components/ProcurementMinutesModule.tsx`; `supabase/migrations/20261128235900_compras_conciliacao_consumo_encerramento.sql`; `supabase/migrations/20261130093116_compras_item2_auditoria_idempotencia.sql`.

### 3.9 Anexar e abrir documentos

O detalhe da ata permite abrir documentos disponíveis. O envio de arquivo confirmado na interface é específico ao documento original da importação assistida de uma ata existente; não é um anexo genérico para qualquer operação.

1. No detalhe da ata, a aba **Documentos** lista metadados de documentos disponíveis. **Abrir documento** solicita URL assinada com validade de 300 segundos.
2. Para enviar o original da importação, abra **Cadastrar Ata**, selecione ou salve primeiro a ata existente e, na seção **Importações e revisões**, use **Importar documento**. O controle está ligado ao handler de upload, que cria uma revisão para conferência. Isso não oferece anexação genérica de PEDIDO, ENTREGA, OCORRÊNCIA ou ESTORNO pela Central.
3. Os limites verificados no helper/RPC são 1 byte a 25 MiB e PDF, Word, Excel, PNG ou JPEG. A migration contempla entidades ATA, PEDIDO, ENTREGA, OCORRENCIA e ESTORNO; essa capacidade do backend não prova que exista um controle de upload na interface para cada entidade. A referência textual de entrega não equivale a upload.
4. Se houver falha de upload/confirmação, a compensação pode não concluir; a mensagem pode indicar documento/caminho e necessidade de reconciliação. Não conclua que o arquivo foi removido sem confirmação.

O backend aceita genericamente `ADITIVO` em parte do contrato documental, mas isso não constitui opção operacional comprovada na Central atual.

**Destino documental da Central:** permanece `compras_documentos_modulo` e o bucket privado `compras-documentos`. Não há migração nem backfill para `compras_documentos`/`compras_documento_versoes` nesta etapa. Uma consolidação futura depende de mapa de equivalência, dependências e plano de migração aprovados.

**Fontes:** `client/src/lib/atasOperations.ts`; `client/src/components/procurement/ProcurementRegistrationPage.tsx`; `client/src/components/ProcurementMinutesModule.tsx`; `client/src/components/ProcurementMinuteDetailPage.tsx`; `client/src/lib/atas.ts`; `supabase/migrations/20261130011030_compras_documentos_upload_seguro.sql`; `docs/central-compras-homologacao-item-13.md`.

### 3.10 Importar, revisar e publicar ata

1. Cadastro direto e importação assistida são fluxos distintos. A importação observada exige ata existente e selecionada/salva; está vinculada à ata e ao município.
2. Com a ata existente selecionada/salva, use **Importar documento** na seção **Importações e revisões**. A revisão é criada em staging com referência ao documento e snapshot-base; não há evidência de extração automática do arquivo.
3. Confira manualmente os campos/itens contra o original, resolva pendências e salve a revisão em análise. Salvar a revisão não altera a ata oficial.
4. Valide quando não houver pendências e os campos requeridos estiverem preenchidos. A etapa de validação não publica automaticamente.
5. Antes de publicar, a interface solicita análise de conflitos com a versão atual e pode apresentar conflitos para confirmação humana. A publicação requer estado VALIDADO e confirmação explícita; o backend reanalisa antes de publicar.
6. A publicação descrita atualiza a ata vinculada e itens existentes identificados por `item_ata_id`; não cria nem remove itens. Saldos consumidos/reservados não são alterados segundo a migration citada.

Um documento pode ficar disponível mesmo se a criação posterior da revisão falhar. A implementação descrita não comprova idempotência funcional de ponta a ponta nem homologação autenticada.

**Fontes:** `client/src/components/procurement/ProcurementRegistrationPage.tsx`; `client/src/lib/atasOperations.ts`; `supabase/migrations/20261127170000_compras_atas_importacao_revisao.sql`; `supabase/migrations/20261127185000_compras_atas_importacao_publicacao.sql`; `docs/central-compras-homologacao-item-13.md`.

### 3.11 Relatórios e exportação

1. Abra **Relatórios** ou o atalho para relatórios operacionais no overview. O catálogo é carregado do backend; relatórios cujo identificador ou título contém “aditiv” são removidos da lista no frontend observado.
2. Escolha relatório/grupo ou favorito. Favoritos são descritos pela interface como salvos na conta.
3. Preencha apenas filtros habilitados para o relatório — período, ata e órgão, conforme aplicável — e aplique. Limpar remove os filtros e solicita novamente sem eles.
4. Confira resumo, filtros efetivos, município, usuário, quantidade de linhas e aviso de truncamento. A tabela pode mostrar inicialmente apenas parte dos resultados; exportação usa as linhas retornadas pelo backend, não apenas as visíveis naquele momento.
5. Escolha CSV ou PDF. Ambos são gerados no navegador a partir do resultado recebido. CSV usa ponto e vírgula, UTF-8 com BOM e CRLF; há neutralização de prefixos de fórmula em campos textuais.
6. O limite padrão enviado pelo frontend é 2.000 linhas; a RPC versionada limita a consulta a 1–5.000. Resultado truncado não recupera automaticamente linhas adicionais; refine os filtros se necessário.

**Auditoria de exportações — estado desta preparação local:** foi integrado ao código local um fluxo fail-closed: antes de gerar/disparar o arquivo, a interface chama `compras_iniciar_exportacao_auditada`; após o download, chama `compras_finalizar_exportacao_auditada` com `CONCLUIDA` ou `FALHOU`. O backend deriva usuário e município da sessão, permite apenas relatórios ativos da Central (sem aditivos) e filtros allowlisted, deduplica por `request_id` e persiste somente metadados em `auditoria_exportacoes`. Se o início falhar, o download não é realizado; se a finalização falhar, a interface avisa que o estado pode continuar `INICIADA`, para reconciliação. A leitura dos registros continua restrita a ADMIN e não são armazenados arquivos, linhas ou valores.

**Dependência de ativação:** a migration forward local `20261130113500_compras_item13_auditoria_exportacoes_governanca.sql` cria essas RPCs e as colunas/índice necessários, mas não foi aplicada ao Supabase; o frontend também não foi publicado nesta etapa. Portanto, não assuma que a versão atualmente publicada já audite cada exportação. A homologação autenticada H13 permanece pendente.

**Fontes:** `client/src/components/procurement/ProcurementReportsPage.tsx`; `client/src/lib/relatoriosApi.ts`; `client/src/lib/relatorios.ts`; `client/src/lib/download.ts`; `supabase/migrations/20261129142153_compras_relatorios_rpc.sql`; `docs/central-compras-matriz-tecnica-item-13.md`.

## 4. FAQ: devolução para ajuste versus estorno

**Devolução é o mesmo que estorno?** Não. Devolução é retorno administrativo para ajuste do pedido; estorno é um fluxo separado. Devolução não deve ser descrita como devolução física de mercadoria.

**O que acontece na devolução?** A interface pede justificativa mínima de 10 caracteres e quantidades sugeridas; a resposta à devolução é outra ação. Aceitar ou contestar encaminha o pedido de volta à aprovação segundo a interface observada; contestação pede justificativa mínima de 10 caracteres.

**Quando aparece solicitação de estorno?** A interface a apresenta para pedido APROVADO, coleta justificativa mínima de 10 caracteres e quantidades por item, e mostra aprovação para estorno PENDENTE. A decisão documentada diz que a solicitação recusa itens com entrega registrada e que a aprovação aceita recompõe `saldo_quantidade` e `saldo_valor` do item da ata.

**Isso altera estoque físico ou contabilidade?** Não há base verificada para afirmar lançamento contábil, crédito/pagamento ao fornecedor ou alteração de estoque/inventário físico. Não infira esses efeitos.

**O contrato de estorno foi verificado no SQL local?** Não. As definições versionadas das RPCs de estorno/devolução citadas não foram localizadas no clone examinado; os efeitos acima são limitados à documentação técnica. Permissões efetivas e homologação também permanecem pendentes.

**Fontes:** `client/src/components/procurement/ProcurementOrdersPage.tsx`; `TODO.md`; `docs/central-compras-matriz-tecnica-item-13.md`; `docs/central-compras-homologacao-item-13.md`.

## 5. Erros, limites e o que registrar/contatar

- **Falha no carregamento ou RPC:** a interface pode apresentar erro do Supabase ou mensagem genérica e solicitar atualização. Registre qual workspace e ação estavam em uso, o estado exibido, horário aproximado e texto do erro apresentado; contate o suporte operacional responsável pela aplicação/Central usando esses dados. Não repita uma ação de negócio como se a primeira não tivesse sido gravada sem conferir o estado atualizado.
- **Saldo ou quantidade divergente:** registre ata, item, órgão/filtros usados, valor exibido e indicador de divergência; a reconciliação/ajuste é ação transacional, não simples consulta.
- **Justificativas:** a interface exige mínimo de 10 caracteres em ajuste de saldo, devolução, reprovação, contestação, ajuste de itens fora de rascunho, cancelamento e solicitação de estorno. Ocorrências/resolução usam mínimo observado de 5 caracteres.
- **Arquivo:** limite 25 MiB, tamanho mínimo de 1 byte e MIME aceitos PDF, Word, Excel, PNG e JPEG no fluxo de upload descrito. Erros podem indicar município/usuário não identificado, entidade/ID/caminho inválido, MIME ou tamanho incompatível, arquivo ausente, metadados pendentes ou falha de compensação.
- **Relatório truncado:** exportação inclui apenas o resultado recebido; limite padrão do cliente 2.000 e teto declarado pela RPC 5.000. Confira o aviso de truncamento.
- **Idempotência/retry:** wrappers documentados preservam chave e payload durante a sessão para operações indicadas; chave igual com payload diferente é recusada segundo a migration. Testes de timeout pós-commit, concorrência e repetição continuam pendentes. Não reutilize chave para uma nova ação de negócio.
- **Acesso negado ou dados inesperados:** registre usuário/identidade da sessão, município/escopo, workspace, ação, estado e mensagem. Não conclua que a ausência de dados prova ausência de permissão, nem que a presença de botão prova autorização.

Não forneça senhas em registros de suporte. Este manual não recomenda alterações manuais no banco; encaminhe dúvidas de autorização, estado ou consistência pelos canais operacionais já definidos para a aplicação, sem presumir um contato ou procedimento não evidenciado.

**Fontes:** `client/src/components/procurement/ProcurementOrdersPage.tsx`; `client/src/components/procurement/ProcurementIssuesPage.tsx`; `client/src/lib/atasOperations.ts`; `supabase/migrations/20261130011030_compras_documentos_upload_seguro.sql`; `client/src/lib/relatorios.ts`; `docs/central-compras-homologacao-item-13.md`.

## 6. Papéis e permissões: somente o que está evidenciado

- A aplicação entrega um objeto de sessão `User`, mostra nome/e-mail e oferece saída da conta. Isso não identifica um papel organizacional.
- O catálogo lateral observado é fixo e não tem filtragem visual por papel. Exibição de ação não confirma autorização para executá-la.
- Migrations específicas descrevem requisitos como `tenant_admin` ou `compras_manager` em certos fluxos de importação/publicação; isso não comprova o mapeamento desses nomes para cargos/perfis da organização nem autorização efetiva de uma conta concreta.
- Em documentos, a migration descreve guards de município e autoria para pré-registro/confirmação/cancelamento e Storage. Isso é contrato versionado, não resultado de homologação por perfil.
- Permissões efetivas de leitura/escrita, RPCs, Storage e isolamento municipal/papel seguem pendentes de testes autenticados.

**Fontes:** `client/src/components/procurement/central/CentralHeader.tsx`; `client/src/components/procurement/central/CentralSidebar.tsx`; `supabase/migrations/20261127170000_compras_atas_importacao_revisao.sql`; `supabase/migrations/20261130011030_compras_documentos_upload_seguro.sql`; `docs/central-compras-homologacao-item-13.md`.

## 7. O que ainda não está confirmado

1. **Homologação final:** H13-01 a H13-13 permanecem pendentes/reservados. Não se afirma que a homologação foi feita.
2. **Autorização e isolamento:** leitura/escrita, RPCs, Storage e segregação por município e papel precisam de execução autenticada com identidades/fixtures. Não está confirmado o mapeamento entre papéis organizacionais e permissões técnicas.
3. **Transições de estado:** o estado canônico `estado_fluxo` tem precedência no mapper; campos legados `status_aprovacao`/`status` continuam em compatibilidade. A documentação aponta lacuna envolvendo `EM_ANALISE` no guard; transições e sincronização não estão validadas.
4. **Concorrência e retries:** aprovação/saldo, recebimentos parciais/finais, conciliação, encerramento, timeout pós-commit e concorrência seguem cenários de homologação, não resultados aprovados.
5. **Recebimento final:** a tela analisada encaminha `PARCIAL`; não se deve extrapolar daí a semântica autoritativa de entrega final.
6. **Anexos:** o controle **Importar documento** está ligado ao fluxo de revisão de uma ata existente. O detalhe permite abrir documentos da ata. Uploads genéricos para pedidos/entregas/ocorrências/estornos não estão comprovados como controles da interface; upload/download, compensação e isolamento continuam sem homologação.
7. **Importação/publicação:** implementação e migrações descrevem revisão, conflito e publicação, mas acesso real por papel/município e idempotência ponta a ponta não foram testados funcionalmente.
8. **Exportações e auditoria:** a integração fail-closed e a migration estão preparadas localmente, sem aplicação remota ou publicação. A versão atualmente publicada pode não gerar registros de exportação; após ativação, ainda será necessário testar escopo, idempotência, transições, bloqueio por falha inicial e reconciliação de `INICIADA` na H13.
9. **Devolução/estorno:** as definições SQL locais das RPCs citadas não foram encontradas; efeitos relatados para estorno são apenas os documentados, sem inferência contábil ou de estoque.
10. **Aditivos e legados:** aditivos foram removidos do frontend desta Central e backend preservado para módulo separado. Rotas, adaptadores e aplicativos legados devem permanecer até migração e cobertura comprovadas; o inventário completo de dependências/rotas não foi concluído.
11. **Configurações municipais:** a decisão documental é manter classificações/configurações no escopo municipal, sem globalizar; a UI atual não comprova administração funcional dessas configurações nem autorização homologada.

**Fontes gerais de pendências:** `TODO.md`; `docs/central-compras-homologacao-item-13.md`; `docs/central-compras-matriz-tecnica-item-13.md`.
