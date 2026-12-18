# Plano de implementação — jornada de usuários e acessos

## Objetivo

Reorganizar a jornada de entrada de pessoas na Governança Municipal do MatrixIA. O administrador deve conseguir entender, em sequência, como convidar uma pessoa, acompanhar o aceite, revisar o vínculo organizacional, definir as tarefas autorizadas e confirmar o acesso efetivo.

A implementação deve preservar a fonte de verdade do servidor. O frontend apresenta e conduz a jornada, mas não decide sozinho se um acesso é válido.

## Resultado esperado

Ao final da implementação, o administrador deverá reconhecer claramente estes estados:

1. A pessoa ainda não foi convidada.

1. O convite foi enviado e aguarda aceite.

1. O convite foi aceito e a pessoa está disponível no diretório.

1. A pessoa está sem atribuição de acesso.

1. A pessoa possui uma atribuição em revisão ou com inconsistência.

1. A pessoa possui acesso efetivo vigente.

1. A pessoa está inativa ou com a atribuição expirada.

A jornada deve separar quatro conceitos:

- **Identidade:** nome, e-mail e estado da pessoa.

- **Convite:** entrada da pessoa na plataforma.

- **Atribuição:** vínculo organizacional, papel, módulos, tarefas, vigência e escopo.

- **Acesso efetivo:** resultado calculado pelo servidor a partir das condições válidas.

## Situação atual conhecida

O código atual já possui telas e operações para:

- listar usuários por `municipal_governance_list_users_v2`;

- ativar ou desativar usuários por `municipal_governance_set_user_active`;

- enviar convites pela Edge Function `invite-municipal-user`;

- listar solicitações por `municipal_governance_list_pending_invite_requests`;

- revisar solicitações por `municipal_governance_review_invite_request`;

- criar e alterar atribuições por `municipal_governance_save_assignment`;

- listar acessos efetivos por `municipal_governance_list_effective_access`;

- listar auditoria por `municipal_governance_list_audit`.

A tela de atribuições já possui seleção de módulos e tarefas para o catálogo da Biblioteca. Essa composição deve ser reutilizada na jornada de convite, sem criar um segundo componente com regras diferentes.

O formulário de convite deve usar a mesma composição visual e as mesmas regras de seleção individual de tarefas da jornada de atribuições. A persistência das tarefas no convite continua dependente da confirmação do contrato da Edge Function.

As definições completas das RPCs centrais de usuários, convites e atribuições não estão versionadas neste clone. Antes de alterar contratos, localizar a fonte SQL efetiva no projeto Supabase usado pelo ambiente publicado.

## Princípios de implementação

- O convite não deve ser apresentado como sinônimo de acesso concedido.

- O perfil legado deve aparecer como referência histórica e não como origem de novas permissões.

- O módulo não deve conceder tarefas automaticamente.

- Toda tarefa deve pertencer a um módulo válido.

- A unidade organizacional deve ser validada no servidor.

- A criação ou alteração de acesso deve passar pelas RPCs protegidas existentes.

- O aceite do convite e a efetividade da atribuição devem aparecer como estados distintos. No convite global do Admin, usuário e atribuição ficam ativos desde o envio; o aceite registra o primeiro acesso. Solicitações delegadas efetivam o acesso após aprovação administrativa.

- A auditoria e a interface devem distinguir o envio, a atribuição ativa do convite global e o aceite como conclusão do primeiro acesso.

- O formulário deve preservar os dados preenchidos quando uma validação falhar.

- Nenhuma escrita remota, migration, commit ou publicação faz parte deste documento. Essas ações dependem de autorização específica.

# Pacotes de trabalho

## 1. Reformular a tela de Usuários

### Objetivo

Transformar o diretório em um ponto de entrada compreensível para a gestão de pessoas e de acessos.

### Alterações esperadas

- Renomear ou reforçar o título como **Pessoas e acessos** ou **Diretório de usuários**.

- Adicionar um botão principal **Adicionar pessoa** ou **Convidar nova pessoa**.

- Explicar no cabeçalho que pessoas novas entram pelo convite.

- Manter a busca por nome, e-mail e perfil histórico.

- Exibir o estado da pessoa com rótulos claros:
  - Convite pendente;
  - Ativo sem atribuição;
  - Acesso efetivo;
  - Inconsistente;
  - Inativo.

- Transformar a ação principal de cada linha conforme o estado:
  - **Configurar acesso**;
  - **Revisar acesso**;
  - **Gerenciar acesso**;
  - **Corrigir inconsistência**.

- Manter ações secundárias para ativar ou desativar a pessoa.

- Mostrar atribuições resumidas sem esconder papel, unidade, módulo e estado.

- Diferenciar visualmente o perfil legado da atribuição organizacional atual.

### Critérios de aceite

- Um administrador identifica em poucos segundos onde deve iniciar o cadastro de uma nova pessoa.

- Uma pessoa sem atribuição apresenta uma ação direta para configurar o acesso.

- Uma pessoa com convite pendente não aparece como se já tivesse acesso efetivo.

- O perfil legado aparece com o texto **somente referência**.

- A tabela não precisa ser interpretada por conhecimento técnico da arquitetura.

## 2. Separar criação da pessoa e configuração do acesso

### Objetivo

Deixar claro que a identidade da pessoa e as permissões são partes relacionadas, mas distintas.

### Jornada proposta

O botão **Adicionar pessoa** deve abrir uma jornada com estas etapas:

1. **Identidade:** nome completo e e-mail institucional.

1. **Vínculo organizacional:** papel e lotação.

1. **Acesso inicial:** módulos e tarefas.

1. **Revisão:** resumo do convite e da atribuição planejada.

1. **Envio:** convite enviado; conta e atribuição iniciais ativas, com aceite pendente.

### Critérios de aceite

- O usuário entende se está criando um convite ou concedendo acesso.

- A interface informa que o convite global registra usuário e atribuição ativos antes do aceite; a efetividade é confirmada pela consulta do servidor. No fluxo delegado, a aprovação administrativa é o marco de efetivação.

- O formulário não apresenta o perfil legado com o mesmo peso visual das permissões atuais.

- O retorno da operação informa o próximo estado da pessoa.

## 3. Reformular Convites e solicitações

### Objetivo

Transformar a tela em um painel de acompanhamento do ciclo de vida dos convites.

### Estados que devem ser suportados

- Rascunho local, quando aplicável.

- Convite enviado.

- Aguardando aceite.

- Aceito.

- Solicitação aguardando revisão.

- Aprovado.

- Rejeitado.

- Cancelado.

- Expirado.

- Erro no envio.

Os nomes finais devem seguir os valores retornados pelo backend. O frontend não deve inventar uma tradução que altere o significado do estado.

### Dados a exibir

- Nome e e-mail da pessoa.

- Data e responsável pelo envio.

- Estado atual.

- Data do último envio.

- Papel e unidade planejados.

- Módulos e tarefas planejados.

- Próxima ação disponível.

### Ações possíveis

- Ver detalhes.

- Reenviar convite, se o contrato atual permitir.

- Cancelar convite, se houver operação server-side disponível.

- Revisar solicitação.

- Aprovar.

- Rejeitar.

Não criar botões para operações que não tenham RPC ou Edge Function correspondente.

### Critérios de aceite

- Convites pendentes ficam separados de solicitações que exigem decisão administrativa.

- O administrador sabe se está aguardando a pessoa aceitar ou se está aguardando sua própria aprovação.

- A tela informa o que acontece depois de cada ação.

- Um convite enviado não é apresentado como acesso efetivo.

## 4. Acompanhar o aceite do convite

### Objetivo

Representar claramente a passagem de convite enviado para pessoa disponível no diretório.

### Jornada esperada

```
Convite enviado
    ↓
Aguardando aceite
    ↓
Pessoa aceita
    ↓
Identidade disponível no diretório
    ↓
Atribuição validada
    ↓
Acesso efetivo, quando todas as condições forem atendidas
```

### Regras de apresentação

- O aceite deve ser exibido como evento próprio.

- O diretório deve informar a data do aceite quando disponível.

- O status da pessoa deve ser diferente do status da atribuição.

- Uma pessoa aceita sem atribuição deve aparecer como **Ativa sem atribuição**.

- Uma pessoa aceita com dados inválidos deve aparecer como **Inconsistente**, com orientação de correção.

### Critérios de aceite

- O administrador consegue saber se a pessoa já aceitou o convite.

- O aceite não é confundido com aprovação de acesso.

- A pessoa aceita pode ser localizada no diretório sem recarregar manualmente a aplicação, após a atualização dos dados.

- O estado retornado pelo servidor permanece a fonte de verdade.

## 5. Revisar o vínculo organizacional

### Objetivo

Permitir que o administrador confirme onde a pessoa trabalha e qual papel organizacional exerce antes de consolidar o acesso.

### Campos

- Papel organizacional.

- Secretaria, departamento ou unidade.

- Unidade superior, quando aplicável.

- Início da vigência.

- Fim da vigência, quando aplicável.

- Justificativa administrativa.

- Perfil legado, em seção separada e somente informativa.

### Regras

- Departamento deve respeitar a hierarquia organizacional definida no servidor.

- Unidade inativa não pode ser usada em nova atribuição.

- O vínculo organizacional não deve limitar automaticamente o catálogo de módulos.

- Alterações de alto impacto devem exigir justificativa e confirmação.

- A criação de uma unidade durante a jornada deve preservar os dados já preenchidos.

### Critérios de aceite

- A tela mostra claramente **onde a pessoa trabalha** e **qual papel exerce**.

- O perfil legado não parece conceder acesso.

- Uma secretaria e um departamento não são tratados como conceitos equivalentes na apresentação.

- Erros de hierarquia retornam mensagem compreensível sem perder o restante do formulário.

- A vigência é exibida no resumo antes do envio.

## 6. Definir módulos e tarefas

### Objetivo

Usar uma única lógica de catálogo para convite, atribuição e revisão de acesso.

### Composição

A etapa deve conter:

- cartão do módulo;

- descrição do módulo;

- estado de disponibilidade;

- quantidade de tarefas disponíveis;

- cartões individuais de tarefas;

- risco da tarefa;

- estado da tarefa;

- contador de tarefas selecionadas.

### Regras

- Mostrar somente módulos marcados como disponíveis para uso.

- No estado atual do catálogo visual, exibir **Gestão da Biblioteca Municipal** como módulo disponível.

- Não conceder tarefas automaticamente ao selecionar o módulo.

- Impedir tarefa sem módulo pai.

- Reutilizar `normalizeGovernanceTaskCatalog`, `reconcileTaskIds` e as regras já usadas em atribuições, quando forem compatíveis.

- Preservar módulos antigos em edições históricas, mas não oferecê-los em novas concessões quando estiverem fora do catálogo visual atual.

- Não enviar tarefas de outro módulo no payload da atribuição.

### Critérios de aceite

- O convite e a tela de atribuições apresentam o mesmo catálogo disponível.

- O administrador entende que selecionar o módulo não seleciona tarefas.

- A quantidade exibida no resumo corresponde ao payload enviado.

- Uma tarefa de alto risco mantém seu indicador até a revisão final.

- A ausência de tarefas é explícita e não parece erro de carregamento.

## 7. Revisar e confirmar o envio

### Objetivo

Adicionar uma etapa de confirmação antes de enviar o convite ou consolidar a atribuição planejada.

### Modal proposto

Título:

> Revisar convite e acesso inicial

Conteúdo:

- Pessoa e e-mail.

- Papel organizacional.

- Lotação.

- Perfil legado, identificado como referência.

- Vigência.

- Módulos selecionados.

- Tarefas selecionadas.

- Estado após o envio: **conta e atribuição ativas; aceite pendente**.

- Aviso de que o convite global deixa usuário e atribuição ativos antes do aceite; o acesso efetivo continua sendo calculado pelo servidor. No fluxo delegado, a aprovação administrativa ativa a atribuição e efetiva o acesso.

Botões:

- **Voltar e editar**.

- **Enviar convite**.

Para uma atribuição já aceita, a ação equivalente deve ser:

- **Revisar e conceder**.

- **Voltar e editar**.

- **Conceder permissões**.

### Critérios de aceite

- O modal não grava nada ao ser aberto.

- Voltar e editar preserva os dados preenchidos.

- O botão final tem texto diferente conforme a operação seja convite ou concessão.

- A confirmação explica o próximo estado da pessoa.

- Não existe operação duplicada ao clicar duas vezes no botão final.

## 8. Visualizar acesso efetivo e auditar a jornada

### Objetivo

Mostrar o resultado real da configuração e garantir rastreabilidade de cada mudança.

### Acesso efetivo

A tela de acesso efetivo deve apresentar:

- pessoa;

- papel;

- unidade;

- módulo;

- tarefas efetivas;

- vigência;

- escopo;

- motivos de invalidação, quando houver.

A tela deve separar:

- atribuição cadastrada;

- atribuição vigente;

- acesso efetivo;

- atribuição inconsistente;

- atribuição expirada;

- atribuição inativa.

### Auditoria mínima

Registrar ou confirmar eventos para:

- convite criado;

- convite enviado;

- convite reenviado;

- convite aceito;

- convite rejeitado;

- convite cancelado;

- solicitação aprovada;

- solicitação rejeitada;

- atribuição criada;

- atribuição alterada;

- módulo adicionado ou removido;

- tarefa adicionada ou removida;

- vigência alterada;

- unidade alterada;

- usuário ativado;

- usuário desativado;

- acesso efetivo recalculado, quando houver evento próprio no backend.

Cada evento deve identificar, quando o contrato permitir:

- ator;

- pessoa afetada;

- data e hora;

- ação;

- origem da operação;

- estado anterior;

- estado posterior;

- módulo, tarefa e unidade envolvidos;

- justificativa administrativa.

### Critérios de aceite

- O administrador consegue verificar por que uma pessoa possui ou não possui acesso.

- O envio de convite aparece separado da concessão de acesso.

- Alterações de módulo e tarefa podem ser localizadas na auditoria.

- O comparativo antes/depois não expõe dados desnecessários.

- A tela de acesso efetivo não depende de inferência feita apenas pelo frontend.

# Contratos e backend a confirmar antes da implementação

Antes de alterar o frontend, confirmar no projeto Supabase:

- definição de `municipal_governance_list_users_v2`;

- definição de `municipal_governance_list_pending_invite_requests`;

- definição de `municipal_governance_review_invite_request`;

- contrato da Edge Function `invite-municipal-user`;

- comportamento após o aceite do convite;

- existência de operação para reenviar convite;

- existência de operação para cancelar convite;

- forma como a atribuição inicial é persistida;

- forma como tarefas são persistidas no convite ou na atribuição;

- estados oficiais de convite e solicitação;

- grants, RLS e validações de domínio;

- eventos de auditoria emitidos por cada operação.

Se algum contrato não existir, registrar a lacuna como proposta separada. Não criar uma migração substituta apenas para completar a interface.

# Testes obrigatórios

## Testes de interface

- Abrir a área de Usuários autenticado.

- Identificar o botão de adicionar pessoa.

- Abrir a jornada de convite.

- Validar campos obrigatórios.

- Validar formato de e-mail institucional.

- Selecionar papel e unidade.

- Selecionar módulo Biblioteca.

- Selecionar e remover tarefas.

- Abrir o modal de revisão.

- Voltar para edição sem perder dados.

- Confirmar que o envio final não ocorre ao abrir o modal.

- Confirmar mensagens de sucesso e erro.

- Confirmar estados vazios e estados de carregamento.

- Verificar layout em desktop e em viewport estreito.

## Testes de integração

- Enviar convite válido.

- Rejeitar e-mail já cadastrado quando a regra existir.

- Rejeitar unidade inválida ou inativa.

- Rejeitar papel inexistente ou inativo.

- Rejeitar módulo indisponível.

- Rejeitar tarefa sem módulo pai.

- Confirmar persistência da atribuição inicial.

- Confirmar preservação do formulário após erro.

- Confirmar que o aceite altera o estado esperado.

- Confirmar que o acesso efetivo aparece somente quando as condições forem atendidas.

- Confirmar que o perfil legado não concede acesso sozinho.

- Confirmar que usuário inativo não possui acesso efetivo.

## Testes de segurança e servidor

- Chamar diretamente cada RPC de escrita com usuário não autorizado.

- Testar usuário anônimo.

- Testar usuário autenticado sem permissão de Governança.

- Testar acesso cruzado entre municípios, se o ambiente suportar esse cenário.

- Testar unidade de outra hierarquia.

- Testar módulo indisponível.

- Testar tarefa pertencente a outro módulo.

- Testar duplicidade e reenvio do mesmo convite.

- Testar concorrência em revisão de convite.

- Confirmar auditoria de sucesso e de falha relevante.

- Confirmar ausência de bypass por DML direto do cliente.

# Critérios de conclusão da implementação

A implementação poderá ser marcada como concluída somente quando todos os itens abaixo forem verdadeiros:

- [ ] A tela de Usuários apresenta claramente o diretório e o caminho para adicionar pessoa.

- [ ] Convites e solicitações têm estados distinguíveis e ações coerentes.

- [ ] O fluxo diferencia identidade, convite, atribuição e acesso efetivo.

- [ ] O aceite do convite aparece como estado próprio.

- [ ] A revisão do vínculo mostra papel, lotação e vigência.

- [ ] O perfil legado está identificado como referência histórica.

- [ ] O catálogo de módulos é igual ao usado na tela de atribuições.

- [ ] As tarefas são selecionadas individualmente.

- [ ] O módulo não concede tarefas automaticamente.

- [ ] O modal de revisão não grava ao ser aberto.

- [ ] Voltar e editar preserva os dados preenchidos.

- [ ] O acesso efetivo mostra o resultado calculado pelo servidor.

- [ ] Convite enviado e acesso concedido aparecem como eventos diferentes.

- [ ] A auditoria permite localizar as alterações da jornada.

- [ ] As RPCs e Edge Functions reais foram confirmadas antes de qualquer alteração de contrato.

- [ ] Os testes de frontend, integração e segurança foram executados.

- [ ] `pnpm check` passou.

- [ ] A suíte de testes passou.

- [ ] O build de produção passou.

- [ ] `git diff --check` passou.

- [ ] A validação visual foi feita no ambiente publicado.

- [ ] Nenhum convite real ou concessão real foi executado durante a validação visual.

# Registro de execução

Preencher durante a implementação.

| Item | Estado | Evidência | Observação |
| --- | --- | --- | --- |
| Tela de usuários | Implementado | Commit `3d30a0a` | Diretório reformulado como Pessoas e acessos, com estados e ações por jornada. |
| Convites e solicitações | Implementado | Pacotes 2 e 3 | Formulário separado por identidade, vínculo e acesso inicial; painel de ciclo de vida com estados retornados pelo servidor. |
| Acompanhamento do aceite | Implementado | Pacote 4 | Diretório exibe convite enviado, aceite registrado e estado da atribuição em colunas distintas. |
| Revisão do vínculo | Implementado | Pacote 5 | Atribuições exibem pessoa, papel, lotação, unidade superior, vigência, justificativa e perfil legado como referência. |
| Seleção de módulos e tarefas | Implementado | Pacote 6 | Convite e atribuição usam cartões de módulo/tarefa, contador, seleção individual e reconciliação de IDs; somente Biblioteca é oferecida no catálogo visual atual. |
| Modal de revisão | Implementado | Fase 7 | Convites exibem última conferência com pessoa, vínculo, perfil legado, módulos, tarefas e aceite pendente separado da efetividade; abertura não grava e voltar preserva o formulário. |
| Acesso efetivo | Implementado | Fase 8 | Tela consulta a RPC server-side, separa acessos efetivos de atribuições fora da efetividade e exibe pessoa, papel, unidade, módulo, tarefas, vigência, escopo e motivos. |
| Auditoria | Implementado | Fase 8 | Trilha classifica convite/aceite, atribuição, acesso efetivo e conta; filtros por fase e comparativo antes/depois permanecem condicionados aos detalhes retornados pelo servidor. |
| Contratos Supabase confirmados | Pendente | — | — |
| Testes automatizados | Implementado | Fase 8 | `pnpm check`, 38 arquivos/314 testes e `pnpm build` aprovados. |
| Validação visual publicada | Pendente | — | — |

## Decisões confirmadas e questões pendentes

- O convite já cria uma atribuição persistida ou apenas uma solicitação pré-configurada?

- **Decisão confirmada:** no convite global do Admin, usuário e atribuição ficam ativos antes do aceite; o aceite registra a conclusão do primeiro acesso. Em solicitações delegadas, a efetivação ocorre na aprovação administrativa.

- A atribuição inicial deve conter tarefas desde o convite ou deve ser configurada depois do aceite?

- O módulo Biblioteca será o único módulo disponível também no fluxo de convite?

- Haverá reenvio e cancelamento de convite na primeira versão?

- Qual é o prazo de validade de um convite?

- Quais estados oficiais devem ser exibidos ao administrador?

- A aprovação da solicitação é necessária em todos os casos ou depende do papel de quem enviou o convite?

Essas decisões devem ser registradas no histórico do projeto antes de marcar a implementação como concluída.
