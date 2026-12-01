begin;

-- A validação já existente de município também protege a situação cadastral.
-- FOR SHARE serializa a inscrição/ativação com alterações cadastrais concorrentes.
create or replace function app_private.bib_validar_pessoa_leitor()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'app_private'
as $function$
declare
  v_situacao_cadastral text;
begin
  select p.situacao_cadastral
    into v_situacao_cadastral
    from public.pessoas p
   where p.id = new.pessoa_id
     and p.municipio_id = app_private.bib_municipality_id(new.municipio_id)
   for share;

  if not found then
    raise exception 'A pessoa selecionada não pertence ao município da Biblioteca.'
      using errcode = '23514';
  end if;

  if new.status = 'ATIVO'
     and v_situacao_cadastral is distinct from 'ativa' then
    raise exception 'Pessoa com situação cadastral incompatível para inscrição ativa na Biblioteca.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

-- Incluir alterações de status no trigger já responsável pelo vínculo municipal.
drop trigger if exists trg_bib_validar_pessoa_leitor on public.bib_leitores;
create trigger trg_bib_validar_pessoa_leitor
before insert or update of pessoa_id, municipio_id, status
on public.bib_leitores
for each row execute function app_private.bib_validar_pessoa_leitor();

-- Empréstimos, itens, devoluções e renovações passam pelas RPCs autorizadas;
-- remover DML direto impede contornar limite, devolução e auditoria.
revoke insert, update, delete on table
  public.bib_emprestimos,
  public.bib_emprestimo_itens
from public, anon, authenticated;

-- As RPCs SECURITY DEFINER continuam operacionais; removem-se as policies
-- amplas de escrita que autorizariam DML caso grants fossem reintroduzidos.
drop policy if exists write_biblioteca_bib_emprestimos
  on public.bib_emprestimos;
drop policy if exists write_biblioteca_bib_emprestimo_itens
  on public.bib_emprestimo_itens;

commit;
