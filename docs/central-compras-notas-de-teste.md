# MatrixIA — Central de compras: notas para teste

Este registro acompanha a Central operacional e o fluxo transacional de solicitações e aprovações publicado para homologação.

## O que mudou nesta etapa

O rascunho e seus itens agora são gravados em uma única chamada `compras_criar_pedido_rascunho_com_itens`; uma falha na validação dos itens desfaz também o cabeçalho. Salvar um rascunho não cria reserva.

A RPC `compras_aprovar_pedido` revalida acesso, ação granular, estado, saldo disponível e concorrência; cria ou atualiza uma reserva ativa por item e registra o evento. A aprovação não insere consumo nem reduz o saldo de `itens_ata`. Devolução, reprovação e cancelamento liberam reservas ativas. Ajustes de itens durante a análise não criam reserva fora da RPC de aprovação.

O encerramento fica bloqueado enquanto houver reserva ativa, pois a conciliação de consumo e sua relação formal com pedido/entrega ainda pertencem à próxima etapa. A RPC de recebimento existente permanece sem mudanças neste incremento: ela registra entrega/itens/evento, mas ainda não atualiza `estado_fluxo` nem registra consumo. Portanto, esta publicação conclui Solicitação → Aprovação e não afirma que recebimento/encerramento estejam completos.

## Cautelas de homologação

Use apenas pedidos novos, identificáveis e acordados como teste. A aprovação cria uma reserva oficial no ambiente; não execute a ação em pedido real. Nenhuma aprovação, entrega ou consumo foi executada durante a implementação desta etapa.

Os pedidos de homologação existentes foram deixados intactos. No momento da inspeção, o pedido 29 estava `ENVIADO_PARA_ANALISE`, o pedido 30 estava `APROVADO`, e não havia linhas em `pedidos_reservas`. O pedido 30 pode refletir a regra anterior, que consumia saldo na aprovação; não o reaprovar nem reprocessar seu recebimento sem reconciliação específica.

O diretório local de migrations não contém a migration canônica já registrada no histórico remoto e também está incompleto em relação a migrations remotas anteriores de compras/RBAC. A migration desta etapa é forward-only e aditiva; não faz backfill nem altera registros existentes. Essa divergência histórica permanece aberta e deve ser reconciliada separadamente antes de usar o clone como baseline de criação de um projeto novo.

## Roteiro de teste

1. Criar um pedido novo de teste pela Central e confirmar que cabeçalho e itens surgem juntos, em `RASCUNHO`, sem reserva.
2. Enviar o pedido para aprovação e confirmar o estado `ENVIADO_PARA_ANALISE` e os eventos da trilha.
3. Aprovar somente o pedido de teste autorizado; confirmar estado `APROVADO`, reserva ativa por item e evento `SALDO_RESERVADO`. O saldo de quantidade/valor da ata e a tabela `consumos` devem permanecer sem baixa causada pela aprovação.
4. Exercitar rejeição/devolução/cancelamento apenas no registro de teste e confirmar a liberação da reserva nos casos permitidos.
5. Verificar que o botão de encerramento fica bloqueado enquanto a reserva estiver ativa. Recebimento canônico, consumo vinculado e encerramento após conciliação serão testados na próxima etapa.

## Evidência esperada para revisão pelo banco

Para o pedido de teste, consultar `pedidos.estado_fluxo`, `itens_pedido`, `pedidos_reservas` (incluindo `status`, `quantidade` e item correspondente), `itens_ata.saldo_quantidade/saldo_valor`, `consumos` e `pedidos_eventos`. Comparar o saldo antes/depois da aprovação; a diferença esperada é zero. Não use o pedido 29 ou 30 para repetir esse roteiro sem autorização da equipe.

## Próximo incremento

Implementar recebimento com estados canônicos, divergências/pendências e consumo referenciado a pedido/entrega; então permitir encerramento após consumo conciliado. Depois, produzir snapshot de execução consistente e reconciliar a árvore de migrations remotas com a fonte versionada.
