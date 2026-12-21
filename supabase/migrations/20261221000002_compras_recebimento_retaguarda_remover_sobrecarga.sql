-- A migration canônica de retaguarda já expõe o contrato por recurso
-- (HISTORICO/OCORRENCIAS). Remover a sobrecarga experimental criada durante
-- a atualização do checkout para evitar ambiguidade no PostgREST.
DROP FUNCTION IF EXISTS public.compras_recebimento_retaguarda_pagina(integer, integer, text, date, date, text, text);
