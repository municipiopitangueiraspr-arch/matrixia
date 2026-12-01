begin;

-- Execute as views com as permissões e policies do chamador, não do proprietário.
alter view public.vw_bib_bloqueios_ativos set (security_invoker = true);
alter view public.vw_bib_circulacao_operacional set (security_invoker = true);
alter view public.vw_bib_circulacao_resumo set (security_invoker = true);
alter view public.vw_bib_emprestimos_detalhados set (security_invoker = true);
alter view public.vw_bib_reservas_operacionais set (security_invoker = true);

-- Remover grants amplos e manter somente leitura para usuários autenticados;
-- a leitura subjacente continua sujeita às policies RLS das tabelas-base.
revoke all privileges on table
  public.vw_bib_bloqueios_ativos,
  public.vw_bib_circulacao_operacional,
  public.vw_bib_circulacao_resumo,
  public.vw_bib_emprestimos_detalhados,
  public.vw_bib_reservas_operacionais
from public, anon, authenticated;

grant select on table
  public.vw_bib_bloqueios_ativos,
  public.vw_bib_circulacao_operacional,
  public.vw_bib_circulacao_resumo,
  public.vw_bib_emprestimos_detalhados,
  public.vw_bib_reservas_operacionais
to authenticated;

-- TRUNCATE ignora RLS: removê-lo das roles usadas pela API nestes objetos.
revoke truncate on table
  public.pessoas,
  public.pessoa_identificadores,
  public.bib_leitores,
  public.bib_emprestimos,
  public.bib_emprestimo_itens,
  public.bib_exemplares,
  public.bib_reservas,
  public.bib_bloqueios
from public, anon, authenticated;

commit;
