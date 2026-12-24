# Fase 6C — Movimento de pessoa e relato de óbito

Migration `20261224040106_acs_movimentacao_obito.sql`.
Transferência entre famílias autorizadas da mesma microárea, saída de
morador e relato de óbito. Nenhuma exclusão ou duplicação de pessoa.
O vínculo anterior é encerrado, o novo tem vigência e a auditoria
registra os eventos. A data de encerramento é local do município,
com histórico de evento (a data de fechamento representa o dia de
transição; vínculo ativo é o que não possui valid_until).

A gestão do responsável é explícita: se o responsável sai e há outros
membros, precisa escolher substituto da mesma família. O vínculo
anterior do substituto é encerrado e outro criado com função de
responsável, preservando histórico. A transferência exige destino
real acessível na microárea e vagas declaradas; sem acesso ao destino,
não se expõem nomes, endereços, UUIDs ou famílias fora do território.
Para transferência entre microáreas, fase seguinte resolverá a
solicitação privada por identidade (sem revelar destino ao antigo ACS).

Óbito: o ACS apenas relata data e motivo, indica substituto quando
aplicável; o cadastro permanece ativo, e outro gestor de Saúde do
município deve confirmar ou rejeitar com justificativa. Confirmação
encerra o vínculo vigente, atualiza situação canônica para falecida
e mantém data relatada no evento de auditoria; não manipula datas
retroativamente. Rejeição não modifica pessoa. O ACS informante
consulta retorno mínimo sem dados pessoais: tipo, status e data.
Regras de escopo no back-end independentes de interface.

Permissão transacional privada, de linha única e consumida por
trigger, viabiliza encerramento e inserção de novo vínculo em
comandos já autorizados. Não se confia em variável de sessão
controlada pelo cliente. CRUD legado e alteração direta continuam
restritos. As operações e decisões de movimento são idempotentes.

Tela família → integrante → registrar mudança/óbito, seleção de
destino e substituto, motivo, revisão e confirmação. Gestão
territorial → relatos de óbito, consulta e decisão justificada.
Mesa de trabalho → retorno de movimentos. Sem armazenamento de
dados pessoais no navegador.

Teste isolado `npm run test:acs-movimentos`: 31 verificações
cumulativas do cenário (inclui grupos anteriores e movimentos),
preservação da identidade, destino próprio, exigência de responsável,
isolamento, relato, rejeição, confirmação, retry e saída. O teste
pgTAP de 8 metadados está disponível para homologação, não executado
na versão municipal. Nenhuma alteração remota.
