# S08 — Saúde Bucal na Prefeitura Única

## Jornada
ACS solicita odontologia no catálogo existente; a recepção recebe a mesma demanda do cadastro único, agenda com cirurgião-dentista de lotação habilitada ou registra chegada no dia. A fila odontológica não entra na fila médica ou de triagem geral. O painel usa a mesma chamada nominal e exibe o consultório odontológico sem informações clínicas. O dentista chama, inicia e conclui o encontro com evolução e ficha confirmadas. O ACS acompanha o estado de sua solicitação; faltas registradas na agenda geram a busca ativa canônica.

A jornada usa o contrato `saude.bucal.atendimento.v1`, com atribuição explícita e CBO/lotação vigentes (223208, 223293, 223272, recorte APS). Não confere privilégios clínicos a administradores, recepção, painel, ACS, auxiliares ou técnicos. Prescrição factual do dentista reutiliza a farmácia S06, somente no seu encontro odontológico, sem automatizar decisão clínica.

## Dados
Evolução SOAP e revisão existentes; ficha odontológica individual versionada sobre a tabela canônica preexistente com tipo de atendimento, tipo de consulta, vigilância em saúde bucal, necessidades especiais/gestação quando informadas, observação periodontal, conduta e data de retorno opcional. A tabela preexistente de achados é reutilizada sem alterar a chave natural de dente, face e tipo de registro; a mesma operação pode registrar múltiplas faces com uma única execução de procedimento. O odontograma usa numeração de dentes FDI (permanentes e decíduos), faces e histórico factual dos achados, com vínculo opcional ao mesmo procedimento realizado canônico. Não é um motor de diagnóstico. O catálogo único de procedimentos pode ser alimentado pela gestão da Saúde com nome, código SIGTAP e competência/versão conferidos quando disponíveis; o identificador local é do sistema. Código oficial não é inventado e o formato não certifica validade.

O retorno indicado pelo dentista gera, ao encerrar, uma única nova demanda canônica com identificação do cidadão, data solicitada e vínculo ao encontro, sem inventar horário/agendamento. A recepção confirma a agenda; retorno não significa tratamento concluído. Preservam-se os registros e revisões confirmados. A S08 apenas admite acesso clínico aos atendimentos próprios sob a mesma lotação e concessão. Tabelas novas têm RLS e não recebem concessão pública. Não há novo cadastro de cidadão, fila, agenda ou estoque.

## Documentação de referência
- [Ficha de Atendimento Odontológico Individual 5.3](https://sisaps.saude.gov.br/sistemas/esusaps/assets/files/ficha_individual_odontologico_v5_3-12882f4963bc738d3447f7122c4e77b8.pdf).
- [Modelo de Informação de Atendimento Odontológico Individual](https://sisaps.saude.gov.br/sistemas/siaps/docs/modelos/Atendimentos/miaoi/).
- [Manual PEC, atendimento e odontograma](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/PEC/PEC_05_atendimentos/).
- [Indicadores eSB e CBOs da APS](https://sisaps.saude.gov.br/sistemas/esusaps/docs/guias-preenchimento/equipeesb/).

Esta entrega é para homologação sintética e coleta estruturada. Não é certificação/exportação e-SUS APS/SIA/RNDS. Não calcula primeira consulta programática, elegibilidade dos indicadores, urgência, diagnóstico, intervenção, prescrição ou calendário automaticamente. Primeira consulta, conclusão de tratamento e demais classificações são escolhas profissionais e deverão ser verificadas na homologação documental. Limites: não inclui odontograma longitudinal de todos os profissionais, retificação supervisionada de procedimentos já executados, anexos radiológicos, próteses estruturadas, atuação autônoma TSB/ASB, faturamento ou transmissão. Não há gravação de informação clínica real neste laboratório.

## Teste funcional
No Catálogo da Saúde, criar serviço com fluxo Saúde Bucal e procedimento local fictício; na estrutura, criar consultório odontológico. Publicar e atribuir a jornada ao dentista fictício habilitado. Solicitar pela recepção ou ACS, agendar, registrar chegada no dia, chamar, registrar evolução, ficha e achado/procedimento por dente, concluir e conferir retorno na recepção. A equipe deve utilizar só cidadãos e profissionais fictícios.
