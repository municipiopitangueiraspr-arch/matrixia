-- Correção forward-only: a RPC pública de publicação precisa ser executável
-- por authenticated; os helpers renomeados permanecem privados.
REVOKE ALL ON FUNCTION public.compras_publicar_ata_importacao(uuid,boolean,jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.compras_publicar_ata_importacao(uuid,boolean,jsonb)
  TO authenticated;

DO $assert_publicacao_acl$
BEGIN
  IF NOT has_function_privilege(
      'authenticated',
      'public.compras_publicar_ata_importacao(uuid,boolean,jsonb)',
      'EXECUTE'
     )
     OR has_function_privilege(
      'anon',
      'public.compras_publicar_ata_importacao(uuid,boolean,jsonb)',
      'EXECUTE'
     ) THEN
    RAISE EXCEPTION 'ACL da publicação de Ata incompatível: authenticated deve executar e anon não';
  END IF;
END
$assert_publicacao_acl$;
