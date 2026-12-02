# Governança MatrixIA — Fase 3

## Objetivo

Melhorar a concessão, a revisão e a compreensão dos acessos sem criar uma autorização paralela no front-end. A implementação utiliza os mesmos dados derivados e as RPCs protegidas já existentes para validar, salvar e encerrar permissões de trabalho.

## Entregas

O formulário de permissões de trabalho deixou de depender exclusivamente de `select multiple`. Agora os módulos disponíveis são apresentados em uma lista de caixas de seleção, com busca por nome, descrição curta, indicação de disponibilidade e contador de itens selecionados. Módulos indisponíveis não são oferecidos para novas permissões.

Foi adicionado um preview local da alteração. Enquanto a pessoa preenche o formulário, a tela mostra a pessoa, o papel, a unidade, os módulos e a validade que serão enviados. Na edição de uma permissão existente, o painel também lista as diferenças detectadas entre o estado anterior e o novo estado usando a função pura de comparação criada na fundação.

A ausência de escopo restrito passou a ser explicitada no formulário: a permissão poderá alcançar todas as áreas permitidas pela unidade. Essa mensagem é informativa e não transforma a ausência de escopo em erro automático.

A área de acessos efetivos agora explica a origem de cada acesso em linguagem operacional, incluindo pessoa, módulo, papel, unidade, validade e escopo. Cada cartão possui uma ação para abrir a permissão de trabalho de origem.

Foi criada uma seção de revisões de validade dentro de Atribuições. Ela lista permissões programadas, expiradas e próximas do vencimento, informa a situação ou os dias restantes e oferece ações de renovar e editar. Renovar preserva os dados da pessoa, papel, unidade e módulos, abre o formulário com uma nova data final pré-preenchida e mantém a exigência de justificativa e confirmação definida pela operação de salvamento.

## Preservação de segurança

Nenhuma RPC foi substituída. O salvamento continua usando `municipal_governance_validate_assignment` e `municipal_governance_save_assignment`; o encerramento continua usando `municipal_governance_delete_assignment`; os acessos continuam vindo de `municipal_governance_list_effective_access`. O front-end somente apresenta impacto, coleta os dados e encaminha a operação protegida.

A regra de autorização continua baseada em usuário ativo, atribuição vigente, papel, unidade, módulo e escopo. O perfil legado não foi promovido a fonte de autorização, e o histórico não é apagado pela interface.

## Validações

Foram executados com sucesso:

- `pnpm test`: 15 arquivos e 90 testes aprovados.
- `pnpm check`: TypeScript aprovado.
- `pnpm build:static`: build estático aprovado.
- `git diff --check`: aprovado, sem erros de whitespace.

## Limites e próxima fase

A Fase 3 não substitui as confirmações nativas por um diálogo visual completo. Também não implementa os filtros avançados ou o comparativo estruturado da Auditoria. Essas entregas pertencem à Fase 4, que deve tratar confirmações de alto impacto, filtros e comparação antes/depois sem inventar dados ausentes no backend.
