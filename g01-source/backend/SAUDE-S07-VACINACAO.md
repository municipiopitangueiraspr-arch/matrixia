# S07 — Sala de vacinação e acompanhamento vacinal

## Fluxo
Recepção registra demanda e agenda o serviço configurado como vacinação; no comparecimento real, entra na fila de vacinação da mesma unidade. O profissional autorizado chama nominalmente pelo painel existente, sem fila paralela. Registra a aplicação efetivamente realizada ou transcreve uma caderneta com data e referência documental; pode registrar não aplicação com motivo restrito. A aplicação baixa exatamente uma dose do lote selecionado, com procedência e validade, utilizando o inventário S06. A transcrição não baixa estoque. O profissional pode registrar data futura e código da dose conferidos; o acompanhamento ACS deriva do aprazamento canônico, não de uma heurística clínica. A resolução da busca ativa não equivale à comprovação de vacinação; apenas a aplicação vinculada confirma o retorno.

## Contratos e fronteiras
- `saude.vacinacao.registro.v1`: profissional qualificado com concessão explícita, lotação e episódio de vacinação sob sua responsabilidade.
- `saude.vacinacao.gestao.v1`: profissional qualificado com concessão de gestão, catálogo e visão de estoque autorizado.
- Recepção, painel e ACS não recebem histórico clínico vacinal. Admin não ganha atribuição clínica automaticamente. O vínculo entre registro, cidadão, produto, lote, saída e aprazamento é garantido por referências relacionais. Operações repetidas preservam recibos.
- O catálogo registra código e versão oficiais conferidos pelo responsável; nenhum código oficial inventado. Datas, dose, via, grupo, local e estratégia são fatos informados pelo profissional, não prescrições ou recomendações automáticas.
- O ajuste de estoque continua no fluxo real de recebimento/alocação S06, com unidade dose. Não há inserção automática de estoque ou medicamento fictício no ambiente remoto.

## Preparação documental
Referências: [Modelo de Informação RIA-R](https://rnds-guia.saude.gov.br/docs/ria-rotina/mi-ria-r/), [Atendimentos PEC](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/PEC/PEC_05_atendimentos/), [Ficha de vacinação CDS](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/CDS/CDS_10/), [cadastros e CBO](https://sisaps.saude.gov.br/sistemas/esusaps/docs/guias-preenchimento/cadastros/). A S07 captura fatos estruturados, sem transmissão ou certificação RNDS/SUS. Não calcula calendário, indicação, contraindicação, dose ou intervalo clínico. Não inclui correção supervisionada de aplicação efetiva, cadeia de frio, descarte/perdas ou conversão de frascos multidose. Transcrição incorreta pode ser invalidada preservando histórico; aplicação efetiva não é anulada nem recomposta automaticamente. Esses limites serão tratados separadamente antes do uso oficial.

## Homologação da equipe
Utilizar apenas contas e cidadãos fictícios, configurar serviço com fluxo de vacinação e sala de vacinação da unidade, publicar/distribuir as jornadas e atribuir somente ao profissional sintético habilitado. Vincular imunobiológico ao produto canônico de unidade dose; registrar recebimento sintético e alocação real do lote na farmácia. Testar agendamento futuro, chegada, chamada, transcrição, aplicação, acompanhamento ACS, não aplicação e conferência de estoque. O banco legado e DXF não são modificados.
