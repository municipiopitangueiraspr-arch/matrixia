-- Forward correction for the canonical/legacy order-state bridge.
-- EM_ANALISE remains canonical; legacy fields preserve the existing pending-approval contract.
-- This does not add an RPC, permission, or new user-facing transition, and performs no DML.
DO $migration_guard$
BEGIN
  IF to_regprocedure('public.compras_sincronizar_estado_canonico_pedido()') IS NULL THEN
    RAISE EXCEPTION 'Required trigger function public.compras_sincronizar_estado_canonico_pedido() is missing';
  END IF;
END;
$migration_guard$;

CREATE OR REPLACE FUNCTION public.compras_sincronizar_estado_canonico_pedido()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
declare v_estado text;
begin
  if tg_op = 'INSERT' then
    if new.status is not null or new.status_aprovacao is not null then
      new.estado_fluxo := public.compras_mapear_estado_pedido(new.status, new.status_aprovacao);
    elsif new.estado_fluxo is null then
      new.estado_fluxo := 'RASCUNHO';
    end if;
  elsif new.estado_fluxo is distinct from old.estado_fluxo then
    case new.estado_fluxo
      when 'RASCUNHO' then new.status := 'RASCUNHO'; new.status_aprovacao := 'RASCUNHO';
      when 'ENVIADO_PARA_ANALISE' then new.status := 'PEDIDO_REALIZADO'; new.status_aprovacao := 'AGUARDANDO_APROVACAO';
      when 'EM_ANALISE' then new.status := 'PEDIDO_REALIZADO'; new.status_aprovacao := 'AGUARDANDO_APROVACAO';
      when 'DEVOLVIDO' then new.status := 'DEVOLVIDO_AJUSTE'; new.status_aprovacao := 'DEVOLVIDO_AJUSTE';
      when 'APROVADO', 'EM_RECEBIMENTO', 'PARCIALMENTE_RECEBIDO', 'COM_DIVERGENCIA', 'RECEBIDO' then new.status := 'APROVADO'; new.status_aprovacao := 'APROVADO';
      when 'ENCERRADO' then new.status := 'ENCERRADO'; new.status_aprovacao := 'ENCERRADO';
      when 'REJEITADO' then new.status := 'REPROVADO'; new.status_aprovacao := 'REPROVADO';
      when 'CANCELADO' then new.status := 'CANCELADO'; new.status_aprovacao := 'CANCELADO';
      else raise exception 'Estado canônico de pedido inválido: %', new.estado_fluxo using errcode = '22023';
    end case;
  elsif new.status is distinct from old.status or new.status_aprovacao is distinct from old.status_aprovacao then
    v_estado := public.compras_mapear_estado_pedido(new.status, new.status_aprovacao);
    new.estado_fluxo := v_estado;
  end if;
  if new.estado_fluxo is distinct from old.estado_fluxo then
    new.versao := greatest(coalesce(old.versao, 0) + 1, coalesce(new.versao, 1));
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
