# Fase 5 — Pessoa mestre e motor de jornadas

Base da fase: `691616978ae17baae6003874325080e5ded076d3`. Migration
`20261224025838_acs_pessoa_mestre_motor_jornadas.sql`.

## Decisões e escopo

* Identidade continua em `public.pessoas` (município institucional
  `municipalities.id`) e `public.pessoa_identificadores`. Não há nova tabela de
  pessoas. CPF/CNS normalizado procura hash ativo. O índice municipal já
  existente é **global** por tipo e hash: conflito entre municípios, CPF/CNS
  divergentes, situação cadastral não ativa ou documento adicional não confirmado
  resultam em revisão sem revelar a identidade de outro município. O resolver
  interno não é executável pelo cliente. Validação matemática não identifica o
  titular, nem confirma cadastro nacional. Não inferir CPF/CNS ausente.
* O cadastro de domínio será gravado apenas por RPC transacional da fase 6,
  que verificará vínculo, duplicidade e autorização de transferência. Não
  criar pessoa antes de validar o destino. RLS restritiva impede o perfil ACS
  de consultar/alterar diretamente o cadastro canônico (inclusive atribuição
  ACS legada ativa sem microárea). Demais políticas preexistentes preservadas;
  perfis multi-função ACS não ganham privilégios por acumulação.
* Motor novo em `app_private.acs_field_drafts`, perguntas de revisão imutável
  em `app_private.acs_field_questions` e trilha de eventos sem respostas em
  `app_private.acs_field_draft_events`. Não reaproveitar o formato genérico
  `census_acs_journeys` cuja ACL anterior permitia gravação direta de estado.
  O histórico legado é mantido, sem conversão cega. Os 22 endpoints operacionais
  `acs_*` antigos são retirados da superfície do cliente, e tabelas antigas de
  jornada, missão, demanda e sincronização bloqueiam acesso direto do ACS. O
  módulo Censo tem funções próprias que ainda precisam de auditoria de acesso
  e integração antes da homologação final.
* Somente a entrevista de domicílio é iniciável nesta fase, pela edificação
  residencial potencial confirmada. As perguntas de família e pessoa são
  definições internas ainda não ativadas; fase 6 exige vínculo de domínio
  explícito. Nada de simular sucesso ou colorir lote na fase 5.
* Sessão real, atribuição ACS vigente, município/microárea e edificação ligados
  por IDs persistentes; novo início exige versão do mapa. Retomada exige a
  mesma atribuição e edificação ainda residencial autorizada, mesmo se uma
  revisão de cartografia preservou IDs. Não se confia em IDs informados pelo
  navegador quanto à autorização. Rascunho expira para o ACS em sete dias; a
  rotina de expurgo institucional de respostas expiradas precisa ser revisada
  na fase 10. Abandono explícito apaga respostas, preserva trilha mínima.
* UUID de operação permite retransmissão idempotente; versão otimista e lock
  de linha evitam sobrescrever atualização concorrente. Reuso da operação
  para outra pergunta/versão é recusado. A projeção `ready` indica somente
  perguntas obrigatórias respondidas, nunca efetivação. A fase 6 implementa
  validações condicionais de domínio e evento `EFETIVACAO` atomicamente.
* Respostas em memória do componente e servidor; sem PII em localStorage,
  sessionStorage, IndexedDB ou cache de mapa. O legado local não é carregado
  e não foi automaticamente apagado (pode conter alterações ainda não
  sincronizadas); inventário/reconciliação privada e descarte controlado
  antes da troca operacional. Sem conexão, o usuário pode consultar o mapa
  não pessoal cacheado; a entrevista precisa reconectar para salvar ou
  retomar. Offline sensível exige solução homologada, não persistência
  insegura ou alegação falsa de sincronização.

## Contratos

| RPC pública (invoker) | Entrada | Saída |
|---|---|---|
| `health_acs_start_draft` | operação UUID, lote, edificação, mapa | projeção de rascunho idempotente |
| `health_acs_read_draft` | ID | projeção e versão, perguntas/answers de autor vigente |
| `health_acs_list_drafts` | nenhuma | até 100 rascunhos próprios, somente metadados |
| `health_acs_answer_draft` | ID, versão esperada, operação, pergunta, valor | nova versão, respostas e ready |
| `health_acs_abandon_draft` | ID, versão, operação | sem dados pessoais, apaga answers do rascunho |

O navegador usa a pergunta do catálogo, uma por vez, permite voltar,
pular as opcionais e pausar. A resposta salva é retomada do servidor.
Erro de autorização fecha a visualização em vez de oferecer fallback
legado. A mesa de trabalho lista rascunhos próprios. O front-end legado
não é montado no shell. O botão da entrevista é desativado em mapa offline.
Ainda não existe confirmação definitiva na interface nesta fase.

## Primeira matriz de mapeamento interno (não especificação oficial)

Referência pré-existente: [auditoria de compatibilidade](auditoria-compatibilidade-esus-aps.md).
O layout e as listas de códigos oficiais deverão ser confrontados com
o [manual oficial do e-SUS APS](https://sisaps.saude.gov.br/sistemas/esusaps/docs/manual)
e especificação vigente na homologação. Revisão interna 1, status **NÃO
VALIDADA PARA EXPORTAÇÃO**. Todas as categorias são códigos internos.

| Jornada | Chave interna | Campo/conceito candidato | Pendência de mapeamento |
|---|---|---|---|
| Domicílio | logradouro | nome de logradouro | tipo e código oficial separados |
| Domicílio | numero | número / sem número | flag oficial sem número |
| Domicílio | complemento | complemento | limites/condições oficiais |
| Domicílio | bairro | bairro/localidade | município/UF/CEP e ponto referência |
| Domicílio | moradia | condição de ocupação/moradia | tabela oficial e regra condicional |
| Domicílio | construcao | material das paredes | códigos oficiais |
| Domicílio | agua | abastecimento | tratamento da água separado |
| Domicílio | esgoto | escoamento sanitário | sanitário e códigos oficiais |
| Domicílio | residuos | destino dos resíduos | códigos oficiais |
| Domicílio | moradores | quantidade de moradores | distinguir composição familiar e visita |
| Família | referencia | referência/prontuário | identificador estável e responsável |
| Família | integrantes | número de membros | vínculos ativos, renda, data de residência |
| Pessoa | nome, nome_social | nome, nome social | regras e limites oficiais |
| Pessoa | nascimento | data de nascimento | obrigatoriedade e consistência |
| Pessoa | sexo | código do sexo | código oficial; não inferir desconhecido |
| Pessoa | cpf, cns | identificação única | alternativas, validação titular, conflitos |
| Pessoa | nome_mae | filiação | desconhecimento explícito e condições |

Outros campos e condições da auditoria (tipo de imóvel, telefones, situação
de rua, raça/cor, escolaridade, nacionalidade, ocupação, condições
autorreferidas, profissional/CBO/CNS, INE/CNES, data, etc.) são pendentes de
mapear no catálogo de domínio e edição futura. Não transmitir, não gerar
arquivo oficial fictício. A fonte de cada resposta deve constar do registro
de domínio na fase 6.

## Testes e limites

`cd scripts/territorio-fase1 && npm run test:acs-jornadas` executa cenário
isolado com dois municípios, dois ACS, contexto real simulado, regras
negativas, ACL, identidade, gravação concorrente, retry, retomada, abandono,
revogação e sem efeito de domínio. A fixture é sintética, reproduz apenas
as relações usadas, sem dados/credenciais do município. A extensão pgcrypto
é simulada por extensão PGlite. O teste pgTAP de metadados está em
`supabase/tests/acs_motor_jornadas_fase5.test.sql`; executar na instância
isolada equivalente ao banco municipal, não alegar resultado sem execução.
O gate de reconciliação das migrations, backup recuperável e homologação
PostgreSQL 17.6/PostGIS 3.3.7 continua obrigatório. Nenhuma mudança remota.
