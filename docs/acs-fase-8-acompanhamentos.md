# Fase 8 — Acompanhamentos e barreiras de acesso

Migration `20261224050615_acs_acompanhamentos_barreiras.sql`.
Situação operacional por pessoa canônica e categoria interna: gestação,
criança, idoso, hipertensão/diabetes relatadas, barreiras de atendimento,
medicamentos, risco social relatado e outra. Catálogo versionado no
servidor. Não inferimos diagnóstico, risco clínico ou necessidade de
tratamento. O ACS informa fonte (relato ou observação), barreira,
relato, orientação e próximo passo, com vínculo opcional a contato
realizado do mesmo sujeito/mesmo domicílio ou família. O histórico é
append-only; categoria aberta única por pessoa; operação e revisão
otimista.

Agenda integrada: próximo retorno por data ou dias, reprograma
a tarefa aberta daquele acompanhamento em vez de duplicar. Encerramento
operacional exige justificativa e cancela somente o retorno daquele
acompanhamento, não declara condição clínica, procedimento ou demanda
especializada resolvida. Encaminhamento formal será conectado à
central de demandas da fase 9. Pessoa transferida: consulta e tarefa
seguem o vínculo territorial vigente, sem revelar destino antigo.
Acesso via RPC privada e atual; histórico apenas operacional.

UI: no integrante da família, abrir acompanhamento e registrar
relato em perguntas sequenciais; consultar histórico, adicionar
observação e encerrar. Tela Acompanhamentos da microárea: filtros
por situação, categoria e pessoa, próxima ação. Sem PII armazenada
no navegador. 60 verificações SQL sintéticas cumulativas incluindo
10 verificações próprias de acompanhamento (abertura, retry, fonte,
unicidade, relato, agenda, revogação e fechamento); 7 pgTAP de
metadados para futura homologação. Nenhuma alteração remota.
