# Fase 7 — Visitas, contatos, agenda e retornos

Migration `20261224050144_acs_visitas_agenda_retornos.sql`.
Registro operacional local independente da emissão oficial FVD.
O endpoint legado census_register_fvd não é rota alternativa do
cliente, e o acesso de ACS ao registro legado é bloqueado; o
histórico institucional é preservado. O futuro adaptador oficial
deverá confrontar campos, códigos e regras da ficha vigente.
Presencial: NAO_HOMOLOGADO. Telefone/comunicado: SOMENTE_LOCAL.
Não geramos produção oficial.

Sujeito explícito: lote (inclusive não residencial), domicílio,
família ou pessoa canônica ativa vinculada ao território. A
identidade do ACS, unidade/equipe/lotação e vinculação histórica
são derivadas do servidor. Registro de data dentro da atribuição
vigente, horário opcional sem inventar horário. Catálogo local
versionado com motivos permitidos por sujeito. Ausência e recusa
não são atendimento realizado, e telefone não é visita domiciliar
ausente; recusa exige justificativa. Relato com fonte
autorreferida/observação, orientação apenas quando contato
realizado. Retificação textual/motivos preserva versão original,
autor e justificativa; data, modalidade, desfecho e efeito em
agenda não são sobrescritos (retificação mais ampla requer
reconciliação institucional).

Agenda: planejar visita por data ou dias (data local municipal),
registrar visita desde o sujeito ou tarefa, programar retorno,
reprogramar ilimitadamente com justificativa e versão, encerrar
sem realizar explicitamente. Contato efetivo cumpre tarefa
associada; tentativa sem contato permanece aberta, ou reprograma
a própria tarefa quando informado prazo. Retorno novo após
realização é tarefa distinta. Status Hoje, Próximo, Em atraso
derivados, não vencem automaticamente. Dados de contato e tarefa
são privados, sem cache pessoal no navegador. Consulta dinâmica
por pessoa/família atual: transferência remove pendência da área
anterior e disponibiliza à nova área, sem revelar destino. Tarefa
sem sujeito vigente não é declarada cumprida; gestão de pendências
órfãs fica para homologação final.

Interface no mapa, domicílio, família, pessoa: registro guiado
uma pergunta por vez, motivos, fonte, orientação, retorno e
revisão; planejamento e histórico. Missões/agenda com filtros,
retornos vencidos, reprogramação, cancelamento, registro por
tarefa. UI acessa RPCs versionadas. Não persiste respostas
sensíveis offline. A solicitação especializada vinculada a visita
será ativada com catálogo/central da fase 9, sem encaminhamento
fictício nesta fase; portanto G3-05 depende da integração.

Teste `npm run test:acs-visitas` no diretório scripts/territorio-fase1:
50 verificações cumulativas (inclui preparação cadastral e 22
verificações de visitas/agenda), três testes UI de entrevista e
agendamento, teste pgTAP 10 metadados fornecido para homologação
real. Evidências de build e regressão. Nenhuma alteração remota.
