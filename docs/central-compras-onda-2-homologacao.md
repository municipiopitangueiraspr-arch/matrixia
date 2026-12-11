# Central de Compras — roteiro de homologação da Onda 2

## Estado

A implementação está no branch `feat/compras-onda-2`; PR #19 permanece em rascunho. As validações locais anteriores passaram (288 testes em 32 arquivos), e o CI anterior #48699465343 passou; ambos serão repetidos/confirmados após alinhar os nomes das migrations. O Pages público ainda não recebeu esta versão.

As quatro migrations foram aplicadas ao Supabase `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`), identificado pela documentação do repositório como ambiente de teste/homologação e também referenciado pelo bundle atualmente publicado no Pages:

| Versão remota | Migration | Estado |
| --- | --- | --- |
| `20261211024220` | `compras_onda2_staging_listas` | aplicada |
| `20261211024246` | `compras_saldos_abertura` | aplicada |
| `20261211024304` | `compras_consumo_reservas_coerentes` | aplicada |
| `20261211024424` | `compras_onda2_publicacao_ata_acl` | aplicada; correção forward-only de EXECUTE |

O pós-check confirmou EXECUTE para `authenticated` e ausência para `anon` em sete RPCs da Onda 2; RLS e policies de leitura nas duas tabelas de listas; trigger de consumo habilitado; bucket privado com MIME JSON permitido. Nenhum registro operacional ou fixture foi criado.

## Alvo e separação de ambientes

O workflow `.github/workflows/deploy-pages.yml` executa build em `push` para `main` e deploy no site GitHub Pages deste repositório. O `workflow_dispatch` também usa o mesmo destino de Pages; não há atualmente um site de preview separado. Portanto, fazer merge em `main` publica o site público existente, não cria por si só um ambiente isolado de homologação.

O workflow usa `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` do repositório. A API do GitHub retornou 403 ao tentar ler essas variáveis; a evidência disponível é o bundle público atual, que referencia `qgkjnzcqjhhqdgxmvtew`. As migrations foram aplicadas nesse mesmo projeto. Não foi alterada nenhuma chave/configuração do Pages.

## Sequência recomendada

1. **Alvo e ledger (concluído):** projeto `qgkjnzcqjhhqdgxmvtew`, bundle público atual aponta para o mesmo ref, e o ledger confirma as quatro versões listadas acima.
2. **Aplicação (concluída):** migrations aplicadas individualmente pelo MCP Supabase; a quarta foi criada após detectar falta de EXECUTE para `authenticated` em `compras_publicar_ata_importacao(uuid,boolean,jsonb)`.
3. **Pós-check read-only (concluído):** sete RPCs têm EXECUTE para `authenticated` e não para `anon`; `compras_listas_compra` e `compras_lista_pedidos` têm RLS e policies de leitura; trigger `trg_compras_consumo_baixar_saldo_abertura` está habilitado; bucket `compras-documentos` permite `application/json`.
4. **Limites técnicos ainda pendentes:** teste autenticado ponta a ponta de RLS, upload e confirmação de JSON, transação/rollback, idempotência, revisão/publicação e concorrência. `apply_migration` e os pós-checks não certificam esses fluxos. Não usar `db push` indiscriminado, pois o repositório tem lacunas históricas no ledger.
5. **Fixtures:** nenhum registro operacional foi criado. Não criar fixtures, pedidos ou consumos sem autorização específica para dados sintéticos; não fabricar histórico legado.
6. **Publicação do frontend (autorizada e pendente):** atualizar PR #19 com os nomes reconciliados, aguardar CI, retirar do rascunho e integrar em `main`. O push publicará o site público existente usando as variáveis atuais; monitorar o workflow e verificar HTTP 200 da página e dos bundles.
7. **Smoke test pós-publicação:** validar carregamento, Mesa de Trabalho e navegação de leitura, sem gravar registros. Fluxos que gravam aguardam autorização para fixture ou dados de teste dedicados.
8. **Registrar evidência:** commit, versões remotas, alvo utilizado, run de Actions e resultado HTTP; declarar cenários não executados. Não marcar homologação funcional integral antes dos testes autenticados.

## Limites de autorização e segurança

O usuário autorizou explicitamente aplicar as migrations ao backend associado ao site e publicar o frontend no Pages público; essa autorização cobre a atualização do PR e o merge/publicação. Ela não autoriza criar pedidos, consumos ou fixtures operacionais. Nenhum foi criado. A publicação se destina a permitir homologação pela equipe e não deve ser descrita como certificação funcional integral.

O parser `pglast` usado na validação local verifica a gramática SQL externa, mas não substitui compilação nem execução dos corpos PL/pgSQL. O build local passou com avisos de chunks grandes e imports do jsPDF; esses avisos não bloquearam a validação.
