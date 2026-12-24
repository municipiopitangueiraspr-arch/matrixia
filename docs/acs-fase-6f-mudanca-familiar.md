# Fase 6F — Mudança da família inteira

Migration `20261224045855_acs_mudanca_familiar.sql`. A família
preserva UUID, composição, referência e histórico de origem.
Mudança local para domicílio canônico existente e autorizado;
mudança para outra microárea pede análise da gestão, que busca o
destino dentro do município e confirma/rejeita com justificativa.
A família continua na origem enquanto a solicitação está pendente.
O ACS anterior perde acesso ao destino e recebe aviso mínimo e
status, sem revelar endereço. Saída do município encerra vínculos
ativos preservando pessoas e histórico. Não exclui cadastros.

Verifica versão da família, conjunto de vínculos ativos, ausência
de revisões pendentes, classificação residencial, escopo, capacidade
declarada do destino e situação das entidades. Alteração concorrente
bloqueia aprovação. Permissão transacional privada, consumida no
guard da família; cliente não pode manipular estado por GUC/CRUD.
Movimentos e decisões idempotentes. Não corrige automaticamente
quantidade de moradores: origem e destino precisam de atualização
domiciliar, e o progresso é recalculado, sem verde artificial.

UI: família → mudança inteira; destino local, solicitação à gestão
ou saída; confirmação; gestão territorial → mudanças familiares e
busca restrita; mesa de trabalho → estado da solicitação. Sem
armazenamento pessoal local. 38 verificações cumulativas sintéticas
no cenário `npm run test:acs-mudanca-familiar`; 6 pgTAP de metadados
fornecidos. Nenhuma mudança remota.
