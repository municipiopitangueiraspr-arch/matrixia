# Governança MatrixIA — Fase 4

## Objetivo

Tornar alterações sensíveis compreensíveis antes da confirmação e transformar a Auditoria em uma ferramenta de investigação, sem substituir a segurança aplicada pelas RPCs e pelo Supabase.

## Entregas

As operações críticas de atribuições, encerramento de permissões, ativação ou desativação de usuários, alterações de escopo, indisponibilização de módulos e inativação de unidades passaram a utilizar um diálogo visual da MatrixIA. O diálogo apresenta título específico, descrição, pessoa ou recurso afetado, estado novo, quantidade de acessos quando disponível, efeito esperado e justificativa quando ela já é exigida pelo formulário.

O diálogo funciona com teclado: possui semântica de `role=dialog`, fechamento por Escape, fechamento ao clicar fora, botão explícito de cancelar e foco navegável nos controles. Cancelar ou fechar não dispara RPC. Confirmar libera uma única continuação da operação existente; a validação de segurança continua no backend.

A Auditoria recebeu filtros aplicáveis sem recarregar a tela a cada tecla. É possível filtrar por texto livre, responsável, pessoa afetada, módulo, unidade, tipo de evento e intervalo de datas. Os filtros aplicados aparecem como chips removíveis, e eventos antigos continuam sendo renderizados com os campos disponíveis.

Cada evento possui uma ação para abrir detalhes e comparação. Quando `audit.details.before` e `audit.details.after` existem como objetos, a interface mostra os campos antes e depois. Quando o estado anterior não está disponível, exibe explicitamente “Estado anterior não registrado neste evento” e mantém os detalhes originais. Nenhuma informação é inferida ou fabricada.

## Preservação de segurança e compatibilidade

As operações continuam usando as RPCs existentes de Governança. O diálogo não é tratado como controle de segurança; ele apenas esclarece o impacto antes da chamada protegida. A Auditoria permanece somente leitura no front-end, e nenhuma migração ou alteração de formato de `audit.details` foi criada nesta fase.

## Validações

Foram executados com sucesso:

- `pnpm test`: 15 arquivos e 90 testes aprovados.
- `pnpm check`: TypeScript aprovado.
- `pnpm build:static`: build estático aprovado.
- `git diff --check`: aprovado, sem erros de whitespace.

## Limites e próxima fase

A fase não altera RPCs para criar dados históricos antes/depois em eventos antigos. Também não cria notificações externas, não muda RLS e não inclui uma nova política de revisão de vencimentos. O próximo trabalho previsto é a Fase 5, com separação visual definitiva dos Informativos, aviso explícito de escopo editorial e revisão final de acessibilidade, textos e responsividade.
