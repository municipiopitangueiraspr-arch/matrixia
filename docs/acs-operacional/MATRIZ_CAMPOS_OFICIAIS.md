# ACS: matriz de preparação de dados oficiais — referência funcional (não layout de transmissão)

## Limites e fontes
Revisão de 25/12/2026. A plataforma é ambiente de desenvolvimento/homologação, não substitui o PEC ou SISAB. Nenhuma transmissão, geração de arquivo LEDI, certificação ou código oficial novo faz parte deste pacote. As fichas e orientações do Ministério da Saúde são referências de coleta; o leiaute de integração e a versão adotada no município terão de ser validados antes da futura exportação. Não converter enums locais em códigos oficiais por semelhança textual.

- [Portal e-SUS APS e fichas / versões](https://sisaps.saude.gov.br/esus/)
- [Manual CDS — Cadastro Domiciliar e Territorial](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/CDS/CDS_02/)
- [Manual CDS — Visita Domiciliar e Territorial](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/CDS/CDS_07/)
- [Manual PEC — Cadastro do Cidadão](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual/PEC/PEC_04_cidadao/)
- [Guias de preenchimento de cadastros](https://sisaps.saude.gov.br/sistemas/esusaps/docs/guias-preenchimento/cadastros/)

## Correspondência conceitual, identificadores locais e lacunas

| Instrumento / bloco esperado | Origem local (não código oficial) | Preparação / pendência de homologação |
|---|---|---|
| Todos: autoria, data, lotação e identificadores do estabelecimento | `acs_esus_context_header` em `acs_esus_preparation.header`: assignment_id, professional_id, professional_cpf, professional_cns, cbo, cnes, ine, microarea, municipality_ibge, uf, date | Histórico congelado; não reconstruir evento com lotação atual. Validar identificadores, vigência CNES/INE/CBO, obrigatoriedade e tamanho. Ausência não significa zero. |
| MICDT: localização e endereço | Jornada DOMICILIO R2: unidade, logradouro, numero, complemento, bairro, cep, tipo; MORADIA: tipo_logradouro, referencia, telefone_residencia, telefone_contato | Normalizar tipo de logradouro e município; verificar endereço sem número e condição coletiva; ausência de CEP não implica CEP fictício. Lote e prédio apenas identificadores internos. |
| MICDT: habitação e saneamento | DOMICILIO R2: moradia, construcao, agua, tratamento, esgoto, sanitario, energia, residuos, moradores; MORADIA complementar: tipo_domicilio, comodos, acesso, producao_rural, posse_terra, animais, tipos_animais, quantidade_animais, instituicao, nome_instituicao, profissional_instituicao, recusa_cadastro | Opções locais agregam categorias e texto livre; conferir domínio a domínio e regras para instituições, território rural e recusa formal; confirmar campos de responsável institucional e tipos de animais. |
| MICDT: famílias | FAMILIA R2: referencia, integrantes, desde; FAMILIA complementar: prontuario_familiar, renda_familiar; vínculos em census_family_members, pessoa responsável e identificadores canônicos | Conferir CNS/CPF do responsável, data de mudança, número de membros, renda e prontuário; mudança de família não cria identificador oficial. |
| MICI: identificação | PESSOA R2: nome, nome_social, nascimento, sexo, cpf, cns, nome_mae, parentesco; tabela `pessoas` e identificadores canônicos; bloco IDENTIFICACAO R1 | CPF/CNS não serão duplicados em relatório; categoria sexo O e parentescos locais exigem decisão de mapeamento. Validar nome/família, país, município, etnia e códigos oficiais. |
| MICI: características sociais | PESSOA/SOCIAL R1 | O texto livre local não é código oficial de ocupação escolaridade, vínculo ou deficiência. Confirmar domínios, cardinalidade e regras etárias. |
| MICI: condições de saúde referidas | PESSOA/SAUDE_RELATADA R1 | Declaração do cidadão, não diagnóstico do ACS. Preservar não informado/recusa, e validar opções específicas de doenças e condições, sem transformar desconhecimento em negativo. |
| MICI: vulnerabilidade | PESSOA/VULNERABILIDADE R1 | Respostas exibidas sob condição; validar alternativas e regras. Informação sensível não consta em relatório gerencial. |
| MICI: saída/mudança/óbito | `acs_member_movements`, `acs_family_moves`, histórico de vínculo | Óbito só após decisão autorizada; não inferir motivo ou data oficial de mudança; conciliar CNS/CPF e datas com modelo vigente. |
| MIVDT: data, cidadão, profissional, modalidade, finalidade, desfecho | `acs_field_contacts`, `acs_contact_revisions`: contact_date/time, subject_type, subject_id, mode, outcome, reason_codes, version; referência à pessoa/domicílio conforme alvo | Telefone/comunicado são eventos locais, não FVD reconhecida automaticamente. Rótulos ROTINA / CADASTRO / ACOMPANHAMENTO / BUSCA_ATIVA / ORIENTACAO / TERRITORIO exigem classificação ulterior segundo catálogo oficial. Confirmar acompanhamento, busca ativa, visita compartilhada, antropometria e outros campos específicos da ficha vigente. |
| MIVDT: registro e revisão | `acs_esus_preparation` ligada a versão do contato, `acs_contact_revisions` | Controle de versões e proveniência local. Nenhum status declara preparado para transmissão. Não agregar como produção enviada. |
| Agenda, retorno, acompanhamento, demanda, busca ativa | `acs_field_tasks`, `acs_followups`, `health_demands`, `health_needs`, `acs_search_tasks` | Processos locais; não são, por si, produção oficial ou confirmação clínica. Encerramento operacional não significa vacinação, consulta ou exame registrado externamente. |

## Dicionário complementar local, revisado sem alterar versões históricas
Os campos abaixo representam a revisão 1 existente da coleta, não um catálogo oficial de códigos. Valores nulos, desconhecidos, resposta recusada e campo inaplicável (condição não satisfeita) devem continuar distintos. Não mapear automaticamente `NAO_SABE`, `PREFERE_NAO_INFORMAR`, `NAO_INFORMADO` para `NAO`.

| Instrumento local | Bloco/campo | Tipo de coleta local | Condição local |
|---|---|---|---|
| DOMICILIO | MORADIA / `tipo_logradouro` | TEXT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `referencia` | TEXT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `telefone_residencia` | TEXT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `telefone_contato` | TEXT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `tipo_domicilio` | SELECT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `comodos` | INTEGER | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `acesso` | SELECT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `producao_rural` | SELECT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `posse_terra` | TEXT | `producao_rural` = `SIM` |
| DOMICILIO | MORADIA / `animais` | SELECT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `tipos_animais` | TEXT | `animais` = `SIM` |
| DOMICILIO | MORADIA / `quantidade_animais` | INTEGER | `animais` = `SIM` |
| DOMICILIO | MORADIA / `instituicao` | SELECT | Sempre (resposta pode não ser informada) |
| DOMICILIO | MORADIA / `nome_instituicao` | TEXT | `instituicao` = `SIM` |
| DOMICILIO | MORADIA / `profissional_instituicao` | SELECT | `instituicao` = `SIM` |
| DOMICILIO | MORADIA / `recusa_cadastro` | SELECT | Sempre (resposta pode não ser informada) |
| FAMILIA | FAMILIA / `prontuario_familiar` | TEXT | Sempre (resposta pode não ser informada) |
| FAMILIA | FAMILIA / `renda_familiar` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | IDENTIFICACAO / `raca_cor` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | IDENTIFICACAO / `etnia` | TEXT | `raca_cor` = `INDIGENA` |
| PESSOA | IDENTIFICACAO / `nis` | TEXT | Sempre (resposta pode não ser informada) |
| PESSOA | IDENTIFICACAO / `mae_desconhecida` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | IDENTIFICACAO / `pai_desconhecido` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | IDENTIFICACAO / `nome_pai` | TEXT | `pai_desconhecido` = `NAO` |
| PESSOA | IDENTIFICACAO / `nacionalidade` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | IDENTIFICACAO / `nascimento_municipio_uf` | TEXT | `nacionalidade` = `BRASILEIRA` |
| PESSOA | IDENTIFICACAO / `pais_nascimento` | TEXT | `nacionalidade` = `ESTRANGEIRA` |
| PESSOA | IDENTIFICACAO / `entrada_brasil` | DATE | `nacionalidade` = `ESTRANGEIRA` |
| PESSOA | IDENTIFICACAO / `naturalizacao_data` | DATE | `nacionalidade` = `NATURALIZADA` |
| PESSOA | IDENTIFICACAO / `naturalizacao_portaria` | TEXT | `nacionalidade` = `NATURALIZADA` |
| PESSOA | IDENTIFICACAO / `celular` | TEXT | Sempre (resposta pode não ser informada) |
| PESSOA | IDENTIFICACAO / `email` | TEXT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `ocupacao` | TEXT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `escolaridade` | TEXT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `situacao_trabalho` | TEXT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `crianca_cuidador` | TEXT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `escola` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `cuidador_tradicional` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `grupo_comunitario` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `plano_saude` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `comunidade_tradicional` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `qual_comunidade` | TEXT | `comunidade_tradicional` = `SIM` |
| PESSOA | SOCIAL / `informar_orientacao` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `orientacao_sexual` | TEXT | `informar_orientacao` = `SIM` |
| PESSOA | SOCIAL / `informar_genero` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `identidade_genero` | TEXT | `informar_genero` = `SIM` |
| PESSOA | SOCIAL / `deficiencia` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `qual_deficiencia` | TEXT | `deficiencia` = `SIM` |
| PESSOA | SOCIAL / `alimento_acabou` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SOCIAL / `alimento_limitado` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `gestacao` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `maternidade` | TEXT | `gestacao` = `SIM` |
| PESSOA | SAUDE_RELATADA / `tabaco` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `alcool` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `outras_drogas` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `pressao_alta` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `diabetes` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `avc` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `infarto` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `coracao` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `qual_coracao` | TEXT | `coracao` = `SIM` |
| PESSOA | SAUDE_RELATADA / `rim` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `qual_rim` | TEXT | `rim` = `SIM` |
| PESSOA | SAUDE_RELATADA / `pulmao` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `qual_pulmao` | TEXT | `pulmao` = `SIM` |
| PESSOA | SAUDE_RELATADA / `hanseniase` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `tuberculose` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `cancer` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `internacao` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `causa_internacao` | TEXT | `internacao` = `SIM` |
| PESSOA | SAUDE_RELATADA / `saude_mental` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `acamado` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `domiciliado` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `plantas` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `qual_plantas` | TEXT | `plantas` = `SIM` |
| PESSOA | SAUDE_RELATADA / `praticas` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `outra_condicao` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `qual_outra_condicao` | TEXT | `outra_condicao` = `SIM` |
| PESSOA | SAUDE_RELATADA / `peso_percepcao` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | SAUDE_RELATADA / `recusa_cadastro` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | VULNERABILIDADE / `situacao_rua` | SELECT | Sempre (resposta pode não ser informada) |
| PESSOA | VULNERABILIDADE / `tempo_rua` | TEXT | `situacao_rua` = `SIM` |
| PESSOA | VULNERABILIDADE / `referencia_familiar` | TEXT | `situacao_rua` = `SIM` |
| PESSOA | VULNERABILIDADE / `refeicoes` | TEXT | `situacao_rua` = `SIM` |
| PESSOA | VULNERABILIDADE / `origem_alimentacao` | TEXT | `situacao_rua` = `SIM` |
| PESSOA | VULNERABILIDADE / `instituicao_apoio` | TEXT | `situacao_rua` = `SIM` |
| PESSOA | VULNERABILIDADE / `higiene` | TEXT | `situacao_rua` = `SIM` |
| PESSOA | VULNERABILIDADE / `beneficio` | SELECT | `situacao_rua` = `SIM` |
| PESSOA | VULNERABILIDADE / `visita_familiar` | SELECT | `situacao_rua` = `SIM` |

## Roteiro de aceite futuro (fora desta entrega)
1. Fixar versão do PEC/e-SUS, ficha, dicionário e leiaute LEDI suportados.
2. Revisar campos coletados e faltantes com responsáveis da APS, validar mapeamento de códigos, dependências, cardinalidade e validações.
3. Gerar amostras sintéticas por instrumento e perfis; comparar com aceitação do validador da versão oficial, sem utilizar titular real.
4. Definir compartilhamento autorizado dos identificadores, proteção da fila, trilha, deduplicação, versões e mecanismo de reenvio.
5. Somente após aceite explícito habilitar exportação e transmissão; ausência de erro local não comprova compatibilidade oficial.

## Complementos operacionais da revisão ACS
- Presença estruturada: `acs_contact_presence.present_person_ids` registra os participantes já vinculados ao alvo autorizado em visita presencial realizada. A lista opcional de presença distingue ausência de informação (sem linha) de lista informada vazia. Não equivale a presença oficial para o e-SUS, nem permite transmitir várias FVD automaticamente. A versão futura deverá confrontar o tipo de visita, identificador individual, finalidade e regras de multiplicidade com o leiaute vigente.
- Agenda atual e reprogramação: `acs_field_tasks.kind/due_date/status/version` e eventos de tarefa mantêm retorno planejado e histórico local. Uma tarefa ABERTA/CUMPRIDA/CANCELADA não é registro de visita oficial. As opções Hoje, Próximos dias e Semana são filtros de operação local, não códigos de transmissão.
- Contatos registrados offline: o contexto e a revisão da jornada, data observada, operação idempotente e eventual reconciliação devem ser distinguidos da sincronização/aceite. Não reinterpretar data de coleta como data de transmissão nem fabricar visita ao reenviar uma operação. Somente registros autorizados e confirmados pelo servidor podem futuramente participar da fila de exportação. Dados pessoais não devem ser inferidos ou recuperados de caches territoriais.
- Na fila offline cifrada implementada, o identificador da operação `p_operation`, a revisão esperada e as dependências (`dependsOn`) permanecem separados da data de atendimento. Os estados locais `pending`, `applied`, `conflict`, `blocked`, `rejected` não correspondem ao status de envio oficial. Renovação da autorização ou conflito cartográfico exigem revisão local antes de aplicar. Ações offline de contato V2 guardam data, modalidade, resultado e presença estruturada, mas só uma operação aceita e persistida no servidor pode entrar na preparação oficial; recibos `acs_offline_commit_receipts` de cadastros evitam duplicação por interrupção da sincronização. Não confundir recibo interno com recibo SISAB.
