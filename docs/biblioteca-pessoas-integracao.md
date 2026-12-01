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
| `20261201000000` | `supabase/migrations/20261201000000_biblioteca_pessoas_estrutura.sql` | Funções auxiliares (`bib_normalizar_busca`, `bib_municipality_id`, `bib_mascarar_cpf`, `bib_cpf_valido`, `bib_validar_pessoa_leitor`), limpeza das fixtures de leitores, `pessoa_id` com FK/UNIQUE/trigger de município, remoção das colunas pessoais, recriação das views `vw_bib_*` resolvendo o nome via `pessoas` (nome social preferencial) e remoção de `bib_configuracoes_municipais`. |
| `20261201000100` | `supabase/migrations/20261201000100_biblioteca_pessoas_rotinas.sql` | RPCs `SECURITY DEFINER` com checagem explícita de módulo e município, grants apenas para `authenticated`. |

Migrations históricas não foram alteradas; não há backfill, dual-write nem tabelas de compatibilidade.

## RPCs

| RPC | Uso | Regras principais |
| --- | --- | --- |
| `bib_listar_leitores()` | carga da aba Leitores | junta pessoa + identificador CPF e devolve `cpf` já mascarado |
| `bib_buscar_pessoas(p_termo, p_limite, p_offset)` | busca do formulário de leitor e do empréstimo | nome (normalizado) ou 6+ dígitos do CPF (hash); devolve se a pessoa já é leitora, situação, empréstimos ativos, atrasos e bloqueio |
| `bib_criar_pessoa(...)` | cadastro de pessoa inexistente | valida CPF, reaproveita pessoa existente pelo hash e retorna `existente=true` |
| `bib_criar_leitor(...)` | inscrição | valida pessoa ativa, município e unicidade; gera carteirinha quando não informada |
| `bib_registrar_emprestimo(p_leitor_id, p_exemplares[], p_dias)` | empréstimo | leitor ativo, pessoa ativa, bloqueio, atraso, limite, exemplar disponível e reserva de terceiros; atualiza exemplares na mesma transação |
| `bib_registrar_devolucao(p_emprestimo_id, p_itens[])` | devolução total/parcial | baixa itens, recalcula situação do empréstimo e libera exemplares |

## Telas e fluxos alterados (`client/src/components/LibraryManagementModule.tsx`)

- **Carga**: `bib_leitores` deixou de ser lida com `select("*")`; os leitores vêm de `bib_listar_leitores()`.
- **Novo leitor**: o formulário começa pela busca de Pessoas (debounce de 350 ms, páginas de 12, nome ou 6 primeiros dígitos do CPF). É possível selecionar uma pessoa existente ou cadastrar uma nova pessoa (nome completo, nome social, nascimento, sexo, nome da mãe e CPF). A inscrição só é enviada com uma pessoa selecionada; o botão de salvar fica desabilitado sem ela.
- **Editar leitor**: mostra a pessoa vinculada (nome e CPF mascarado) como somente leitura e edita apenas carteirinha, contato, tipo, situação e observações.
- **Empréstimo**: o passo 1 busca no cadastro compartilhado. Pessoas sem inscrição aparecem como “sem inscrição na Biblioteca”; ao selecioná-las, a RPC `bib_criar_leitor` habilita a pessoa como leitora e o fluxo continua. Inscrições inativas exigem regularização prévia. A confirmação chama `bib_registrar_emprestimo`.
- **Devolução**: o fluxo e o botão “Devolver” da lista chamam `bib_registrar_devolucao`.
- **Listagens**: ReadersPanel, Reader360, empréstimos, bloqueios, reservas e relatórios usam `readerName()` a partir dos nomes resolvidos; nenhuma tela lê `nome`/`cpf` de `bib_leitores`.
- **Estilo**: novos componentes `library-person-picker`, `library-person-results`, `library-person-card` e `library-person-new` em `client/src/index.css`.

## Testes

- `pnpm check` (TypeScript) e `pnpm test` (75 testes, incluindo `client/src/lib/libraryReaderForm.test.ts`) passam.
- Testes HTTP com a chave publicável e JWT real de um usuário ADMIN: criar pessoa (CPF `***.***.***-35`), buscar por CPF e por nome, criar inscrição (`LEI-00001`), bloquear duplicidade (`23505`), registrar empréstimo (`EMP-000001`) e devolver 1 item.
- Testes negativos no banco (transação revertida): `anon` recebe `42501` em `bib_buscar_pessoas`, `bib_listar_leitores` e `bib_criar_pessoa`, e não tem grant em `bib_leitores`, `pessoas` ou `pessoa_identificadores`; SOLICITANTE do município vê zero linhas e recebe `42501` nas RPCs; SECRETARIO de outro município não lista leitores e vê zero linhas; nenhuma view `vw_bib_*` expõe `cpf`, `nome_completo` ou `data_nascimento`; `bib_leitores` não tem colunas pessoais.
- Fixture normalizada: o exemplar `TESTE-QA-EXEMPLAR-001` voltou para `DISPONIVEL` (estava `EMPRESTADO` sem empréstimo aberto).

## Operação

- O município precisa existir em `municipios` (slug `pitangueiras-pr`) e em `municipalities` (code `pitangueiras-pr`); sem esse par as RPCs retornam `P0002`.
- Perfis com acesso: `ADMIN` ou `OPERADOR`/`SECRETARIO` vinculados à Secretaria de Cultura (`orgao_id = 13` ou `municipal_user_secretariats.secretariat_id = 'culture'`), sempre com vínculo municipal ativo.
- Dados de QA criados durante a homologação (`qa.biblioteca@pitangueiras.pr.gov.br`, pessoa/inscrição/empréstimo de teste) são removidos ao final da validação.

## Homologação na interface publicada

Validação feita no GitHub Pages (`https://municipiopitangueiraspr-arch.github.io/matrixia/`) com um usuário ADMIN temporário, depois removido:

- login e abertura de Cultura e Turismo → Biblioteca Municipal;
- lista de leitores carregada por `bib_listar_leitores`, com CPF mascarado;
- “Novo leitor”: busca por nome no cadastro compartilhado retornando nome, CPF mascarado, nascimento e inscrição existente; cadastro de pessoa inline e criação da inscrição (`LEI-00002`);
- “Novo empréstimo”: busca de pessoa no fluxo, seleção de exemplar, revisão e confirmação (`EMP-000002`), com atualização imediata da lista;
- “Devolver” na lista de devoluções baixando o empréstimo e liberando o exemplar.

Os dados de QA (pessoas, inscrições, empréstimos, usuário de autenticação e vínculo municipal) foram apagados ao final; o exemplar voltou para `DISPONIVEL` e o banco ficou novamente sem pessoas/leitores/empréstimos.

Publicação final: commit `881ca28b4ab22cb87977063d2dc19e31b87c8ded`, workflow “Deploy MatrixIA to GitHub Pages” concluído com sucesso e HTTP 200 na URL do Pages.
