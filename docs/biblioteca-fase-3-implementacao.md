# Biblioteca Municipal — implementação local da Fase 3

**Data:** 12/12/2026  
**Estado:** implementada localmente no clone público; migration ainda não aplicada remotamente.

## Entregas

- Criado o contrato `bib_salvar_livro`, que cadastra/edita a obra e substitui atomicamente os vínculos de autores e categorias.
- Criados os contratos `bib_salvar_autor`, `bib_salvar_editora`, `bib_salvar_categoria` e `bib_salvar_exemplar`.
- Criado `bib_alterar_status_catalogo` para ativar/inativar livros, autores, editoras, categorias e exemplares.
- Criado `bib_obter_prefixo_storage_biblioteca`; o upload de documentos agora monta o caminho com o prefixo retornado pelo servidor, compatível com as policies do bucket privado.
- As RPCs exigem sessão autenticada e preservam o guard atual da Biblioteca. A verificação granular por tarefa não foi ativada, mantendo o modo provisório definido no plano.
- Revogados `insert`, `update`, `delete` e `truncate` diretos das tabelas de catálogo para `public`, `anon` e `authenticated`; as RPCs `SECURITY DEFINER` permanecem como caminho de escrita.
- O frontend deixou de executar DML direto para as mutações de catálogo e usa `libraryCatalogService.ts` como camada única de chamadas.

## Evidências locais

- `pnpm check`: aprovado.
- `pnpm build:static`: aprovado.
- `pnpm test -- --run`: 36 arquivos e 309 testes aprovados.
- `git diff --check`: aprovado.
- Busca de mutações diretas em `bib_livros`, `bib_autores`, `bib_editoras`, `bib_categorias`, `bib_exemplares`, `bib_livro_autores` e `bib_livro_categorias`: nenhuma ocorrência no frontend alterado.

## Arquivos principais

- `supabase/migrations/20261212150000_biblioteca_fase3_catalogo_rpc.sql`
- `client/src/lib/libraryCatalogService.ts`
- `client/src/components/LibraryManagementModule.tsx`

## Limites e próximos passos

A migration não foi aplicada ao Supabase remoto, nenhum commit foi criado, nenhum push foi feito e a publicação do GitHub Pages não foi alterada. Antes de aplicar a migration, executar a validação SQL no projeto Supabase e homologar os nomes/colunas das tabelas legadas. Depois da aplicação, testar chamadas anônimas, DML direto, duplicidade, referências inválidas, concorrência, Storage e os caminhos de jornada/atalho.

A ativação de enforcement granular por código de tarefa permanece fora desta etapa e depende de autorização explícita posterior.
