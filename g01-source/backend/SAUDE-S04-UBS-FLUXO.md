# MatrixIA — S04 · Recepção, agenda, triagem e painel de chamadas
## Objetivo
Uma única demanda e um único episódio canônico da UBS: solicitação do ACS ou da recepção → recebimento/agendamento → chegada → chamada para triagem → registro factual de enfermagem → chamada para consulta → início/encerramento → confirmação da conclusão. A devolução mantém o histórico e permite reenvio pelo ACS; ausência confirmada depois do horário gera busca ativa, não uma consulta realizada.
## Contratos e operação
- Publicar na Governança as jornadas v1 `saude.ubs.recepcao`, `saude.ubs.triagem`, `saude.ubs.consultorio` e `saude.ubs.painel`, disponibilizar à Saúde/unidade e atribuir pelo secretário. Não há concessão automática por cargo administrativo.
- Recepção identifica cidadão do cadastro único, confere o serviço no catálogo, organiza solicitações, horários e chegadas. Agendamento futuro não chama antes da data; conflito de horário de médico é recusado. O horário segue a instalação America/Sao_Paulo.
- Triagem e consultório exigem conta vinculada a profissional com lotação ativa, CBO compatível e atribuição institucional vigente. A triagem registra fatos e medições efetivamente realizadas; não gera diagnóstico ou classificação automática de risco.
- Painel utiliza conta operacional dedicada da unidade, apresenta nome de chamada (primeiro nome e inicial final), sala e atualização automática. Não apresenta senha, CPF/CNS, dados clínicos ou serviço solicitado; chamadas antigas expiram. Som opcional com aviso sonoro e voz portuguesa somente se disponível localmente no dispositivo.
- Registros canônicos: health_demands/events/operations, health_appointments, health_episodes/calls, health_triage_records, health_encounters e operações UBS. Colunas incrementais preservam autor, concessão e unidade de recebimento. Não cria outra fila, agenda, pessoa ou prontuário.
- A sequência numérica interna preexistente permanece no banco para ordenação, nunca é senha entregue ao usuário. A integração não altera o legado, DXF ou contas existentes.
- As ações de gravação têm confirmação do backend e recibo idempotente; confirmar estado da operação anterior antes de repetir.
## Limites desta rodada
Sem prontuário longitudinal, prescrição, diagnóstico, classificação automática, exportação SUS ou homologação oficial. O escopo é recepção, continuidade operacional e registro da triagem; próximos módulos clínicos e serviços exigem seus próprios contratos. Testes com dados fictícios não substituem homologação autenticada no Pages. O dispositivo físico da TV e o áudio local deverão ser verificados pela equipe.
## Referências de cadastro profissional
- Ministério da Saúde — e-SUS APS, documentação de cadastros: https://sisaps.saude.gov.br/sistemas/esusaps/docs/guias-preenchimento/cadastros/
- Portaria SAPS/MS nº 32/2021: https://bvsms.saude.gov.br/bvs/saudelegis/saps/2021/prt0032_20_05_2021.html
