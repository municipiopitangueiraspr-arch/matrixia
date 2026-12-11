-- Saldos com fotografia de abertura: os consumos pós-abertura reduzem o saldo bruto;
-- a reserva disponível é somente a parte ainda não consumida de cada pedido.
-- Não há backfill, pedido retroativo ou lançamento fictício nesta migration.

CREATE OR REPLACE FUNCTION app_private.compras_baixar_saldo_abertura_consumo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app_private
AS $function$
DECLARE
  v_item public.itens_ata%ROWTYPE;
  v_reservado_outros numeric := 0;
  v_disponivel numeric := 0;
BEGIN
  IF NEW.municipio_id IS NULL OR NEW.item_ata_id IS NULL OR NEW.quantidade IS NULL OR NEW.quantidade <= 0 THEN
    RAISE EXCEPTION 'Consumo precisa de município, item e quantidade positiva' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_item
    FROM public.itens_ata
   WHERE id = NEW.item_ata_id AND municipio_id = NEW.municipio_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item da Ata não encontrado no município do consumo' USING ERRCODE = 'P0002';
  END IF;

  -- Consumo até a data de abertura permanece apenas como histórico legado.
  IF v_item.saldo_abertura_quantidade IS NOT NULL
     AND v_item.data_saldo_abertura IS NULL THEN
    RAISE EXCEPTION 'Item tem saldo de abertura sem data de referência' USING ERRCODE = '23514';
  END IF;
  IF v_item.saldo_abertura_quantidade IS NOT NULL
     AND NEW.data_consumo IS NULL THEN
    RAISE EXCEPTION 'Consumo de item com saldo de abertura precisa de data' USING ERRCODE = '23514';
  END IF;
  IF v_item.saldo_abertura_quantidade IS NOT NULL
     AND NEW.data_consumo > v_item.data_saldo_abertura THEN
    SELECT coalesce(sum(greatest(0,r.quantidade-coalesce(c.consumido_vinculado,0))),0)
      INTO v_reservado_outros
      FROM public.pedidos_reservas r
      LEFT JOIN LATERAL (
        SELECT coalesce(sum(consumo.quantidade),0)::numeric AS consumido_vinculado
          FROM public.consumos consumo
         WHERE consumo.municipio_id=r.municipio_id
           AND consumo.item_pedido_id=r.item_pedido_id
           AND consumo.data_consumo>v_item.data_saldo_abertura
      ) c ON true
     WHERE r.municipio_id=NEW.municipio_id
       AND r.item_ata_id=NEW.item_ata_id
       AND (NEW.item_pedido_id IS NULL OR r.item_pedido_id IS DISTINCT FROM NEW.item_pedido_id)
       AND upper(coalesce(r.status,'')) IN ('ATIVA','RESERVADA');

    v_disponivel := coalesce(v_item.saldo_quantidade,0)-v_reservado_outros;
    IF NEW.quantidade > greatest(0,v_disponivel)+0.0001 THEN
      RAISE EXCEPTION 'Consumo excede o saldo não reservado disponível: disponível %, solicitado %',
        greatest(0,v_disponivel),NEW.quantidade USING ERRCODE = '23514';
    END IF;

    UPDATE public.itens_ata
       SET saldo_quantidade=coalesce(saldo_quantidade,0)-NEW.quantidade,
           saldo_valor=(coalesce(saldo_quantidade,0)-NEW.quantidade)*coalesce(valor_unitario,0),
           situacao=CASE WHEN coalesce(saldo_quantidade,0)-NEW.quantidade<=0 THEN 'ESGOTADO' ELSE 'DISPONIVEL' END,
           updated_at=clock_timestamp()
     WHERE id=NEW.item_ata_id AND municipio_id=NEW.municipio_id;
  END IF;
  RETURN NEW;
END
$function$;
REVOKE ALL ON FUNCTION app_private.compras_baixar_saldo_abertura_consumo() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS trg_compras_consumo_baixar_saldo_abertura ON public.consumos;
CREATE TRIGGER trg_compras_consumo_baixar_saldo_abertura
AFTER INSERT ON public.consumos
FOR EACH ROW EXECUTE FUNCTION app_private.compras_baixar_saldo_abertura_consumo();

-- Aprovação e consulta usam a mesma disponibilidade derivada. A reserva do próprio
-- pedido, se houver, é reposta somente para validar a reentrada idempotente em rascunho.
CREATE OR REPLACE FUNCTION public.compras_aprovar_pedido(p_pedido_id integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'app_private'
AS $function$
DECLARE
  v_user_id integer;
  v_municipio_id uuid;
  v_pedido public.pedidos%ROWTYPE;
  v_item record;
  v_item_ata public.itens_ata%ROWTYPE;
  v_diag public.vw_matrixia_atas_saude_itens%ROWTYPE;
  v_reservado_proprio numeric;
  v_disponivel numeric;
  v_count integer := 0;
  v_total numeric := 0;
BEGIN
  v_user_id := app_private.current_user_id();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário autenticado não encontrado' USING ERRCODE = '42501';
  END IF;

  SELECT p.* INTO v_pedido
    FROM public.pedidos p
   WHERE p.id=p_pedido_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido % não encontrado',p_pedido_id USING ERRCODE = 'P0002';
  END IF;
  IF NOT app_private.can_access_pedido(v_pedido.id) THEN
    RAISE EXCEPTION 'Pedido fora do escopo organizacional.' USING ERRCODE = '42501';
  END IF;
  IF app_private.current_user_perfil() NOT IN ('ADMIN','SECRETARIO') THEN
    RAISE EXCEPTION 'Usuário sem escopo de aprovação para este pedido' USING ERRCODE = '42501';
  END IF;
  PERFORM app_private.require_pedido_action(v_pedido.id,'pedidos_aprovar');

  IF v_pedido.status_aprovacao='APROVADO' THEN
    RETURN jsonb_build_object(
      'pedido_id',v_pedido.id,'status','APROVADO','estado_fluxo',v_pedido.estado_fluxo,
      'idempotente',true,'itens_aprovados',0,'valor_total',coalesce(v_pedido.valor_total,0)
    );
  END IF;
  IF coalesce(v_pedido.status_aprovacao,'')<>'AGUARDANDO_APROVACAO' THEN
    RAISE EXCEPTION 'Pedido % não está aguardando aprovação',p_pedido_id USING ERRCODE = '22023';
  END IF;
  v_municipio_id:=v_pedido.municipio_id;

  IF EXISTS (
    SELECT 1 FROM public.pedidos_reservas r
     WHERE r.pedido_id=v_pedido.id AND r.municipio_id=v_municipio_id
       AND r.status IN ('LIBERADA','CONSUMIDA','CANCELADA')
  ) THEN
    RAISE EXCEPTION 'Pedido possui histórico de reserva final e precisa de reconciliação antes da aprovação.'
      USING ERRCODE = '55000';
  END IF;

  -- Agrupar linhas repetidas e bloquear itens em ordem determinística.
  FOR v_item IN
    SELECT ip.item_ata_id,sum(ip.quantidade_solicitada) AS quantidade_solicitada
      FROM public.itens_pedido ip
     WHERE ip.pedido_id=v_pedido.id AND ip.municipio_id=v_municipio_id
     GROUP BY ip.item_ata_id
     ORDER BY ip.item_ata_id
  LOOP
    IF coalesce(v_item.quantidade_solicitada,0)<=0 THEN
      RAISE EXCEPTION 'Quantidade inválida no item da Ata %',v_item.item_ata_id USING ERRCODE = '22023';
    END IF;
    SELECT ia.* INTO v_item_ata
      FROM public.itens_ata ia
     WHERE ia.id=v_item.item_ata_id AND ia.ata_id=v_pedido.ata_id
       AND ia.municipio_id=v_municipio_id
     FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item da Ata % não encontrado no tenant/pedido',v_item.item_ata_id USING ERRCODE = 'P0002';
    END IF;
    SELECT d.* INTO v_diag
      FROM public.vw_matrixia_atas_saude_itens d
     WHERE d.item_ata_id=v_item.item_ata_id AND d.municipio_id=v_municipio_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Diagnóstico de saldo não encontrado para o item %',v_item.item_ata_id USING ERRCODE = 'P0002';
    END IF;

    IF v_item_ata.saldo_abertura_quantidade IS NOT NULL THEN
      SELECT coalesce(sum(greatest(0,r.quantidade-coalesce(c.consumido_vinculado,0))),0)
        INTO v_reservado_proprio
        FROM public.pedidos_reservas r
        LEFT JOIN LATERAL (
          SELECT coalesce(sum(consumo.quantidade),0)::numeric AS consumido_vinculado
            FROM public.consumos consumo
           WHERE consumo.municipio_id=r.municipio_id
             AND consumo.item_pedido_id=r.item_pedido_id
             AND consumo.data_consumo>v_item_ata.data_saldo_abertura
        ) c ON true
       WHERE r.pedido_id=v_pedido.id AND r.municipio_id=v_municipio_id
         AND r.item_ata_id=v_item.item_ata_id
         AND upper(coalesce(r.status,'')) IN ('ATIVA','RESERVADA');
      v_disponivel:=greatest(0,coalesce(v_diag.saldo_derivado_qtd,0)+v_reservado_proprio);
    ELSE
      SELECT greatest(0,coalesce(v_item_ata.saldo_quantidade,0)-coalesce(sum(r.quantidade),0))
        INTO v_disponivel
        FROM public.pedidos_reservas r
       WHERE r.item_ata_id=v_item.item_ata_id AND r.municipio_id=v_municipio_id
         AND r.status='ATIVA' AND r.pedido_id<>v_pedido.id;
    END IF;
    IF v_item.quantidade_solicitada>v_disponivel+0.0001 THEN
      RAISE EXCEPTION 'Saldo utilizável insuficiente para o item %: disponível %, solicitado %',
        v_item_ata.descricao,v_disponivel,v_item.quantidade_solicitada USING ERRCODE = '23514';
    END IF;
  END LOOP;

  FOR v_item IN
    SELECT ip.* FROM public.itens_pedido ip
     WHERE ip.pedido_id=v_pedido.id AND ip.municipio_id=v_municipio_id
     ORDER BY ip.item_ata_id,ip.id
  LOOP
    INSERT INTO public.pedidos_reservas(
      pedido_id,item_pedido_id,item_ata_id,municipio_id,quantidade,valor,status,
      criada_por,unidade_organizacional_id
    ) VALUES (
      v_pedido.id,v_item.id,v_item.item_ata_id,v_municipio_id,
      v_item.quantidade_solicitada,coalesce(v_item.valor_total,0),'ATIVA',
      v_user_id,v_pedido.unidade_organizacional_id
    )
    ON CONFLICT(pedido_id,item_pedido_id) DO UPDATE
      SET quantidade=EXCLUDED.quantidade,valor=EXCLUDED.valor,status='ATIVA',
          liberada_em=NULL,motivo_liberacao=NULL;

    PERFORM app_private.registrar_evento_pedido(
      v_pedido.id,'SALDO_RESERVADO',v_pedido.estado_fluxo,'APROVADO',NULL,
      jsonb_build_object('item_pedido_id',v_item.id,'item_ata_id',v_item.item_ata_id,
        'quantidade',v_item.quantidade_solicitada,'origem','compras_aprovar_pedido')
    );
    v_count:=v_count+1;
    v_total:=v_total+coalesce(v_item.valor_total,0);
  END LOOP;
  IF v_count=0 THEN
    RAISE EXCEPTION 'Pedido % não possui itens para aprovação',p_pedido_id USING ERRCODE = '22023';
  END IF;

  UPDATE public.pedidos
     SET status_aprovacao='APROVADO',aprovado_por=v_user_id,
         data_aprovacao=current_date,status='APROVADO',updated_at=now()
   WHERE id=v_pedido.id AND municipio_id=v_municipio_id;
  RETURN jsonb_build_object(
    'pedido_id',v_pedido.id,'status','APROVADO','estado_fluxo','APROVADO',
    'idempotente',false,'itens_aprovados',v_count,'reservas_ativas',v_count,
    'saldo_consumido',false,'valor_total',v_total
  );
END
$function$;
REVOKE ALL ON FUNCTION public.compras_aprovar_pedido(integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.compras_aprovar_pedido(integer) TO authenticated;
