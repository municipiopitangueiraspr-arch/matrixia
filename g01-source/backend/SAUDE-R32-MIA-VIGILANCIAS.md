# Saúde R32 — Trabalho diário nas vigilâncias

## Investigação epidemiológica
A nova operação de leitura `epi_work_summary` só atende a competência operacional de investigação (mesmos filtros de unidade destinatária, vínculo e lotação da lista existente). A gestão, a notificação e outras competências não usam esse caminho. Conta notificações a receber, investigações em andamento e acompanhamentos pendentes por dia civil, sem classificação de agravo ou dado pessoal. Acompanhamentos são atividades; não são somados ao total de casos. A fila possui filtros A receber, Em investigação e Com acompanhamentos, com ordenação pela próxima data neste último. O resumo gerencial suprimido por pequenas células e a revisão epidemiológica ficam intactos.

## Vigilância sanitária
`visa_work_summary` reutiliza a agenda de pendências por unidade, com designação e atribuição vigentes. Conta retornos e correções por data (atraso, hoje, futuro), sem nome, ID, localização ou descrição do estabelecimento. A MIA abre a aba real, que agrupa todos os itens da agenda por data e não repete a lista de estabelecimentos abaixo. A escolha de um item abre a ficha autorizada e preserva o retorno à agenda. Nenhuma resolução é automática: o fluxo preexistente exige inspeção posterior realizada e confirmação documentada.

## Limites
Sem mudança de tabelas, concessões, RLS, mapa, pessoas reais ou regras de classificação/inspeção. A cor indica situação operacional, não urgência clínica ou grau de risco. Múltiplas lotações exigem escolha explícita; falha de consulta não é zero. Somente dados e contas sintéticas em laboratório e G01 de homologação.
