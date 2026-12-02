# Governança MatrixIA — Fase 5

## Objetivo

Concluir o acabamento dos Informativos e preparar a tela de Governança para homologação, sem misturar conteúdo editorial com autorização e sem alterar upload, preview, ordenação, vigência ou RPCs existentes.

## Entregas

A área passou a se chamar **Informativos da abertura** e foi identificada visualmente como parte de Comunicação institucional. Um aviso permanente informa que as alterações afetam somente a apresentação inicial da MatrixIA e não concedem nem removem permissões de acesso.

O editor recebeu descrição acessível por `aria-describedby`, foco inicial no título e fechamento por Escape, além do fechamento existente pelo botão e pelo clique fora do modal. O texto reforça que o conteúdo editorial não altera autorização.

Foram preservados os fluxos de criação, edição, upload, texto alternativo, preview, posições do carrossel, agendamento, ativação e inativação. A validação de arquivo continua restrita a PNG, JPG, JPEG e WEBP, com limite de 10 MB. Os estados de vigente, agendado, expirado e inativo continuam sendo derivados do estado retornado pelo backend; informativos expirados não são apresentados como vigentes.

Também foi restaurado o CSS original versionado antes do acabamento final e reaplicado o conjunto acumulado de estilos das Fases 2, 3, 4 e 5. Dessa forma, os estilos gerais da MatrixIA e as melhorias de Governança permanecem no mesmo arquivo sem perda de identidade visual.

## Validações

Foram executados com sucesso:

- `pnpm test`: 15 arquivos e 90 testes aprovados.
- `pnpm check`: TypeScript aprovado.
- `pnpm build:static`: build estático aprovado.
- `git diff --check`: aprovado, sem erros de whitespace.

O build mantém apenas o aviso já conhecido de chunk JavaScript acima de 500 kB; não houve erro de compilação.

## Limites

Esta fase não altera RPCs, RLS, migrações, regras de autorização ou políticas de upload. A homologação visual final em desktop, tablet e celular ainda deve ser feita no ambiente publicado, com dados reais e revisão operacional das mensagens pela equipe municipal.
