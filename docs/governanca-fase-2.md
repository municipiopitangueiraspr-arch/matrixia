# Governança MatrixIA — Fase 2

## Objetivo

Transformar o Resumo da Governança em uma central de decisão e reorganizar a navegação das nove áreas existentes, sem alterar a autorização baseada em atribuições organizacionais, as RPCs, as políticas RLS ou os contratos do Supabase.

## Entregas

- O Resumo passou a destacar acessos efetivos ativos, pessoas sem acesso efetivo, atribuições vencendo em até 30 dias, permissões com inconsistências, convites pendentes e eventos de auditoria carregados.
- Os números do Resumo são calculados por `calculateGovernanceSummary`, reutilizando as métricas derivadas da Fase 1. O total de acessos efetivos usa o retorno real da RPC de acesso efetivo.
- Cada cartão de decisão possui uma ação textual e abre a área correspondente: Usuários, Acessos, Atribuições, Convites ou Auditoria.
- O Resumo apresenta um estado positivo quando não há riscos conhecidos e mantém a lista de alertas acionáveis para atribuições com problemas de vigência, papel, unidade ou módulos.
- A navegação foi agrupada em Visão geral; Pessoas e permissões; Estrutura da plataforma; e Comunicação e controle.
- As nove chaves originais de `Tab` foram preservadas: `resumo`, `usuarios`, `acessos`, `modulos`, `atribuicoes`, `convites`, `unidades`, `informativos` e `auditoria`.
- Badges textuais mostram pendências de convites e itens que merecem revisão, sem depender apenas de cor.
- A interface recebeu estilos responsivos para desktop, tablet e celular, evitando a rolagem horizontal involuntária da navegação.

## Arquivos principais

- `client/src/components/governance/GovernanceSummaryPanel.tsx`
- `client/src/components/governance/GovernanceNavigation.tsx`
- `client/src/components/GovernanceModule.tsx`
- `client/src/index.css`

## Validações

- `pnpm test`: 15 arquivos e 90 testes aprovados.
- `pnpm check`: TypeScript aprovado.
- `pnpm build:static`: build estático aprovado.
- `git diff --check`: aprovado, sem erro de whitespace.

## Limites desta fase

Esta fase não cria nem altera migrações, RPCs, políticas RLS ou tabelas. Também não antecipa o cadastro de novas atribuições, confirmações adicionais para ações de alto impacto, filtros completos da Auditoria ou a revisão visual específica de vencimentos. Essas atividades permanecem nas fases posteriores do plano de ação.
