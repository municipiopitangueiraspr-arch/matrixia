# Relatórios operacionais e auditoria — ACS

A correção é incremental, sem novos papéis ou concessões automáticas. A consulta ACS continua subordinada às permissões efetivas e ao contexto de campo; o gestor necessita da atribuição clínica municipal explícita. Usuários técnicos sem função clínica não têm autorização de gestão.

## Relatórios
- Período de até 366 dias, inclusive as datas inicial/final, sem datas futuras conforme fuso municipal.
- Microárea, unidade, equipe e profissional de saúde (gestão); modalidade e resultado do contato (ACS e gestão).
- Cobertura, composição familiar, lotes e edificações vinculadas, classificação, etapas cadastrais, contatos e visitas realizadas/não realizadas, agenda, retornos, acompanhamentos, buscas, demandas e pendências de identidade/óbito.
- Cobertura e pendências são posição atual. Filtro de profissional/unidade/equipe usa vínculo atual para estas medidas, e vínculo histórico registrado para contatos no período. Não são série histórica nem produção oficial.
- A consulta de demandas distingue status aberto e desfecho. O ACS acompanha demandas das quais é criador, sem depender de a família ainda residir em sua microárea.
- A exportação CSV/impressão, inclusive a do gestor, sempre refaz a consulta autorizada no servidor e registra a operação. Nenhum UID ou conteúdo clínico individual é emitido no CSV.
- Os endpoints antigos permanecem compatíveis; novos endpoints têm privilégios explícitos, schema privado não exposto.

## Auditoria
- Filtro por período, autor consultado, entidade, referência exata do registro e ação.
- A listagem agrega trilhas já existentes dos domínios; valores anteriores e posteriores permanecem exclusivamente nas tabelas privadas. O indicador de versões informa a existência de objetos de auditoria ou versões registradas sem expor valores, textos ou prontuários.
- As referências de registro são técnicas e restritas à gestão clínica, não aparecem no relatório de indicadores.
- Nenhuma operação de auditoria concede acesso a cadastro, prontuário, identidade em revisão ou dados de outra secretaria.
- Não se cria um novo armazenamento paralelo nem se reinterpreta histórico antigo.

## Testes
Suíte PGlite sintética integrada: verificações de consulta ACS, identidade e permissões, validação de filtros, autorização gerencial, registro de exportação, metadados e acesso anônimo; sem usuários ou dados municipais. Testes Vitest verificam indicadores adicionais e CSV agregado. A validação autenticada no projeto municipal e a renderização visual integrada devem ser realizadas durante a homologação do pacote final.

## Visão territorial e seleção contextual
- A mesma base canônica, geometria WGS84 da versão cartográfica publicada e progresso explícito dos lotes alimentam mapa e lista de cobertura. Não há coordenadas inventadas; lotes sem geometria permanecem na lista. Filtro de etapa e de situação não interpreta dados nominais ou clínicos.
- A visão é de posição atual, não série histórica. Para ACS é necessária simultaneamente consulta de relatório e consulta territorial. A gestão clínica usa autorização municipal explícita. A consulta é paginada e valida versão do mapa; mudanças de cobertura durante a leitura podem exigir atualização.
- A pesquisa contextual de auditoria por pessoa, família ou domicílio permite selecionar cadastros canônicos atuais por nome/referência, sem digitar UUID. O filtro é da entidade diretamente registrada; histórico não vinculado ao cadastro atual continua acessível por referência histórica, restrita à gestão clínica. Não reconstruímos vínculos anteriores a partir do vínculo atual.

## Origem da operação e sincronização
Novos eventos cobertos pela auditoria capturam a origem na transação do servidor. `ONLINE` indica chamada direta (sem adaptador de fila); `FILA_OFFLINE` indica passagem pelo adaptador de replay e validação efetiva, não comprovação de que o dispositivo estava fisicamente desconectado. `SISTEMA` indica operação sem usuário autenticado. Eventos anteriores sem captura explícita ficam "Não registrada", sem reconstrução por hipótese. A data de sincronização é a data registrada pelo servidor na transação que validou a fila, nunca um relógio informado pelo cliente. Não se confunde com a data da visita.
- Cada operação de fila usa um UUID, assinatura SHA-256 do conteúdo, papel/tarefa e escopo vigente. O servidor valida lista estática de operações e argumentos e executa a respectiva RPC; somente um resultado efetivamente aceito produz recibo e evento SINCRONIZACAO. É uma mesma transação: erro ou rollback não produz confirmação.
- A repetição idêntica devolve a mesma projeção original do recibo (identificadores, versão/revisão/status), sem reexecutar a ação ou duplicar a trilha. Não se guardam respostas pessoais, prontuários, notas ou documentos duplicados; a assinatura não aparece na auditoria. Operação repetida com conteúdo ou escopo diferente é rejeitada.
- O filtro de origem distingue eventos operacionais e confirmações da fila; ambos são trilhas, não devem ser somados como quantidade de visitas, produção ou operações únicas de Saúde.
- A situação do cadastro é posição atual; resultado/modalidade representam contatos no período; solicitações aparecem por situação corrente e não são séries históricas. Cada filtro explicita qual conjunto de indicadores afeta. Não converter status local em desfecho clínico ou produção oficial.

## Detalhes da alteração e prova de gravação
A consulta de detalhes seleciona o evento, entidade, registro e ação exatos, sempre dentro do município do gestor clínico autorizado. Somente campos de metadados com tipo e valores explicitamente previstos (versões, estados, contagens etc.) são projetados antes/depois. Campos desconhecidos, identificadores, textos livres, nomes, CPF/CNS, conteúdo de cadastro e clínico permanecem ocultos; um aviso indica sua existência. Para eventos que contêm revisões, consulta-se somente a versão anterior efetivamente registrada, sem reconstruir valores ausentes. Histórico sem versão anterior permanece "Não registrado". Não altera conteúdo ou permissões anteriores.
A confirmação offline nova exige uma prova privada, gerada por trigger após inserção do evento de domínio da operação na mesma transação. Se uma operação anterior já tiver sido aplicada diretamente sem recibo, a fila recebe conflito de revisão em vez de criar uma confirmação indevida. Repetição de recibo existente continua estável, sem novas gravações.
