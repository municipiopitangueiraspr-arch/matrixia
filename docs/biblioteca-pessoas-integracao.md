# Biblioteca Municipal integrada ao cadastro compartilhado de Pessoas

## Objetivo

A Biblioteca deixou de manter uma cópia própria da identidade do leitor. Quem frequenta a Biblioteca é uma **pessoa do cadastro compartilhado** (`public.pessoas`) com uma **inscrição bibliotecária** (`public.bib_leitores`). Nome, CPF, data de nascimento e sexo existem uma única vez, na pessoa; a inscrição guarda apenas o vínculo com a Biblioteca (carteirinha, tipo de leitor, situação, contato e observações).

## Modelo vigente

```
public.pessoas (id uuid, municipio_id -> municipalities)
        │ 1
        │
        │ 0..1   pessoa_id (uuid, NOT NULL, UNIQUE, ON DELETE RESTRICT)
public.bib_leitores (id integer, municipio_id -> municipios)
        │ 1
        ├── public.bib_emprestimos (leitor_id)
        ├── public.bib_reservas (leitor_id)
        └── public.bib_bloqueios (leitor_id)
public.pessoa_identificadores (pessoa_id, tipo='CPF', valor, valor_hash, situacao)
```

- `bib_leitores` não possui mais `nome`, `cpf`, `data_nascimento` nem `sexo`; as constraints `bib_leitores_cpf_key` e `bib_leitores_sexo_check` e os índices `idx_bib_leitores_cpf`/`idx_bib_leitores_nome` foram removidos.
- O CPF permanece somente em `pessoa_identificadores`, com `valor_hash` (SHA-256) para busca e `valor` protegido por RLS. Nenhuma RPC devolve o CPF integral.
- `pessoas.municipio_id` referencia `municipalities(id)` e `bib_*` referencia `municipios(id)`. O vínculo é validado por trigger (`app_private.bib_municipality_id`) que compara o `slug` do município com o `code` canônico — hoje `pitangueiras-pr`.
- A inscrição tem no máximo uma por pessoa (`UNIQUE (pessoa_id)`), e excluir a pessoa é bloqueado enquanto existir inscrição (`ON DELETE RESTRICT`).
- `bib_configuracoes_municipais` foi removida: não tinha consumidores e `bib_configuracoes` (com `municipio_id`) é a fonte canônica.

## Migrations

| Versão | Arquivo | Conteúdo |
| --- | --- | --- |
| `20261201000454` | `supabase/migrations/20261201000454_biblioteca_pessoas_views_drop.sql` | Remoção preparatória das cinco views de circulação antes da recriação no migration seguinte. |
| `20261201000520` | `supabase/migrations/20261201000520_biblioteca_pessoas_estrutura.sql` | Funções auxiliares, limpeza de fixtures da Biblioteca, vínculo obrigatório `pessoa_id`, remoção das colunas pessoais, recriação das views com nome resolvido via `pessoas` e remoção de `bib_configuracoes_municipais`. |
| `20261201000602` | `supabase/migrations/20261201000602_biblioteca_pessoas_rotinas.sql` | RPCs `SECURITY DEFINER` de busca/criação/listagem, inscrição, empréstimo e devolução, com grants para `authenticated`. |
| `20261201005123` | `supabase/migrations/20261201005123_biblioteca_views_security_and_truncate_privileges.sql` | Views com `security_invoker`, ACL somente leitura para `authenticated` e revogação de `TRUNCATE` das roles da API nas tabelas de Pessoas e circulação. |
| `20261201010621` | `supabase/migrations/20261201010621_biblioteca_limite_concorrencia_validacao.sql` | Limite por itens ainda não devolvidos; locks determinísticos por leitor/exemplar; revalidação de município, disponibilidade e reservas; trigger condicional e índice único parcial para exemplar em circulação; validação cadastral nas RPCs. |
| `20261201011116` | `supabase/migrations/20261201011116_biblioteca_circulacao_rpc_only_cadastro_trigger.sql` | Estende a validação trigger de Pessoa/leitor para impedir inscrição ativa incompatível e remove DML direto/policies de escrita dos cabeçalhos e itens; mantém leitura e acesso service-role. |
| `20261201011224` | `supabase/migrations/20261201011224_biblioteca_renovacao_acl_wrapper.sql` | Mantém renovação autenticada pelo wrapper autorizado e remove execução pública/anônima e chamada direta da rotina legada. |
| `20261201013447` | `supabase/migrations/20261201013447_20261201012600_biblioteca_leitores_paginacao_rpc_only.sql` | Introduz listagem paginada, resolução de nomes, detalhe sob demanda e atualização de inscrição por RPC; revoga DML/TRUNCATE direto e remove a policy ampla de escrita. |
| `20261201014338` | `supabase/migrations/20261201014338_20261201014120_biblioteca_guards_municipio_status_leitor_listagem_minima.sql` | Move implementações privilegiadas de criação para `app_private`, expõe wrappers com guarda municipal, minimiza o retorno da listagem e adiciona alteração exclusiva de status. |
| `20261201021546` | `supabase/migrations/20261201021546_biblioteca_corrige_helper_municipalidade_inscricao_leitor.sql` | Corrige `bib_criar_leitor` para chamar `app_private.bib_municipality_id`, o helper privado existente, em vez do nome inexistente em `public`. |
| `20261201022218` | `supabase/migrations/20261201022218_biblioteca_corrige_helper_municipalidade_circulacao.sql` | Corrige `bib_registrar_emprestimo` para qualificar o helper como `app_private.bib_municipality_id`, sem alterar as demais validações de circulação. |

Os SQLs históricos `20261201000454`, `20261201000520`, `20261201000602` e `20261201005123` foram recuperados do ledger e conferidos; os três arquivos forward também correspondem aos statements armazenados no ledger por MD5. A reconciliação do histórico não executou replay, e migrations aplicadas não devem ser reaplicadas. Não houve backfill, dual-write nem criação de tabelas de compatibilidade.

As onze versões listadas acima estão registradas como aplicadas no único projeto Supabase ativo confirmado (`qgkjnzcqjhhqdgxmvtew`, “Inteligência Municipal”); `list_migrations` confirmou que as versões `20261201021546` e `20261201022218` e seus nomes correspondem aos arquivos locais. As duas correções foram aplicadas como migrations forward, sem replay; alteram rotinas e não inserem, removem ou importam dados de negócio.

## RPCs

| RPC | Uso | Regras principais |
| --- | --- | --- |
| `bib_listar_leitores(p_termo, p_status, p_limite, p_offset)` | carga paginada da aba Leitores | até 50 por página; retorna somente ID, nome de exibição, CPF mascarado, carteirinha, tipo, status, telefone, email e total; não retorna situação cadastral, circulação, bloqueios ou limites; CPF só é pesquisável quando informado completo (11 dígitos) |
| `bib_buscar_pessoas(p_termo, p_limite, p_offset)` | busca do formulário de leitor e do empréstimo | nome normalizado ou CPF completo de 11 dígitos (hash); devolve se a pessoa já é leitora, situação, empréstimos ativos, atrasos e bloqueio |
| `bib_resolver_nomes_leitores(p_leitor_ids)` | nomes em empréstimos, reservas e bloqueios | resolve nomes apenas para IDs do município autorizado; lotes limitados |
| `bib_detalhar_leitor(p_leitor_id)` | edição e fluxos que necessitam de dados completos da inscrição | detalhe sob demanda; CPF continua mascarado e escopo municipal é validado |
| `bib_atualizar_leitor(...)` | editar inscrição | mutação autorizada por RPC; reativação exige cadastro da pessoa compatível |
| `bib_alterar_status_leitor(p_leitor_id, p_status)` | ativar, inativar ou suspender uma inscrição | altera somente `status` e `updated_at`, valida perfil, município e situação da pessoa, mantém lock da inscrição e registra auditoria |
| `bib_criar_pessoa(...)` | cadastro de pessoa inexistente | wrapper valida acesso ao município; implementação fica em `app_private`; valida CPF, reaproveita pessoa existente pelo hash e retorna `existente=true` |
| `bib_criar_leitor(...)` | inscrição | wrapper valida acesso ao município; implementação fica em `app_private`; valida pessoa ativa, município e unicidade; gera carteirinha quando não informada |
| `bib_registrar_emprestimo(p_leitor_id, p_exemplares[], p_dias)` | empréstimo | leitor ativo, pessoa ativa, bloqueio, atraso, limite, exemplar disponível e reserva de terceiros; atualiza exemplares na mesma transação |
| `bib_registrar_devolucao(p_emprestimo_id, p_itens[])` | devolução total/parcial | baixa itens, recalcula situação do empréstimo e libera exemplares |

## Telas e fluxos alterados (`client/src/components/LibraryManagementModule.tsx`)

- **Carga**: `bib_leitores` deixou de ser lida com `select("*")`; `ReadersPanel` busca páginas de 25 via `bib_listar_leitores(...)`, com total no servidor. A listagem devolve apenas os campos visíveis na tabela; detalhes são buscados somente ao abrir edição ou fluxo que precise deles.
- **Novo leitor**: o formulário começa pela busca de Pessoas (debounce de 350 ms, páginas de 12, nome ou CPF completo). É possível selecionar uma pessoa existente ou cadastrar uma nova pessoa (nome completo, nome social, nascimento, sexo, nome da mãe e CPF). A inscrição só é enviada com uma pessoa selecionada; o botão de salvar fica desabilitado sem ela.
- **Editar leitor**: mostra a pessoa vinculada (nome e CPF mascarado) como somente leitura e edita apenas carteirinha, contato, tipo, situação e observações.
- **Empréstimo**: o passo 1 busca no cadastro compartilhado. Pessoas sem inscrição aparecem como “sem inscrição na Biblioteca”; ao selecioná-las, a RPC `bib_criar_leitor` habilita a pessoa como leitora e o fluxo continua. Inscrições inativas exigem regularização prévia. A confirmação chama `bib_registrar_emprestimo`.
- **Devolução**: o fluxo e o botão “Devolver” da lista chamam `bib_registrar_devolucao`.
- **Listagens**: ReadersPanel, Reader360, empréstimos, bloqueios, reservas e relatórios usam `bib_resolver_nomes_leitores` a partir dos nomes de `pessoas`; foram removidos fallbacks inventados como “Leitor #...” e “Leitor não identificado”. Nenhuma tela lê `nome`/`cpf` de `bib_leitores`.
- **Gravações**: edição usa `bib_atualizar_leitor`; o toggle usa somente `bib_alterar_status_leitor`, sem reenviar campos obtidos por leitura anterior; cadastro usa `bib_criar_leitor`; circulação usa RPCs autorizadas. Não há caminho de DML direto no frontend para `bib_leitores`, empréstimos, itens, bloqueios ou reservas.
- **Estilo**: novos componentes `library-person-picker`, `library-person-results`, `library-person-card` e `library-person-new` em `client/src/index.css`.

## Testes

- `pnpm check` (TypeScript), `pnpm test` (75 testes em 12 arquivos), `pnpm build:static` e `git diff --check` foram executados novamente após a correção do atalho Atendimento 360° → Novo empréstimo e passaram antes do commit `87ef0fe`. O build mantém aviso de chunk JavaScript de cerca de 2 MB, acima de 500 kB.
- Testes HTTP anteriores com a chave publicável e JWT real de um usuário ADMIN registraram criar pessoa (CPF `***.***.***-35`), buscar por CPF e nome, criar inscrição (`LEI-00001`), rejeitar duplicidade (`23505`), registrar empréstimo (`EMP-000001`) e devolver 1 item. Esses testes são evidência de rodada anterior e não validam a nova migration autenticada.
- Testes negativos anteriores no banco registraram `42501` para `anon` nas RPCs e ausência de grants em tabelas de Pessoas/inscrições/identificadores; SOLICITANTE e SECRETARIO de outro município não listaram leitores. As views `vw_bib_*` não expõem CPF integral, nome completo ou data de nascimento; `bib_leitores` não tem colunas pessoais.
- Após a migration `20261201014338`, o catálogo remoto confirmou RLS ligada, policy ampla de escrita ausente e policy de SELECT autenticado com guardas de município/perfil. Em `bib_leitores`, `authenticated` não tem `INSERT/UPDATE/DELETE/TRUNCATE` e `anon` não tem `SELECT` nem DML. Em `bib_emprestimos` e `bib_emprestimo_itens`, as roles da API não têm DML/TRUNCATE; `anon` mantém o privilégio SQL `SELECT`, mas as policies `*_deny_anon` usam `USING false` e RLS está ativa. As quatro RPCs públicas verificadas (`bib_criar_pessoa`, `bib_criar_leitor`, `bib_listar_leitores` e `bib_alterar_status_leitor`) são executáveis por `authenticated`/`service_role`, não por `anon`. As duas implementações movidas para `app_private` não são executáveis por `anon`, `authenticated` ou `service_role`. Os corpos dos wrappers e das RPCs de listagem/status incluem `has_municipio_access`.
- O retorno remoto de `bib_listar_leitores` foi confirmado com nove colunas: ID, nome de exibição, CPF mascarado, carteirinha, tipo, status, telefone, email e total. `pg_depend` não encontrou dependentes do contrato substituído. Após a validação remota anterior, uma fixture sintética foi criada temporariamente para o E2E desta rodada e removida ao final; o estado pós-limpeza é descrito abaixo.
- Duas consultas de sleep foram executadas por PIDs distintos (`1087059` e `1087060`), mas os intervalos foram sequenciais (a segunda começou após a primeira terminar). O endpoint não disponibilizou sobreposição simultânea; isso não comprova concorrência e não é um teste de disputa de locks da Biblioteca. Teste funcional de concorrência/limite com duas sessões autenticadas e fixtures sintéticas permanece pendente.
- `pnpm test:h13` foi executado nesta rodada e parou no preflight porque `H13_ENABLE_REMOTE_TESTS=1` não está configurado; 31 testes foram ignorados e nenhum chamou o Supabase. Também estavam ausentes `H13_ALLOW_MUTATION_PROBES`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `H13_CREDENTIALS_FILE` e `H13_SCENARIO_FIXTURES_FILE`. As validações funcionais de limite/concorrência/H13 permanecem pendentes; deploy de frontend não é prova desses controles.

## Operação

- O município precisa existir em `municipios` (slug `pitangueiras-pr`) e em `municipalities` (code `pitangueiras-pr`); sem esse par as RPCs retornam `P0002`.
- Perfis com acesso: `ADMIN` ou `OPERADOR`/`SECRETARIO` vinculados à Secretaria de Cultura (`orgao_id = 13` ou `municipal_user_secretariats.secretariat_id = 'culture'`), sempre com vínculo municipal ativo.
- Dados de QA criados em homologações anteriores foram removidos ao final; o estado atual voltou a zero leitores.

## Homologação na interface publicada

Validação de uma rodada anterior feita no GitHub Pages (`https://municipiopitangueiraspr-arch.github.io/matrixia/`) com um usuário ADMIN temporário, depois removido:

- login e abertura de Cultura e Turismo → Biblioteca Municipal;
- lista de leitores carregada por `bib_listar_leitores`, com CPF mascarado;
- “Novo leitor”: busca por nome no cadastro compartilhado retornando nome, CPF mascarado, nascimento e inscrição existente; cadastro de pessoa inline e criação da inscrição (`LEI-00002`);
- “Novo empréstimo”: busca de pessoa no fluxo, seleção de exemplar, revisão e confirmação (`EMP-000002`), com atualização imediata da lista;
- “Devolver” na lista de devoluções baixando o empréstimo e liberando o exemplar.

Os dados de QA daquela rodada (pessoas, inscrições, empréstimos, usuário de autenticação e vínculo municipal) foram apagados ao final; o exemplar voltou para `DISPONIVEL` e o banco ficou novamente sem pessoas/leitores/empréstimos.

Publicação anterior: commit `881ca28b4ab22cb87977063d2dc19e31b87c8ded`, workflow “Deploy MatrixIA to GitHub Pages” concluído com sucesso. Essa publicação não validava as migrations `20261201013447` nem `20261201014338`.

### Verificação após a publicação corrigida

- Commit `87ef0fe463e6cec405e8fe8eafbc4062ff383698` foi enviado a `main`; o workflow “Deploy MatrixIA to GitHub Pages” (`46557644903`) concluiu com sucesso e a URL pública respondeu HTTP 200.
- Login administrativo repetido após o deploy; o painel da Biblioteca carregou (1 livro ativo, 0 leitores ativos, 1 exemplar disponível e 0 em atraso) e a aba Leitores retornou “Nenhum leitor cadastrado”, sem erro de RPC. Nenhum registro foi criado ou alterado; a sessão foi encerrada ao final.
- O bundle servido contém a chamada `bib_detalhar_leitor` e a indicação de carregamento do resumo introduzidas para o atalho Atendimento 360° → Novo empréstimo. Como a base continua sem leitores, esse atalho não pôde ser exercitado ponta a ponta; nenhum fixture sintético foi criado nesta validação.
- A publicação e a leitura confirmam apenas o comportamento da interface publicada. Não comprovam concorrência funcional, testes H13 ou homologação completa das migrations no banco.

### Validação ponta a ponta e limpeza (01/12/2026)

- A inscrição e o empréstimo inicialmente falharam com `SQLSTATE 42883`: as implementações chamavam `public.bib_municipality_id`, inexistente; o helper válido é `app_private.bib_municipality_id`. As migrations forward `20261201021546` (inscrição) e `20261201022218` (circulação) corrigiram a qualificação. O histórico remoto confirmou ambas aplicadas; migrations antigas não foram reaplicadas.
- No GitHub Pages, foi criada uma Pessoa de QA sintética sem CPF ou contato real e sua inscrição (`LEI-00001`). O Atendimento 360° mostrou inicialmente 0 em circulação, 0 em atraso, 0 reservas e 0 bloqueios; a interface então registrou `EMP-000001` para o exemplar de QA. A devolução pela interface informou “1 item(ns) devolvido(s) com sucesso”.
- O banco confirmou o empréstimo como `DEVOLVIDO`, item em estado `BOM`, sem atraso, e exemplar de QA novamente `DISPONIVEL`. O Atendimento 360° pós-devolução mostrou 0 em circulação/atraso/reservas/bloqueios, `EMP-000001` como devolvido e a devolução recente no histórico.
- A limpeza removeu somente a Pessoa, a inscrição, o cabeçalho/item do empréstimo e `bib_auditoria` IDs 18–20 desta rodada. Verificações pós-limpeza retornaram zero para esses registros; o exemplar foi preservado disponível. A auditoria preexistente ID 14, relativa a outra Pessoa/leitor, foi preservada. As referências nas tabelas de outros módulos verificadas estavam zeradas; `auditoria_eventos` não apresentou referência ao UUID sintético no escopo consultado. A sessão autenticada foi encerrada.
- Validações locais desta rodada: `pnpm check` passou; `pnpm test` passou (75 testes em 12 arquivos); `pnpm build:static` passou com aviso do chunk principal de 2.087 kB (>500 kB); `git diff --check` passou. `pnpm test:h13` foi executado, mas o preflight bloqueou antes de qualquer chamada Supabase porque `H13_ENABLE_REMOTE_TESTS` estava ausente; 31 testes foram ignorados. Isso não substitui a homologação autenticada de limites/concorrência com duas sessões simultâneas nem a suíte H13.
