# Plano para completar a Governança por módulos e tarefas

**Projeto:** MatrixIA
**Escopo:** Governança Municipal e Biblioteca Municipal
**Estado de partida:** Fases 0–6 implementadas no frontend, documentadas e publicadas no GitHub Pages. A autorização granular ainda não está ativa. As migrations de guards da Biblioteca foram aplicadas no projeto Supabase de testes e versionadas no repositório, sem nova publicação no Pages nesta etapa. O projeto Supabase **Inteligência Municipal** (`qgkjnzcqjhhqdgxmvtew`) é o backend de testes deste projeto.

**Inventário inicial confirmado em 12/12/2026:** o Supabase já possui tabelas de módulos, permissões, lotações, vínculos de usuários, histórico e Biblioteca. Também possui RPCs de Governança, circulação, reservas, inventário, documentos, configuração e acesso efetivo. O trabalho deve evoluir esses contratos existentes, e não criar um backend paralelo. A lacuna central é confirmar e implementar o vínculo persistido entre tarefas e as operações protegidas, além de revisar caminhos diretos, grants e funções legadas.

**Atualização concluída em 12/12/2026:** o catálogo real da Biblioteca é carregado no frontend, as atribuições persistem `task_ids` e `municipal_governance_list_effective_access()` retorna as tarefas ativas e vigentes de cada acesso de módulo. A tela de Acessos efetivos agora exibe essas tarefas. Isso melhora a observabilidade e ainda não ativa o enforcement granular das operações.

## Objetivo

Completar a implementação com contratos reais de backend, catálogo persistido de tarefas, gravações protegidas, testes contra o Supabase, validação operacional no ambiente de testes e ativação controlada do enforcement granular.

A ordem é obrigatória. Primeiro será confirmada a fonte de verdade do backend. Depois serão implementados dados e RPCs. A ativação da negação por tarefa ocorrerá somente após os testes de cobertura e um plano de reversão validado.

## Resultado final esperado

Ao concluir o plano:

- cada usuário terá uma lotação primária válida e auditável;
- módulos e tarefas serão persistidos em entidades normalizadas;
- uma tarefa não poderá ser concedida sem o módulo correspondente;
- o catálogo terá códigos estáveis, risco, estado e histórico;
- as mutações da Biblioteca passarão por RPCs transacionais ou contratos equivalentes protegidos;
- DML direto do cliente, atalhos e jornadas usarão a mesma autorização server-side;
- uploads, links assinados, relatórios, jobs e triggers terão regras próprias;
- usuários anônimos continuarão bloqueados;
- o enforcement granular poderá ser ativado e revertido por configuração controlada;
- auditoria, idempotência, vigência e concorrência serão verificadas no banco;
- Pages e Supabase terão versões identificadas e evidências do ambiente de testes.

## Regras de execução

1. Não criar uma segunda fonte de verdade para usuários, unidades, módulos, grants ou tarefas.
2. Não editar migrations já aplicadas. Alterações de schema devem usar migrations novas e, quando possível, reversíveis.
3. O projeto Supabase Inteligência Municipal e o repositório MatrixIA são ambientes de testes independentes da produção. Alterações de schema, dados, funções, policies e grants podem ser executadas neles dentro deste plano.
4. Registrar migrations destrutivas, exclusões e alterações de dados antes da execução. Criar rollback ou snapshot quando a operação permitir.
5. Manter o modo amplo para usuários autenticados durante construção e testes. A ausência de uma tarefa não deve bloquear a operação antes do gate final.
5. O cliente não poderá declarar seu próprio `user_id`, tarefa ou autorização como prova de acesso.
6. Não remover componentes antigos antes de mapear dependências em código, views, triggers, policies, jobs e Storage.
7. Cada fase termina com evidências versionadas, testes executados e um checkpoint de decisão.

## Fases de execução

### Fase A — Descobrir e congelar a fonte de verdade

**Objetivo:** obter o contrato real do backend antes de criar ou alterar schema.

**Atividades:**

- identificar o projeto Supabase correto e o ambiente de testes;
- localizar migrations, funções, views, policies, grants, triggers, jobs e buckets que sustentam a Governança e a Biblioteca;
- confirmar schemas, tipos, chaves, constraints e nomes efetivos das RPCs;
- mapear o contexto de identidade, roles, `auth.uid()`, usuários ativos e escopo municipal;
- levantar todos os caminhos de leitura e gravação da Biblioteca, incluindo DML direto, atalhos, Storage, jobs e triggers;
- comparar o contrato real com o frontend já publicado;
- registrar incompatibilidades, decisões pendentes e dependências de limpeza.

**Entregáveis:**

- inventário do backend;
- mapa de dependências por operação;
- matriz `tarefa → jornada → componente → RPC/query → tabela/Storage/job`;
- lista de contratos confirmados, propostos e ausentes;
- estratégia de migração sem backfill, conforme o plano original.

**Gate de saída:** a fonte de usuários, unidades, módulos, atribuições, identidade autenticada e auditoria já está localizada no projeto Inteligência Municipal. A etapa continua para confirmar colunas, assinaturas, relações, grants e dependências das RPCs existentes antes de criar novas tabelas ou funções.

### Fase B — Fechar o catálogo e a matriz de autorização

**Objetivo:** transformar o catálogo conceitual em contrato funcional aprovado.

**Atividades:**

- revisar códigos, rótulos, operação, risco, escopo de dados e estado de cada tarefa;
- confirmar as tarefas marcadas como propostas;
- separar `pessoas.*` de `biblioteca.leitores.*`;
- decidir quais consultas sensíveis, exportações e impressões exigem tarefas próprias;
- mapear cada entrada alternativa para a mesma tarefa da operação principal;
- definir tarefas de jobs e triggers sem simular operador humano;
- definir quem pode administrar o catálogo;
- congelar seed, versão do catálogo e regra para inativação.

**Critérios de aceite:**

- todos os códigos são únicos e estáveis;
- cada tarefa pertence a um único módulo;
- cadastrar, editar e alterar status podem ser concedidos separadamente;
- tarefas inativadas preservam histórico e não recebem novas concessões;
- não existe operação de gravação sem tarefa mapeada;
- o seed tem responsável de negócio e data de aprovação.

### Fase C — Implementar o modelo de Governança no backend

**Objetivo:** persistir catálogo, lotação, módulos, tarefas e auditoria sem depender de arrays do cliente.

**Atividades:**

- reutilizar as tabelas reais quando forem compatíveis;
- criar apenas as entidades que não existirem, com nomes e chaves alinhados ao backend encontrado;
- garantir a relação tarefa–módulo;
- preservar vigência, estado ativo, justificativa, autor e histórico;
- validar secretaria, departamento e secretaria-pai no servidor;
- impedir tarefa sem módulo concedido;
- implementar leitura de catálogo e perfil efetivo;
- implementar validação sem gravação;
- implementar salvamento transacional de lotação, módulos e tarefas;
- calcular diff de concessões e revogações para auditoria;
- adicionar idempotência por `request_id` ou mecanismo equivalente;
- proteger administração do catálogo por autorização administrativa própria.

**Contratos mínimos:**

- listar catálogo de tarefas;
- obter perfil de acesso do usuário;
- validar perfil antes de salvar;
- salvar lotação;
- salvar módulos e tarefas em uma transação;
- listar acesso efetivo;
- administrar tarefa ativa/inativa;
- consultar auditoria.

**Critérios de aceite:**

- referências inválidas são rejeitadas no banco;
- departamento sem secretaria válida é rejeitado;
- módulo inexistente ou inativo é rejeitado;
- tarefa de outro módulo é rejeitada;
- retry com a mesma chave não duplica concessões nem auditoria;
- revogação preserva histórico;
- chamada anônima não executa funções protegidas.

### Fase D — Cobrir o backend da Biblioteca

**Objetivo:** retirar os caminhos que permitem mutações fora dos contratos autorizáveis.

**Prioridade 1 — operações sensíveis:**

- empréstimo;
- devolução parcial e total;
- renovação;
- reserva, liberação, retirada, cancelamento e expiração;
- bloqueio e resolução;
- inventário;
- alteração de configuração.

**Prioridade 2 — catálogo e auxiliares:**

- livros e vínculos de autores/categorias;
- autores, editoras e categorias;
- exemplares e localização;
- alterações de situação e conservação.

**Prioridade 3 — leitura e saída de dados:**

- relatórios e exportações;
- auditoria;
- notificações;
- documentos e links assinados;
- consultas de inventário.

**Atividades para cada domínio:**

- confirmar ou criar uma RPC transacional;
- validar identidade pelo contexto Supabase;
- validar estado, referências, concorrência e escopo;
- associar a operação a um código estável de tarefa;
- exigir idempotência para operações repetíveis;
- registrar auditoria com ator, tarefa, origem, resultado e identificadores mínimos;
- atualizar o frontend para usar o contrato;
- remover DML direto somente depois de validar o novo caminho;
- revisar grants, RLS, `SECURITY DEFINER`, `search_path` e execução anônima.

**Storage:** o upload, o registro de metadados, a abertura de link assinado e qualquer remoção devem compartilhar a validação de entidade, vínculo, MIME, tamanho, caminho e tarefa.

**Jobs e triggers:** operações automáticas devem usar identidade técnica limitada, registrar origem técnica e não consumir uma concessão de operador humano.

### Fase E — Aplicar migrations no ambiente de testes

**Objetivo:** validar o backend real no projeto de testes Inteligência Municipal, sem alterar o servidor de produção.

**Pré-condições:**

- fonte de verdade confirmada;
- migrations revisadas;
- backup ou ponto de restauração disponível;
- plano de rollback escrito;
- projeto Inteligência Municipal identificado;
- autorização para aplicar as migrations no ambiente de testes;
- plano de restauração ou correção para alterações destrutivas.

**Execução:**

1. aplicar migrations no projeto Inteligência Municipal;
2. executar seed do catálogo aprovado;
3. criar dados sintéticos mínimos;
4. validar funções, grants, RLS, policies, Storage, triggers e jobs;
5. registrar versão da migration e resultado de cada verificação;
6. corrigir falhas por novas migrations, sem editar histórico aplicado.

A migration local da Fase 3 da Biblioteca só deve ser aplicada depois de comparar suas tabelas, RPCs e policies com o schema real. Se houver divergência, ela deve ser adaptada ou substituída por uma migration compatível.

**Critérios de aceite:**

- aplicação repetida é segura ou falha de forma explícita e controlada;
- rollback ou procedimento de restauração foi testado;
- as RPCs retornam contratos compatíveis com o frontend;
- dados inválidos não atravessam as constraints;
- leitura e escrita anônimas estão bloqueadas;
- auditoria é gerada para concessão, revogação e operações sensíveis.

#### Evidência executada — aplicação e validação no ambiente de testes

Em 13/12/2026, a ferramenta oficial de migration retornou sucesso para as migrations de guards de reservas e catálogo da Biblioteca, incluindo `20261214090000_biblioteca_prioridade2_catalogo_task_guards` e a correção `20261214091000_biblioteca_prioridade2_storage_prefix_context`. A verificação observável posterior confirmou as assinaturas e os contratos das RPCs, `SECURITY DEFINER`, execução permitida para `authenticated` e execução negada para `anon`.

As migrations estão presentes e versionadas em `supabase/migrations/`, com o commit `7260209` sincronizado em `origin/main`. A seed do catálogo de tarefas já havia sido confirmada no projeto de testes; as fixtures sintéticas da Prioridade 2 foram criadas, exercitadas e removidas integralmente. O gate `municipal_governance_task_enforcement_active()` continua retornando `false`.

Não foi executado rollback destrutivo nem alteração do servidor de produção. O procedimento de reversão permanece não destrutivo: manter as migrations aplicadas, corrigir contratos por nova migration e desligar o gate server-side em caso de bloqueio indevido; nenhuma reversão deve apagar histórico, grants ou auditoria. A validação operacional ampliada, incluindo uma persona não administrativa real, continua pertencendo à Fase F/G.

### Fase F — Testar contratos e segurança

**Objetivo:** provar o comportamento no projeto Supabase de testes, além dos testes unitários já existentes.

**Suítes obrigatórias:**

- contrato das RPCs e formatos de retorno;
- autenticação anônima, usuário autenticado e usuário inativo;
- lotação válida, inexistente, inativa e hierarquia inválida;
- módulo concedido, revogado, expirado e inativo;
- tarefa concedida, revogada, expirada, inativa e incompatível com o módulo;
- duplicidade, retry e concorrência;
- acesso entre secretarias e departamentos;
- DML direto em tabelas protegidas;
- Storage, links assinados e documentos;
- atalhos e jornadas equivalentes;
- jobs e triggers;
- auditoria antes/depois e justificativa;
- paginação, filtros e limites de exportação.

**Teste de cobertura de autorização:** para cada tarefa, executar pelo menos uma chamada permitida e uma chamada negada no endpoint real. Para cada mutação, testar também a entrada alternativa da interface.

**Gate de saída:** nenhuma operação coberta pelo catálogo pode depender apenas de botão oculto, estado React, claim editável ou parâmetro recebido do navegador.

#### Evidência executada — preflight server-side autenticado da circulação

Em 12/12/2026 foi reutilizada uma sessão autenticada do ambiente de testes no projeto Supabase **Inteligência Municipal** (`qgkjnzcqjhhqdgxmvtew`), sem registrar ou expor tokens. A sessão correspondeu à conta sintética `ti@pitangueiras.pr.gov.br`.

Resultados observados diretamente nos endpoints REST das RPCs:

- `municipal_governance_task_enforcement_active()` retornou `false`; o modo amplo continua deliberadamente ativo.
- `municipal_governance_list_effective_access()` retornou `200` e acessos efetivos para a sessão, incluindo o campo `task_ids`.
- `bib_registrar_emprestimo` aceitou a chamada autenticada até a validação operacional e rejeitou a entrada vazia com código `22023` (`Selecione ao menos um exemplar disponível`), sem criar empréstimo.
- `bib_registrar_devolucao` alcançou a função autenticada e rejeitou o identificador inexistente com código `P0002` (`Empréstimo não encontrado neste município`), sem alterar circulação.
- `bib_renovar_emprestimo` alcançou a função autenticada e rejeitou o identificador inexistente com código `P0002` (`Empréstimo não encontrado`), sem alterar circulação.
- A mesma chamada anônima de renovação foi bloqueada antes da execução com HTTP `401` e código PostgreSQL `42501` (`permission denied for function bib_renovar_emprestimo`).

Essa execução comprova autenticação, grants dos wrappers e bloqueio anônimo, além de confirmar que as validações operacionais são alcançadas. Ela não substitui os testes mutantes com empréstimo descartável nem os testes de tarefa concedida/ausente, grant expirado, usuário inativo e módulo incompatível. Esses cenários permanecem pendentes até existir uma fixture operacional dedicada e uma conta sintética com a matriz de tarefas correspondente. O enforcement granular não foi ativado durante esta execução.

#### Evidência executada — ciclo mutante com fixture descartável

Em 12/12/2026 foi criada uma fixture sintética marcada `H13-MUT-20261212`, com pessoa/leitor descartável no município compartilhado de Pessoas e no município da Biblioteca. Foi utilizado o exemplar já existente `TESTE-QA-EXEMPLAR-001` (`id=1`), sem criar ou alterar o acervo.

O ciclo autenticado apresentou os seguintes resultados:

- `bib_registrar_emprestimo(p_leitor_id=8, p_exemplares={1}, p_dias=2)` retornou `200`, empréstimo `id=6`, status `ABERTO` e um item.
- `bib_renovar_emprestimo(p_emprestimo_id=6, p_dias=2)` retornou `200`, incrementou `renovacoes` para `1` e prorrogou o prazo para `2026-12-17`.
- `bib_registrar_devolucao(p_emprestimo_id=6, p_itens=null)` retornou `200`, com `itens_devolvidos=1`; o empréstimo ficou `DEVOLVIDO` e o exemplar voltou a `DISPONIVEL`.
- A tentativa anônima de novo empréstimo com os mesmos argumentos foi bloqueada com HTTP `401` / código `42501` (`permission denied for function bib_registrar_emprestimo`).

Após a execução, foram removidos o empréstimo, o item, a pessoa, o leitor e os três eventos de auditoria produzidos exclusivamente pela fixture. A verificação final retornou zero registros remanescentes para a fixture, zero auditoria associada e o exemplar `id=1` em `DISPONIVEL`. O gate de enforcement permaneceu `false`; portanto, este ciclo valida os wrappers, o domínio transacional e o anonimato, mas ainda não valida negação por tarefa.

#### Evidência executada — negação por tarefa com gate temporário

Como a senha da persona sintética sem vínculo não estava disponível, foi usado um procedimento controlado no próprio ambiente de testes: a única atribuição administrativa da sessão autenticada foi temporariamente marcada como inativa, sem exclusão ou alteração permanente. O helper de gestor da Biblioteca continuou permitindo alcançar os wrappers, enquanto `municipal_user_has_task()` passou a resolver `false` para as três tarefas de circulação.

Com `municipal_governance_task_enforcement_active()` retornando `true`, foram executadas chamadas diretas autenticadas com argumentos inválidos, escolhidos para não criar mutações caso a guarda falhasse. Todas foram recusadas antes da validação operacional:

- empréstimo: HTTP `403`, código `42501`, `Tarefa de registrar empréstimo não concedida`;
- devolução: HTTP `403`, código `42501`, `Tarefa de devolução não concedida`;
- renovação: HTTP `403`, código `42501`, `Tarefa de renovar empréstimo não concedida`.

Ao final, a atribuição foi restaurada exatamente para `active=true`, `valid_until=null`, e o gate voltou a retornar `false`. A verificação pós-rollback confirmou a tarefa novamente resolvida para a sessão administrativa e não houve fixture operacional nem mutação de circulação. Este resultado comprova o caminho server-side de negação por tarefa, mas não substitui uma execução com uma conta não administrativa real; essa cobertura permanece recomendada quando a senha da persona sem vínculo estiver disponível.

#### Evidência executada — guards e ciclo de reservas

Em 13/12/2026 foram aplicadas no projeto Supabase de testes as migrations `20261213093000_biblioteca_reservas_task_guards`, `20261213093500_biblioteca_reserva_retirada_composite_guard` e `20261213094000_biblioteca_reservas_status_ciclo`. As duas primeiras renomearam as implementações para funções legadas sem execução direta pelo cliente, criaram wrappers `SECURITY DEFINER` com tarefas do catálogo persistido e permitiram as chamadas compostas `processar_fila → liberar` e `registrar_retirada → registrar_emprestimo`. A terceira corrigiu a constraint `bib_reservas_status_check`, que não contemplava os estados usados pela implementação real: `AGUARDANDO_RETIRADA` e `RETIRADA`.

O inventário final de grants confirmou, para as seis RPCs públicas (`registrar`, `cancelar`, `liberar`, `processar_reservas`, `expirar` e `retirar`), `authenticated_execute=true` e `anon_execute=false`. As seis funções `_legacy` ficaram sem execução direta para `anon` e `authenticated`. As assinaturas e defaults permaneceram compatíveis com o frontend.

Preflights autenticados alcançaram as validações de domínio sem criar registros: registro, cancelamento, liberação e retirada retornaram `P0002` para identificadores inexistentes; processamento retornou `200` sem liberações quando não havia reserva elegível. As mesmas seis chamadas anônimas foram bloqueadas com HTTP `401` e código `42501` (`permission denied for function ...`).

Foi criada uma fixture descartável `H13-RES-20261213`, usando o livro `id=1` e o exemplar `id=1`, e removida integralmente ao final. O ciclo autenticado comprovou: registro e cancelamento (`reserva id=1`); registro, liberação para `AGUARDANDO_RETIRADA` e retirada composta com criação de empréstimo (`reserva id=2`, `empréstimo id=7`); processamento da fila (`reserva id=3`); e expiração de reserva vencida. A devolução do empréstimo restaurou o exemplar para `DISPONIVEL`. A limpeza final retornou zero pessoa, leitor, reservas, empréstimo e auditoria da fixture.

Para a negação por tarefa, o gate foi ativado apenas durante um bloco controlado e a atribuição administrativa sintética foi temporariamente inativada. As seis RPCs foram chamadas diretamente com argumentos inofensivos e todas retornaram HTTP `403`/`42501`, com mensagens específicas para `registrar`, `cancelar`, `liberar`, `processar fila`, `expirar` e `registrar retirada`. O gate foi restaurado para `false`, a atribuição para `active=true` e `valid_until=null`, e nenhuma fixture permaneceu no banco.

Esta evidência cobre wrappers, grants, anonimato, domínio, composição e negação server-side do ciclo de reservas. Ainda permanecem fora desta etapa as consultas sensíveis, relatórios, Storage, jobs, auditoria de leitura, idempotência/concorrência e uma execução com persona não administrativa real. O enforcement granular continua deliberadamente desligado.

#### Prioridade 2 — implementação local de catalogação

Foi aplicada no Supabase de testes a migration `20261214090000_biblioteca_prioridade2_catalogo_task_guards.sql`, acompanhada da correção `20261214091000_biblioteca_prioridade2_storage_prefix_context.sql`. Ela consolida os contratos server-side de livros, autores, editoras, categorias e exemplares, associa as mutações aos códigos persistidos confirmados (`biblioteca.livros.*`, `biblioteca.autores.gerir`, `biblioteca.editoras.gerir`, `biblioteca.categorias.gerir`, `biblioteca.exemplares.*`) e cria `bib_listar_catalogo` para leituras paginadas de catálogo, estantes, prateleiras e vínculos bibliográficos. O frontend deixou de consultar diretamente essas entidades e passou a usar a RPC protegida.

Os grants foram confirmados para as oito RPCs públicas de catalogação: `security_definer=true`, `authenticated_execute=true` e `anon_execute=false`; o DML direto das tabelas de livros, autores, editoras, categorias, exemplares e vínculos foi revogado para `anon` e `authenticated`. Preflights autenticados alcançaram as validações de domínio (`22023`) e a leitura autenticada funcionou; os mesmos caminhos anônimos foram bloqueados com HTTP `401`/`42501`.

Foi executada e removida uma fixture descartável completa (autor, editora, categoria, livro, vínculos autor/categoria e exemplar). As leituras confirmaram livros, autores, editoras, categorias, exemplares, estantes, prateleiras e vínculos; a alteração de status de livro e exemplar também funcionou. As RPCs registraram auditoria em `bib_auditoria`, e a limpeza final deixou zero fixture, vínculo ou auditoria correspondente.

O contrato de Storage foi validado após corrigir o helper de contexto para `app_private.current_municipio_id()`: `bib_obter_prefixo_storage_biblioteca` retornou o prefixo municipal autenticado. O job existente `biblioteca-reservas-diaria` permaneceu ativo e não foi alterado; os atalhos operacionais do módulo continuam sendo de navegação/indicadores e não criam um caminho de escrita fora das RPCs. O gate `municipal_governance_task_enforcement_active()` permaneceu `false`; portanto, esta etapa não declara enforcement granular ativo e ainda não autoriza ativação permanente.

### Fase G — Validar a operação e publicar a integração

**Objetivo:** confirmar no ambiente de testes que administradores e operadores conseguem executar as jornadas sem perda de dados.

**Roteiro de validação no ambiente de testes:**

- criar secretaria e departamento inline;
- atribuir lotação sem filtrar indevidamente módulos;
- conceder módulo com seleção independente de tarefas;
- revisar, justificar e salvar alterações;
- revogar uma tarefa sem revogar as demais;
- verificar o acesso efetivo atualizado;
- executar empréstimo, devolução, renovação e reserva;
- usar atalhos equivalentes;
- cadastrar e editar livro, autor, editora, categoria e exemplar;
- executar inventário;
- consultar relatório, auditoria e notificações;
- anexar e abrir documento;
- confirmar mensagens de erro, estados vazios, paginação e responsividade.

**Evidências:** capturas ou registros de execução, IDs de usuário de teste, timestamps, versão do frontend, versão das migrations e resultado esperado/obtido. Não incluir dados pessoais reais desnecessários.

**Publicação:** publicar o frontend somente após o backend compatível estar disponível. Registrar commit, workflow do Pages, URL, versão do catálogo e versão do schema.

### Fase H — Ativar e monitorar o enforcement granular

**Objetivo:** trocar o modo amplo pelo cálculo efetivo de autorização em uma janela controlada.

**Pré-condições obrigatórias:**

- todas as tarefas têm cobertura backend ou estão explicitamente fora do escopo;
- testes de permissão permitida e negada passaram;
- auditoria foi validada;
- contas administrativas de recuperação foram testadas;
- suporte e responsáveis de negócio conhecem o procedimento;
- configuração de ativação e rollback foi testada;
- não existem mutações críticas fora dos contratos protegidos.

**Ativação:**

1. habilitar no ambiente de testes;
2. repetir o roteiro completo;
3. ativar em produção em janela aprovada;
4. acompanhar erros de autorização, latência, auditoria e chamados;
5. comparar operações negadas com o catálogo aprovado;
6. manter o modo de retorno disponível durante a observação inicial.

**Rollback:** desativar o enforcement por configuração server-side ou aplicar a migration de reversão prevista. O rollback não deve apagar grants, histórico ou auditoria. Corrigir a causa antes de tentar nova ativação.

## Critérios de conclusão do plano

O trabalho poderá ser declarado completo quando todos os itens abaixo tiverem evidência:

- contrato real do backend documentado;
- catálogo aprovado e versionado;
- modelo de grants e lotação persistido;
- RPCs de Governança implementadas e testadas;
- Biblioteca sem DML direto em mutações cobertas;
- Storage, jobs, triggers e atalhos incluídos no mapa de autorização;
- migrations aplicadas no projeto Inteligência Municipal;
- testes de permissão, integridade, idempotência, concorrência e anonimato aprovados;
- validação funcional aprovada pelo responsável do domínio;
- frontend e backend publicados com versões compatíveis;
- enforcement ativado somente após o gate final;
- rollback testado e documentado;
- documentação das fases atualizada com o estado real, sem chamar prontidão de enforcement de enforcement ativo.

## Ordem recomendada de execução

| Ordem | Entrega | Dependência | Risco principal |
|---|---|---|---|
| 1 | Fonte de verdade e inventário | Acesso de leitura ao backend | Criar schema duplicado |
| 2 | Catálogo e matriz | Inventário | Autorizar capacidade errada |
| 3 | Modelo e RPCs de Governança | Catálogo aprovado | Grants inconsistentes |
| 4 | Contratos da Biblioteca | RPCs e tarefas | Manter DML não protegido |
| 5 | Migrations do ambiente de testes | Revisão e rollback | Divergência de schema |
| 6 | Testes server-side | Backend aplicado | Falsa sensação de segurança |
| 7 | Validação operacional | Testes aprovados | Quebra de jornada ou dados |
| 8 | Publicação integrada | Validação aprovada | Frontend incompatível |
| 9 | Enforcement | Cobertura completa e rollback | Bloqueio indevido |

## Decisões que precisam ser confirmadas antes da Fase E

- quais limites de alteração destrutiva serão adotados no projeto Inteligência Municipal;
- onde está a fonte oficial das migrations e funções de Governança;
- qual é a regra para usuários sem lotação durante o modo granular;
- quais tarefas de leitura e exportação são obrigatórias;
- quais operações automáticas terão identidade técnica;
- quem aprova o catálogo da Biblioteca;
- quem aprova a ativação e o rollback do enforcement;
- se a migration local da Fase 3 será adaptada ou substituída após a comparação com o schema real.
