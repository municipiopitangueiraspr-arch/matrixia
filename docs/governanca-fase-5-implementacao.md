# Governança MatrixIA — Implementação da Fase 5

## Escopo implementado

A Fase 5 concluiu o acabamento editorial dos Informativos sem misturar comunicação institucional com autorização. A área agora usa a nomenclatura **Informativos da abertura** tanto na navegação lateral quanto na navegação agrupada e no título do painel.

O aviso permanente da área continua identificando o escopo como **Comunicação institucional** e informa que as alterações afetam somente a apresentação inicial da MatrixIA, não concedendo nem removendo permissões de acesso.

## Preservações

Foram preservados sem alteração:

- upload para o bucket existente;
- validação de PNG, JPG, JPEG e WEBP, com limite de 10 MB;
- texto alternativo;
- preview do carrossel;
- posições e ordenação;
- vigência e estados derivadas pelo backend;
- ativação e inativação;
- fechamento por botão, clique fora e tecla Escape;
- foco inicial no título do editor;
- `aria-describedby` e semântica de diálogo;
- RPCs, RLS, policies e regras de autorização.

## Arquivos alterados nesta rodada

- `client/src/components/GovernanceModule.tsx`
- `client/src/components/governance/GovernanceSidebar.tsx`
- `client/src/components/governance/GovernanceNavigation.tsx`

A maior parte do acabamento visual e de acessibilidade da Fase 5 já estava presente no clone; esta rodada completou a nomenclatura editorial que ainda estava divergente.

## Validações

Executadas localmente em `/home/ubuntu/matrixia`:

- `pnpm check` — aprovado;
- `pnpm test -- --run` — **37 arquivos e 311 testes aprovados**;
- `pnpm build:static` — aprovado;
- `git diff --check` — aprovado.

O build mantém somente os avisos conhecidos de chunk grande e imports de `jspdf`. A suíte mantém o aviso de ambiente sobre `MANUS_OAUTH_API_URL`, sem falha de teste.

## Limites

A homologação visual final em desktop, tablet e celular ainda depende de execução no ambiente publicado com dados reais. Nenhuma migration remota foi aplicada; não houve commit, push ou publicação.
