# MatrixIA — Central de compras: notas para teste

Este registro acompanha a Central operacional e o fluxo transacional de solicitações e aprovações publicado para homologação.

## O que mudou nesta etapa

O rascunho e seus itens agora são gravados em uma única chamada `compras_criar_pedido_rascunho_com_itens`; uma falha na validação dos itens desfaz também o cabeçalho. Salvar um rascunho não cria reserva.

A RPC `compras_aprovar_pedido` revalida acesso, ação granular, estado, saldo disponível e concorrência; cria ou atualiza uma reserva ativa por item e registra o evento. A aprovação não insere consumo nem reduz o saldo de `itens_ata`. Devolução, reprovação e cancelamento liberam reservas ativas. Ajustes de itens durante a análise não criam reserva fora da RPC de aprovação.

O encerramento exige agora entrega integral, consumo conciliado por item, ausência de pendência bloqueante e nenhuma reserva ativa. A nova RPC de conciliação registra consumo com `pedido_id`, `item_pedido_id`, `entrega_id` e `entrega_item_id`; consumos legados continuam sem backfill. A tela de pedidos oferece a conciliação após o recebimento e a operação permanece autoritativa no Supabase.

## Cautelas de homologação

Use apenas pedidos novos, identificáveis e acordados como teste. A aprovação cria uma reserva oficial no ambiente; não execute a ação em pedido real. Nenhuma aprovação, entrega ou consumo foi executada durante a implementação desta etapa.

Os pedidos de homologação existentes foram deixados intactos. No momento da inspeção, o pedido 29 estava `ENVIADO_PARA_ANALISE`, o pedido 30 estava `APROVADO`, e não havia linhas em `pedidos_reservas`. O pedido 30 pode refletir a regra anterior, que consumia saldo na aprovação; não o reaprovar nem reprocessar seu recebimento sem reconciliação específica.

O diretório local de migrations não contém a migration canônica já registrada no histórico remoto e também está incompleto em relação a migrations remotas anteriores de compras/RBAC. A migration desta etapa é forward-only e aditiva; não faz backfill nem altera registros existentes. Essa divergência histórica permanece aberta e deve ser reconciliada separadamente antes de usar o clone como baseline de criação de um projeto novo.

## Roteiro de teste

1. Criar um pedido novo de teste pela Central e confirmar que cabeçalho e itens surgem juntos, em `RASCUNHO`, sem reserva.
2. Enviar o pedido para aprovação e confirmar o estado `ENVIADO_PARA_ANALISE` e os eventos da trilha.
3. Aprovar somente o pedido de teste autorizado; confirmar estado `APROVADO`, reserva ativa por item e evento `SALDO_RESERVADO`. O saldo de quantidade/valor da ata e a tabela `consumos` devem permanecer sem baixa causada pela aprovação.
4. Exercitar rejeição/devolução/cancelamento apenas no registro de teste e confirmar a liberação da reserva nos casos permitidos.
5. Registrar entrega integral e confirmar o estado `RECEBIDO`; conciliar o consumo por item e verificar que a reserva passa a `CONSUMIDA` e que surge o evento `CONSUMO_CONCILIADO` com referências de pedido/entrega.
6. Tentar encerrar antes da conciliação e confirmar a recusa; depois conciliar todos os itens e confirmar `ENCERRADO`. Manter uma pendência bloqueante aberta deve continuar impedindo o encerramento.

## Evidência esperada para revisão pelo banco

Para o pedido de teste, consultar `pedidos.estado_fluxo`, `itens_pedido`, `pedidos_reservas` (incluindo `status`, `quantidade` e item correspondente), `itens_ata.saldo_quantidade/saldo_valor`, `consumos` e `pedidos_eventos`. Comparar o saldo antes/depois da aprovação; a diferença esperada é zero. Não use o pedido 29 ou 30 para repetir esse roteiro sem autorização da equipe.

## Próximo incremento

Produzir snapshot de execução consistente e reconciliar a árvore de migrations remotas com a fonte versionada.
