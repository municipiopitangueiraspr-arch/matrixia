-- Onda 4 — divergência de composição física, sempre informativa e não bloqueante.

ALTER TABLE public.pedidos_entregas_itens
  ADD COLUMN IF NOT EXISTS divergencia_composicao text,
  ADD COLUMN IF NOT EXISTS diferenca_equivalencia numeric,
  ADD COLUMN IF NOT EXISTS composicao_aceita boolean;

CREATE OR REPLACE FUNCTION public.compras_classificar_divergencia_composicao()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NEW.quantidade_fisica IS NOT NULL AND NEW.quantidade_equivalente IS NOT NULL THEN
    NEW.diferenca_equivalencia := round(NEW.quantidade_equivalente - NEW.quantidade_fisica, 6);
    NEW.divergencia_composicao := CASE
      WHEN NEW.quantidade_equivalente > NEW.quantidade_fisica + 0.000001 THEN 'ACIMA'
      WHEN NEW.quantidade_equivalente < NEW.quantidade_fisica - 0.000001 THEN 'ABAIXO'
      ELSE 'EXATA'
    END;
    NEW.composicao_aceita := true;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_compras_classificar_divergencia_composicao
  ON public.pedidos_entregas_itens;

CREATE TRIGGER trg_compras_classificar_divergencia_composicao
BEFORE INSERT OR UPDATE OF quantidade_fisica, quantidade_equivalente
ON public.pedidos_entregas_itens
FOR EACH ROW
EXECUTE FUNCTION public.compras_classificar_divergencia_composicao();

COMMENT ON COLUMN public.pedidos_entregas_itens.divergencia_composicao IS 'Classificação informativa da equivalência física: ABAIXO, ACIMA ou EXATA; não bloqueia o recebimento.';
