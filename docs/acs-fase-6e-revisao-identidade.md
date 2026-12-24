# Fase 6E — Revisão de identidade e transferência entre microáreas

Migration `20261224040635_acs_revisao_identidade_transferencia.sql`.
O ACS de destino entrevista a pessoa já cadastrada e o resolver interno
coloca a solicitação em revisão se existir vínculo vigente, sem
revelar família anterior. Gestor de Saúde de mesmo município e
diferente do informante consulta fila. Aprovação depende de identidade
local unívoca por documentos normalizados, nome, data de nascimento
e sexo coerentes. Se não houver candidato local unívoco, o gestor
rejeita para corrigir, sem revelar informação externa. Não há
anexação silenciosa de novo CPF/CNS nem fusão de identidades.

No caso documentado de ausência de CPF/CNS, a gestão pode confirmar
identificação provisória; verificação de nome/data e lock transacional
impedem criação concorrente de provisórios idênticos no município.
Nenhum documento fictício é criado. A origem provisória é explícita
e ainda deve ser validada antes de eventual exportação. Se houver
possível pessoa existente, bloquear aprovação para nova identificação.

Transferência aprovada encerra vínculo de origem, mantém mesma pessoa,
cria novo vínculo na família de destino e, se necessário, exige
substituto responsável na origem. Verifica capacidade, pertinência
territorial, pendência de óbito, mesmo município, família ativa e
vínculo vigente. Tudo transacional e auditado. ACS da origem recebe
apenas notificação de encerramento de vínculo por transferência,
sem nome, destino/endereço ou família de destino. Informante recebe
resultado genérico de revisão. Respostas brutas de revisão são
apagadas nas decisões concluídas; histórico de decisão e vínculo
permanece. Nenhuma confirmação de pessoa é automática.

Interface de gestão territorial: consultar revisões, indicar
substituto quando necessário, justificar aprovação ou rejeição.
Mesa de trabalho do ACS: notificações mínimas. A consulta da gestão
é explicitamente iniciada pelo usuário. Não há persistência local
de PII.

Teste sintético `npm run test:acs-revisao-identidade`: 28 verificações
cumulativas de família e revisão, incluindo dois ACS de microáreas
distintas do mesmo município, ACL de municípios e origem/destino,
provisório sem documento, decisão idempotente, substituição
responsável e notificação sem destino. Fornecido pgTAP de 6 metadados
para ambiente de homologação real; nenhuma alteração remota. O fluxo
de mudança de família inteira e outras validações finais (inclusive
Censo legado) permanecem próximos itens do Grupo 2.
