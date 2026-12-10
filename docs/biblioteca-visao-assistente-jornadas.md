# Visão do assistente de jornadas — Biblioteca Municipal

## Tese de produto

A Biblioteca deve operar por **jornadas de trabalho verificáveis**, e não por telas que apenas expõem tabelas e botões. O assistente conduz o servidor até uma decisão operacional: identifica o registro certo, coleta uma informação por vez, verifica regras, mostra o efeito da ação, pede confirmação, grava uma única vez e devolve um recibo.

A conversa não é um agente livre. Ela é a interface de uma máquina de estados determinística, com regras em módulos puros, acesso ao banco atrás de serviços injetáveis e RPCs chamadas somente no estado de execução após confirmação. O produto ganha valor quando reduz erro de balcão, evita gravação parcial, preserva contexto entre áreas e transforma pendências em trabalho priorizado.

A regra transversal é simples: **nenhuma seleção, atalho ou botão auxiliar grava por conta própria**. Toda escrita passa por conferência atual, resumo explícito, confirmação do operador, proteção contra repetição e retorno comprovável.

## O padrão de toda jornada em sete passos

Todas as jornadas, de empréstimo a inventário, seguem o mesmo contrato. O texto, as restrições e a RPC mudam por domínio; a semântica não.

1. **Abrir contexto.** Criar `journeyId`, registrar operador, origem, tipo de jornada e IDs conhecidos. O contexto pode começar vazio ou já conter leitor, obra, empréstimo, reserva, exemplar ou missão de inventário.
2. **Perguntar uma coisa.** Solicitar apenas o próximo dado necessário. Exibir resultados clicáveis, permitir trocar a escolha e manter uma ficha lateral com o que já foi confirmado.
3. **Consultar e validar.** Buscar o estado atual por serviço. Verificar existência, duplicidade, permissão, situação, disponibilidade, dependências e regras de negócio. A consulta não altera dados.
4. **Tratar restrições.** Mostrar o impedimento em linguagem operacional, com motivo, impacto e somente as ações suportadas. Uma solução que grava, como devolver item ou resolver bloqueio, abre uma subetapa própria de confirmação.
5. **Revisar proposta.** Exibir entidade afetada, valores antes e depois, vínculos, prazo, origem e destino, quantidade, motivo e consequência esperada. Informar o que não será alterado quando isso evitar interpretação errada.
6. **Confirmar e executar uma vez.** Revalidar estado, permissão e concorrência. Só então chamar a operação. Desabilitar repetição, associar idempotência à jornada e distinguir execução em andamento de sucesso.
7. **Fechar ou encaminhar.** Mostrar recibo, identificador, estado final e auditoria quando disponível. Atualizar a ficha e a fila. Em erro, preservar o resumo como não gravado, explicar o próximo passo e permitir tentar novamente sem duplicar o efeito.

Os estados comuns são `aguardando_entrada`, `consultando`, `restricao_encontrada`, `aguardando_confirmacao`, `executando`, `concluida`, `falha_recuperavel` e `cancelada`. Os eventos mínimos são início, etapa concluída, restrição exibida, solução iniciada, navegação, retomada, confirmação exibida, confirmação aceita, confirmação cancelada, sucesso, erro e abandono. Esses eventos não devem conter CPF ou dados pessoais desnecessários.

## Plano por ondas

As ondas são cumulativas. Uma jornada aparece uma única vez na onda em que sua entrega deve começar. As capacidades transversais da Onda 0 sustentam todas as ondas seguintes.

### Onda 0 — Fundação do assistente e correção das quebras atuais

**Objetivo:** criar o contrato único de jornada e retirar as gravações diretas que contradizem o padrão do Balcão.

Entregas:

- Criar `JourneyContext` serializável com `journeyId`, tipo, origem, operador, etapa, IDs, dados coletados, restrições, confirmações, versão da consulta, status e expiração.
- Unificar a máquina de estados, mensagens, tratamento de erro, confirmação, recibo, proteção contra duplo clique e revalidação pré-RPC.
- Corrigir primeiro as quebras de circulação: reservar para o leitor dentro do empréstimo, criar inscrição, reativar inscrição e resolver bloqueio devem mostrar resumo e aguardar confirmação.
- Expor renovação, devolução e retirada de reserva pelo mesmo contexto do leitor, sem pedir nova identificação ao trocar de aba.
- Instrumentar os eventos da jornada e criar serviço simulado para testar fluxos completos sem Supabase.
- Definir contratos de serviço para catálogo, auxiliares, exemplares, localização, inventário, configurações, documentos e pendências antes de criar telas que prometam gravação.

**Saída da onda:** qualquer escrita da circulação passa pelo mesmo padrão de confirmação; uma jornada pode sair para uma tela autorizada e voltar com contexto preservado; erros de concorrência e permissão têm recuperação comum.

### Onda P0 — Trabalho diário que não pode falhar

**Circulação e leitores**

- Empréstimo com impedimento, solução inline e retomada na etapa do livro.
- Devolução parcial com seleção explícita dos exemplares e indicação de encerramento ou pendência.
- Renovação com prazo atual, renovações usadas, limite e encaminhamento para devolução quando impedida.
- Reserva com disponibilidade, duplicidade, orientação de empréstimo imediato e confirmação também no atalho interno.
- Retirada de reserva com rechecagem de reserva, leitor, exemplar, prazo e criação do empréstimo.
- Identificação e inscrição do leitor com confirmação separada para pessoa e inscrição quando ambas forem gravadas.
- Diagnóstico e resolução de bloqueio com motivo, confirmação e nova conferência.

**Catálogo e auxiliares**

- Localizar obra por título, autor, ISBN, editora, categoria ou código, com resultados ordenados e próximos passos.
- Cadastrar obra com detecção de duplicidade, coleta progressiva, associações e revisão final.
- Corrigir dados bibliográficos com comparação antes/depois e revisão de vínculos removidos e adicionados.
- Catalogar obra com autor, editora e categoria existentes ou novos, com decisão explícita diante de nomes semelhantes.
- Inativar auxiliar com consulta de obras dependentes, preservação de histórico e alteração apenas de status.
- Revisar autoria e classificação sem apagar e recriar vínculos sem que o servidor veja o impacto.

**Exemplares e localização**

- Cadastrar exemplar com obra ativa, tombo único, situação e conservação válidas e localização opcional apenas quando cadastrada.
- Alterar situação ou conservação com motivo, dependências de circulação e confirmação antes de retirar disponibilidade.
- Atribuir ou transferir exemplar entre estante e prateleira ativas, mostrando origem, destino e motivo.
- Cadastrar, ajustar ou inativar estante e prateleira com validação de hierarquia e dependências.

**Reservas e operação**

- Liberar a próxima reserva com prévia do leitor, obra, exemplar, critério da fila e prazo de retirada.
- Expirar ou cancelar reservas com motivo estruturado, conjunto afetado e confirmação.
- Transformar a tela inicial do Balcão em fila de trabalho, conforme especificado abaixo.
- Criar a central de pendências para atrasos, reservas liberadas, falhas operacionais e itens sem tratamento.

**Administração e saída**

- Revisar e alterar configurações com rascunho, validação entre campos, simulação e confirmação.
- Montar relatório, apresentar métricas e recorte, e confirmar antes de exportar ou imprimir.
- Anexar documento contextualizado a livro ou leitor, validando arquivo antes do upload e confirmando antes do registro.

**Saída da Onda P0:** o servidor consegue executar o trabalho diário por intenção, com confirmação uniforme, rechecagem e recibo. As telas legadas continuam acessíveis apenas enquanto cada ação equivalente já tiver uma jornada segura.

### Onda P1 — Exceções, controle físico e gestão operacional

- Missão de inventário assistida: iniciar com escopo e concorrência, registrar leituras classificadas, agrupar divergências e concluir parcial ou totalmente com contagens explícitas.
- Conferência de localização durante inventário, distinguindo encontrado no local, em outro local, sem localização e não localizado.
- Central de pendências com adiamento, motivo, data de revisão, responsável e vínculo com auditoria, sem confundir leitura de notificação com resolução.
- Atendimento 360° ampliado com ficha cadastral, renovação direta, histórico de atendimento e retomada após navegação.
- Relatórios de impressão com cabeçalho, período, método de contagem, totais e layout próprio.
- Revisão de checklist documental por entidade e finalidade, sem declarar validade jurídica a partir da existência do arquivo.
- Revisão de bloqueios encerrados, ativos e reaplicados, com linha do tempo mínima e distinção entre prazo vencido e resolução.
- Consultas de acervo por localização e operação de transferência com verificação de mudança concorrente.

### Onda P2 — Escala, governança e evolução controlada

- Paginação e consultas server-side para acervo, inventário, auditoria, notificações e relatórios grandes.
- Histórico de versão, vigência futura, comparação e rollback de configurações quando a política da Biblioteca for aprovada.
- Auditoria transversal que relacione jornada, versão da conferência, operador, RPC, entidade e resultado.
- Gestão de responsáveis e prazos de pendências, com filtros por prioridade, origem, idade e estado.
- Operações documentais de substituição, exclusão lógica e correção de associação, com política de retenção definida.
- Relatórios adicionais de reservas, inventário, bloqueios e auditoria somente após contratos de dados e métricas aprovados.
- Ações em lote selecionáveis, com prévia individual, resultado por item e idempotência.
- Configuração formal de checklists, estados de conservação, transições de situação e regras de localização.

P2 não deve ser usado para mascarar lacunas de P0. Se uma operação não tiver RPC, regra de negócio ou auditoria compatível, a interface deve encaminhar o caso em vez de simular que o assistente resolveu.

## As oito jornadas que mais diferenciam o produto

Estas jornadas formam a demonstração principal do produto. Elas combinam risco operacional alto, frequência de uso e uma experiência difícil de obter com CRUD.

1. **Empréstimo com impedimento e retomada.** O sistema encontra bloqueio, atraso, limite ou inscrição inativa, resolve o que o balcão suporta e volta ao mesmo ponto sem perder leitor, livro ou prazo.
2. **Reserva com verificação de fila e retirada.** A reserva evita duplicidade, orienta empréstimo imediato quando há exemplar livre e fecha o ciclo com exemplar, empréstimo e encerramento da reserva.
3. **Devolução parcial com rechecagem do leitor.** O servidor escolhe os itens que retornaram, vê o que permanece pendente e recebe a nova situação de circulação sem falso encerramento.
4. **Catalogação assistida com auxiliares resolvidos.** A obra, autores, editora e categorias são revisados numa única proposta, sem duplicar nomes nem abandonar o contexto para abrir três cadastros.
5. **Exemplar e localização com conferência física.** O sistema conecta tombo, obra, situação, estante e prateleira, protege transferências e transforma divergência de inventário em fila acionável.
6. **Central de pendências acionável.** Notificação, atraso e reserva deixam de ser linhas passivas. Cada item tem origem, prioridade, idade, próxima ação e confirmação ligada ao resultado.
7. **Configuração com simulação de impacto.** O responsável vê antes/depois, exemplos de prazo, limite, renovação e reservas, além do que não será alterado, antes de salvar uma política.
8. **Inventário como missão assistida.** Início, leitura, divergência, conclusão parcial e cancelamento têm escopo, contagens e motivos. Uma leitura nunca altera cadastro automaticamente.

Essas oito jornadas devem ter protótipos navegáveis, testes de serviço simulado e testes de concorrência antes da expansão do catálogo de jornadas.

## Balcão como fila de trabalho inteligente

O Balcão deixa de ser uma grade de cartões e passa a ser a entrada do trabalho do dia. No topo, exibe quatro números clicáveis: empréstimos abertos, devoluções previstas, atrasos e reservas aguardando retirada. Cada número abre uma fila filtrada, não apenas uma aba.

A fila única combina fontes existentes: reservas aguardando retirada, empréstimos atrasados, bloqueios que impedem atendimento, notificações não tratadas, inventários em execução, divergências recentes e falhas recuperáveis. Cada item mostra origem, prioridade, idade, leitor ou obra, estado atual, responsável quando houver e próxima ação suportada.

A ordenação inicial considera impacto no atendimento, idade e prazo operacional. Reserva com retirada próxima e leitor aguardando no balcão vem antes de tarefa administrativa. O servidor pode filtrar por origem, prioridade, estado, período, leitor, obra, empréstimo ou reserva. Ler uma notificação muda apenas o estado de leitura; tratar a pendência exige uma jornada e evidência da operação.

Ao abrir um item, o Balcão reconsulta a entidade. Se o estado mudou, a fila mostra a mudança antes de oferecer ação. O servidor pode iniciar agora, adiar com motivo e data de revisão, abrir a tela de governança ou marcar como sem ação quando essa opção estiver definida pela política.

A tela mantém uma ação primária clara, como “Registrar devolução”, “Registrar retirada”, “Resolver bloqueio” ou “Revisar inventário”. A ação nunca executa diretamente. Ela abre a jornada contextualizada, com leitor, obra, empréstimo ou reserva já preenchidos. Depois do recibo, o item sai da fila ou muda de estado e a fila é atualizada.

## Memória de contexto e retomada

A memória de trabalho é um objeto explícito, não um conjunto de estados locais espalhados pelos componentes. O mínimo é:

```ts
type JourneyContext = {
  journeyId: string;
  type: JourneyType;
  operatorId: string;
  origin: { screen: string; entityId?: string };
  step: string;
  readerId?: string;
  bookId?: string;
  loanId?: string;
  reservationId?: string;
  itemIds?: string[];
  collected: Record<string, unknown>;
  constraints: Constraint[];
  confirmedActions: ConfirmedAction[];
  lastReadAt: string;
  status: JourneyStatus;
};
```

O contexto deve sobreviver à troca de aba e à abertura de telas autorizadas na mesma sessão. Ao retornar, a interface diz “Retomando de onde paramos”, reapresenta o resumo e pergunta apenas o dado faltante. Se `lastReadAt` estiver expirado ou a entidade tiver versão diferente, o sistema consulta novamente antes de permitir confirmação.

Cada confirmação recebe uma chave idempotente derivada de `journeyId` e da ação. Repetir clique, reabrir a aba ou recarregar a página não pode criar segundo empréstimo, reserva, devolução, renovação ou retirada. O contexto confirmado não é desfeito por uma edição auxiliar.

Quando a solução de uma pendência termina, a jornada retorna à etapa de origem com os campos não afetados. Se faltar permissão, o contexto fica pendente e aponta para Governança. O operador pode cancelar sem escrita, trocar de entidade ou reiniciar de modo explícito.

## Critérios de aceite do produto

Uma jornada só está pronta quando:

- começa por gatilho e contexto identificáveis;
- faz uma pergunta ou coleta principal por vez;
- permite corrigir seleção anterior;
- bloqueia confirmação sem entidades e itens válidos;
- mostra resumo com identificadores, valores, vínculos, impacto e operador;
- revalida permissão, estado, duplicidade, disponibilidade e concorrência imediatamente antes da escrita;
- executa uma única operação após confirmação explícita;
- traduz recusa da RPC em próximo passo e não exibe sucesso falso;
- mostra recibo, estado final e auditoria apenas quando suportados pelo backend;
- atualiza fila, ficha e indicadores após sucesso;
- preserva dados coletados após erro recuperável;
- cancela sem efeito colateral;
- tem teste de máquina de estados, teste de serviço simulado, teste de componente e teste de concorrência.

Para cada domínio, os testes devem cobrir o caminho feliz, dado inexistente, duplicidade, restrição, cancelamento, falha de rede, permissão insuficiente, mudança entre consulta e confirmação e repetição da confirmação.

## Métricas de sucesso

O painel do assistente deve medir o trabalho sem registrar dados pessoais desnecessários. As métricas mínimas são:

- **Conclusão por jornada:** percentual de jornadas iniciadas que terminam com recibo ou encaminhamento válido.
- **Cancelamento seguro:** percentual de cancelamentos antes da gravação, sem escrita indevida.
- **Tempo por etapa:** mediana entre abertura, seleção, restrição, confirmação e conclusão.
- **Retomada:** percentual de jornadas retomadas após troca de tela que chegam ao mesmo objetivo sem reiniciar.
- **Resolução no balcão:** percentual de impedimentos resolvidos dentro da jornada de origem.
- **Falhas de concorrência:** quantidade de recusas por estado alterado entre conferência e confirmação, com taxa de recuperação.
- **Duplicidade evitada:** tentativas bloqueadas por reserva, tombo, ISBN, autor, editora, categoria ou documento já existente.
- **Escritas inválidas:** meta de zero confirmação sem entidade válida, zero sucesso falso e zero efeito duplicado.
- **Adoção da fila:** percentual de ações diárias iniciadas pela fila e tempo até tratar itens prioritários.
- **Qualidade percebida:** taxa de correção de etapa antes da confirmação e avaliação curta do servidor após a jornada.

As metas numéricas devem ser definidas depois de uma semana de linha de base. O lançamento pode começar com metas de segurança: zero escrita sem confirmação, zero duplicação por repetição e 100% dos erros de RPC com estado não concluído.

## O que deve deixar de ser tela CRUD

A mudança não é colocar um chat ao lado de cada tabela. Algumas telas devem perder o papel de ponto principal de gravação.

- **Empréstimo, devolução, renovação, reserva e retirada** devem ser jornadas; listas servem para consulta, seleção e abertura contextual.
- **Leitor e inscrição** devem usar identificação, situação e revisão; `ReaderForm` não deve salvar inscrição diretamente sem confirmação.
- **Livro** deve separar localizar, cadastrar, corrigir e manter status. O formulário completo deixa de ser o caminho principal de criação e edição.
- **Autor, editora e categoria** deixam de ser linhas isoladas com editar/inativar. A ação deve mostrar duplicidade, obras vinculadas e impacto.
- **Exemplar** deixa de ser `SimpleForm` de campos livres. Cadastro, situação, conservação e localização precisam de jornadas distintas.
- **Estantes e prateleiras** deixam de ser consulta sem operação. Estrutura física, hierarquia e dependências devem ser verificadas antes de qualquer alteração.
- **Bloqueios** deixam de ter Resolver direto e reaplicação opaca. Cada ação precisa de motivo, lote revisável ou contexto individual.
- **Reservas** deixam de ter liberar, expirar e cancelar no clique. O painel vira fila e cada mutação abre revisão explícita.
- **Inventário** deixa de ser sequência de botões que grava leituras sem diagnóstico. A missão mostra escopo, divergências e conclusão.
- **Configurações** deixam de salvar formulário bruto. O responsável edita um rascunho, simula impacto e confirma a política.
- **Relatórios** deixam de exportar a tela atual sem contexto. O servidor confirma recorte, quantidade, colunas e método de contagem.
- **Documentos** deixam de fazer upload no `onChange`. O anexo precisa de entidade, finalidade, validação e confirmação.

As tabelas continuam úteis para consulta, paginação e auditoria. O que deixa de existir é a gravação silenciosa por modal, formulário genérico, prompt do navegador ou botão administrativo sem prévia. A equipe deve tratar cada ação de persistência como um contrato de jornada testável, com serviço injetável, máquina de estados e resultado observável.
