# MatrixIA Prefeitura Única — S14: Vigilância Sanitária

## Jornadas operacionais
- **Cadastro de estabelecimentos:** registro identificado por UUID interno, nome fantasia e razão social, CNPJ informado (ou ausência justificada), atividade e CNAE informados, endereço, risco documental e referência. Não consulta cadastro oficial nem decide enquadramento de risco automaticamente. Pode associar lote canônico da camada compartilhada, com versão e origem; não altera o DXF. Revisões preservam os dados que existiam quando a inspeção foi registrada; cadastro com pendências abertas não pode ser inativado.
- **Gestão da Vigilância:** registra referência documental, vigência e eventual encerramento de designação de autoridade sanitária na unidade atual, para servidor com vínculo ativo. A criação não atribui a jornada; a Governance G03 mantém publicação, oferta e atribuição separadas. Designação documental não substitui o ato formal nem comprova por si só a competência legal.
- **Inspeções e retornos:** somente servidor lotado, com concessão vigente e designação vigente, pode registrar fatos da inspeção, finalidade, data, desfecho, observação e referência. Tentativa sem inspeção exige retorno e não aceita achado inventado. Achados são individuais, com referência, prioridade humana e data de retorno. Agenda permite reprogramar, cancelar justificadamente e verificar correção após inspeção posterior efetivamente realizada no mesmo estabelecimento.
- **Indicadores de gestão:** estabelecimentos ativos, inspeções registradas e realizadas, tentativas sem inspeção, pendências e atrasos por coorte de inspeções. Não confundem cadastro, visita, fiscalização concluída e licença emitida. Não disponibilizam prontuários, nomes de pacientes nem dados clínicos.

## Contratos
`saude.vigilancia.sanitaria.cadastro.v1` e `saude.vigilancia.sanitaria.inspecao.v1` seguem o catálogo G03. Gestão administrativa usa a competência existente de gestão da Saúde, sem acesso automático à jornada de inspeção. Uma designação encerrada/vencida ou atribuição revogada retira acesso; fato histórico e referência de autoridade não são apagados. A separação das competências é controlada no servidor. O registro da inspeção não é auto de infração, alvará, licença ou sanção.

Seis entidades novas, pois a Prefeitura Única não possuía tabelas específicas para estabelecimentos ou fiscalização sanitária. Reuso de unidades, identidades institucionais, lotes canônicos, mapa e recibos. RLS ativa em todas. Sem acesso direto por cliente a dados; Edge valida competência, confirmação, revisão, escopo e idempotência antes da transação.

## Referências para homologação normativa
- [SESA-PR — Licenciamento Sanitário](https://www.saude.pr.gov.br/Pagina/Licenciamento-Sanitario): pactuação de competências e risco sanitário, Resolução SESA nº 1.034/2020.
- [ANVISA — Controle sanitário de alimentos](https://www.gov.br/anvisa/pt-br/assuntos/alimentos/controle-sanitario/): fiscalização e competências.
- [ANVISA — Classificação de risco e CNAE](https://www.gov.br/anvisa/pt-br/assuntos/noticias-anvisa/2018/saiba-quais-empresas-sao-de-alto-ou-baixo-risco): contexto para licenciamento, não uma tabela oficial importada.

## Limites
Homologação local com dados sintéticos. A classificação de risco registrada é uma informação documental, verificada pelo responsável; nenhuma licença, auto, multa, interdição, sanção, prazo legal, publicação externa, SIEVISA/REDESIM ou integração oficial é emitida. CNPJ/CNAE informados não são validados em fonte governamental. Não inclui denúncia identificada, gestão formal de processos administrativos, laudo laboratorial de produtos, checklist regulatório por atividade ou assinatura oficial. Esses requisitos devem ser pactuados antes de uso oficial. A única base territorial continua sendo o mapa municipal compartilhado.
