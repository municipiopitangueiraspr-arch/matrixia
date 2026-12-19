# Território, Unidades e Equipes — Fase 5

**Estado:** implementação local validada; publicação no GitHub pendente deste checkpoint.

## Escopo entregue

- A Mesa mantém os 12 cards e continua encaminhando os cards ativos às retaguardas já implementadas.
- O card “Revisar pendências de vínculos” deixou de ser um controle desabilitado sem ação. Ele permanece bloqueado funcionalmente, mas pode ser alcançado por teclado e clique, explica a ausência da fonte/regra operacional e não simula uma resolução.
- Foi adicionada telemetria local e mínima, sem usuário, CPF, CNS, nomes de entidades ou conteúdo de formulário. Os eventos previstos são `card_open`, `journey_start`, `journey_complete`, `journey_cancel` e `journey_blocked`.
- A Mesa exibe um resumo local de início, conclusão, cancelamento e bloqueio. O armazenamento é limitado aos últimos 200 eventos; falhas de `localStorage` não interrompem o trabalho.
- Foram reforçados foco visível, leitura por tecnologia assistiva (`aria-label`, `aria-describedby`, `role=status`), contraste dos estados e reorganização do resumo em telas pequenas.

## Evidências e classificação

| Item | Estado | Evidência |
|---|---|---|
| Cards ativos encaminham às telas administrativas existentes | Confirmado | `HealthTerritoryModule.tsx` e teste da Mesa |
| Pendências de vínculos podem ser calculadas nesta etapa | Pendente | O plano registra ausência de fonte e regra operacional; o card continua bloqueado |
| Métricas devem evitar dados pessoais | Confirmado | Payload local contém somente evento, rótulo do card e horário |
| Conclusão/cancelamento de jornadas futuras | Pendente | O módulo ainda abre retaguardas; os tipos de evento já estão preparados para a futura jornada assistida |
| Sessões com operadores | Pendente | Não foram conduzidas nesta execução; requer grupo e ambiente aprovados |

## Validação executada

- `pnpm check` — passou.
- `pnpm test` — passou: 55 arquivos, 415 testes.
- `pnpm build:static` — passou.
- `git diff --check` — passou.

O build mantém avisos preexistentes de chunks grandes e os testes de plataforma emitem o aviso não bloqueante de `MANUS_OAUTH_API_URL` ausente.

## Arquivos

- `client/src/components/HealthTerritoryModule.tsx`
- `client/src/components/HealthTerritoryModule.test.tsx`
- `client/src/lib/territoryTelemetry.ts`
- `client/src/lib/territoryTelemetry.test.ts`
- `client/src/index.css`

## Backlog pós-uso

1. Definir com a área responsável a fonte, regra, permissão e rota de resolução das pendências de vínculos antes de ativar o card.
2. Ligar `journey_complete` e `journey_cancel` às jornadas assistidas quando o runner serializável for implementado.
3. Conduzir teste com operadores em viewport de 390, 430, 768 e desktop, incluindo teclado, zoom de conteúdo e leitor de tela.
4. Após uma linha de base, decidir se as métricas locais devem ser encaminhadas a um endpoint institucional com retenção e controle de acesso aprovados.
5. Revisar a ordem e as descrições dos cards usando evidências de uso, sem transformar conclusão em meta isolada de produtividade.
