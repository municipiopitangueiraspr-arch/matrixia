# ACS pós-auditoria — A02/A03

Referência de desenvolvimento: entrega consolidada restaurada em `9955090b435f79003ccb53a0794c067bef8f099d`. Correções incrementais; não pressupõem implantação anterior nem modificam dados remotos.

## A02 — automação de busca ativa

### Produtor que já existe

O módulo interno de demandas da Saúde é a origem operacional efetivamente implementada. Em **Solicitações recebidas pelo meu setor**, o operador responsável confirma não comparecimento (**FALTA**), somente quando existe agendamento vencido. A RPC `health_demand_transition` revalida município, equipe, função, vigência, versão e agenda. O evento append-only `health_demand_events` aciona o produtor interno, em transação única com a devolutiva e sua notificação.

A gestão deve configurar em **Catálogo > Regras de origem automática** uma única regra ativa para o serviço responsável, escolher a origem **Não comparecimento (operacional)** (contrato `matrixia.demanda.falta.v1`), prazo em dias e categoria FALTA. Não há regras clínicas inventadas ou previamente publicadas. A regra guarda a revisão do serviço e seu prazo. Depois de mudar a revisão de serviço, republicar conscientemente a regra; a gestão vê que a revisão está desatualizada.

Uma falta válida, com regra ativa e atual e pessoa cadastrada ativa, gera `health_needs` de origem SISTEMA, evento inicial e busca ativa na base existente. O prazo é calculado pela data municipal e retorno configurado. A busca mantém o escopo da pessoa/microárea vigente; não copia informação clínica. A ausência não resolve uma necessidade preexistente vinculada à demanda, e não cria atendimento fictício.

Cada evento recebe um recibo em `app_private.health_search_source_receipts`, que associa o evento e a demanda ao município, regra/revisão e necessidade quando gerada. Resultado:

- GERADA: uma busca criada pelo produtor.
- VINCULADA: uma ausência adicional vinculada à necessidade ainda pendente ou em verificação para a mesma demanda; não duplica tarefa, mesmo se uma regra tiver sido substituída.
- SEM_REGRA: sem configuração ativa no momento da ocorrência.
- REGRA_DESATUALIZADA: a revisão do serviço não coincide com a referência publicada na regra.
- PESSOA_INDISPONIVEL: pessoa fora do cadastro ativo; não se cria busca nominal inválida.

O mesmo ID de operação não cria uma segunda falta, evento, notificação, necessidade ou tarefa. Um novo episódio de ausência, após reprogramação, tem sua própria trilha de evento. Se houver necessidade FALTA anterior da mesma demanda ainda pendente, a necessidade é preservada. A recusa não é resolução da fonte; não se reabre automaticamente a atividade recusada enquanto a mesma necessidade segue pendente. Quem resolve na fonte pode encerrar a necessidade e uma nova falta posterior poderá abrir nova. A tabela de recibos é privada, sem acesso direto para anon/authenticated/service_role; a gestão autorizada recebe somente agregados, por município. Não há retroatividade presumida para ausências anteriores à configuração ou a esta migration. O setor e a gestão devem corrigir a configuração; o histórico permanece.

### Contratos futuros da Saúde

Os módulos futuros precisam de produtores internos confiáveis que identifiquem uma pendência explícita, real e confirmável, não uma previsão de IA. Nenhum registro é inferido de idade, condição autorreferida ou dados incompletos. O contrato de ingestão já existente `public.health_ingest_need(p_m,p_rule,p_revision,p_contract,p_event,p_person,p_reason)` é restrito a service_role, com revisão ativa/categoria/destino válido, identificador estável da ocorrência e pessoa municipal ativa. Em envio repetido de mesmo evento e conteúdo, retorna a necessidade existente; alteração de payload com mesma chave é rejeitada. O contrato interno de falta é reservado ao produtor da demanda e não pode ser forjado chamando este endpoint.

| Contrato | Categoria | Produtor real |
|---|---|---|
| matrixia.demanda.falta.v1 | FALTA | Implementado: devolutiva de falta no módulo de demandas |
| matrixia.vacinacao.pendencia.v1 | VACINA | Pendente: módulo de vacinação/registro confiável |
| matrixia.prenatal.pendencia.v1 | PRE_NATAL | Pendente: módulo de pré-natal |
| matrixia.exames.pendencia.v1 | EXAME | Pendente: módulo de exames |
| matrixia.hipertensao.pendencia.v1 | HIPERTENSAO | Pendente: acompanhamento na fonte competente |
| matrixia.diabetes.pendencia.v1 | DIABETES | Pendente: acompanhamento na fonte competente |

Cada integração futura deverá fornecer evento de origem estável e verificável, confirmação/resolução na fonte, vínculo à pessoa canônica, categoria correspondente e prazo institucional; não enviar prontuário ou resultados. A configuração pode ser preparada, mas não gera dados sozinha. As cinco integrações futuras são validadas apenas com eventos sintéticos enviados ao contrato em teste local. Não existe conexão externa, agendador clínico novo, transmissão e-SUS ou integração oficial nesta entrega.

## A03 — recebimento e aceite configurável

A revisão publicada do serviço contém `acceptance_mode`: AVALIACAO (padrão compatível para registros anteriores) ou AUTOMATICO. No catálogo, a gestão seleciona um dos comportamentos. Uma revisão antiga permanece com a decisão vigente quando a demanda foi criada ou encaminhada. Não se altera a revisão de uma solicitação silenciosamente.

- AVALIACAO: RECEBER muda ENVIADA para RECEBIDA. ACEITAR posterior muda RECEBIDA para ACEITA_AGUARDANDO. Aceite direto sem recebimento é rejeitado. Devolução/reprovação com motivo e demais estados permanecem.
- AUTOMATICO: RECEBER muda ENVIADA para ACEITA_AGUARDANDO no mesmo evento. O solicitante recebe uma atualização, e o histórico mostra a ação de recebimento e o estado aceito.
- Sem departamento: a triagem administrativa sempre usa AVALIACAO; não aceita atendimento, nem agenda ou resolve clinicamente; encaminha a setor publicado.
- Repetição idempotente de operação devolve estado e versão do evento original, mesmo após novas transições, sem notificação duplicada.

A RPC nova `health_service_save_v3` mantém autorização de gestão clínica e valida enum, escopo e destino. A RPC v2 anterior continua funcional, preservando modo anterior ao editar serviço com setor e usando avaliação em novas revisões sem setor.

## Verificação local

A suíte `scripts/territorio-fase1/test-acs-seguranca.mjs` inclui chamadas públicas reais de catálogo, criação, transição, falta, regras/ingestão, notificações e escopos, em PGlite com dados sintéticos. Inclui casos negativos de direct acceptance, regra duplicada, categoria incompatível, spoof do contrato interno, replay de payload modificado, mudança de revisão, repetição de falta e configuração anônima. Os testes de componentes React montam a tela real de catálogo, a caixa do setor e a tela de regras, simulando RPCs. As integrações com módulos clínicos futuros e o ambiente municipal ativo não foram executadas; precisam de homologação separada. Não houve alteração de dados, migrations ou deploy remotos.

Resultados observados: **PASS_TOTAL 324** no fixture integrado (301 anteriores + 23 verificações adicionadas por A02/A03); **3/3 testes de componentes** nas duas novas suítes. A checagem TypeScript foi executada no checkout local. Os testes são evidência sintética de autorização e funcionamento dos contratos, não validação clínica nem teste autenticado no Pages municipal.
