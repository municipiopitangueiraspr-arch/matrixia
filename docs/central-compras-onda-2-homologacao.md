# Central de Compras — roteiro de homologação da Onda 2

## Estado

A implementação foi integrada em `main` pelo PR #19, commit de merge `12a2d30d6af9d53a673d31ebf522c9f7e612eb59`. As 288 validações locais passaram, o CI do PR `48701375866` concluiu com sucesso e o deploy de Pages `48701574328` também. A página pública e os bundles JS/CSS responderam HTTP 200.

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

## Sequência e estado da homologação

1. **Alvo e ledger (concluído):** projeto `qgkjnzcqjhhqdgxmvtew`, bundle público atual aponta para o mesmo ref, e o ledger confirma as quatro versões listadas acima.
2. **Aplicação (concluída):** migrations aplicadas individualmente pelo MCP Supabase; a quarta foi criada após detectar falta de EXECUTE para `authenticated` em `compras_publicar_ata_importacao(uuid,boolean,jsonb)`.
3. **Pós-check read-only (concluído):** sete RPCs têm EXECUTE para `authenticated` e não para `anon`; `compras_listas_compra` e `compras_lista_pedidos` têm RLS e policies de leitura; trigger `trg_compras_consumo_baixar_saldo_abertura` está habilitado; bucket `compras-documentos` permite `application/json`.
4. **Limites técnicos ainda pendentes:** teste autenticado ponta a ponta de RLS, upload e confirmação de JSON, transação/rollback, idempotência, revisão/publicação e concorrência. `apply_migration` e os pós-checks não certificam esses fluxos. Não usar `db push` indiscriminado, pois o repositório tem lacunas históricas no ledger.
5. **Fixtures:** nenhum registro operacional foi criado. Não criar fixtures, pedidos ou consumos sem autorização específica para dados sintéticos; não fabricar histórico legado.
6. **Publicação do frontend (concluída):** PR #19 foi integrado em `main`; deploy de Pages [48701574328](https://github.com/municipiopitangueiraspr-arch/matrixia/actions/runs/48701574328) concluiu com sucesso. O destino é o site público existente, sem preview isolado.
7. **Smoke test pós-publicação (concluído, somente leitura):** página, JS e CSS responderam HTTP 200. O bundle publicado contém o ref `qgkjnzcqjhhqdgxmvtew` e os marcadores das RPCs da Onda 2. Nenhuma sessão autenticada nem operação que grave dados foi executada.
8. **Evidência registrada:** merge `12a2d30d6af9d53a673d31ebf522c9f7e612eb59`, CI `48701375866`, deploy `48701574328`, versões remotas e resultado HTTP. RLS ponta a ponta, upload, transação, idempotência e concorrência permanecem fora da homologação executada.

## Limites de autorização e segurança

O usuário autorizou explicitamente aplicar as migrations ao backend associado ao site e publicar o frontend no Pages público; essa autorização cobre a atualização do PR e o merge/publicação. Ela não autoriza criar pedidos, consumos ou fixtures operacionais. Nenhum foi criado. A publicação se destina a permitir homologação pela equipe e não deve ser descrita como certificação funcional integral.

O parser `pglast` usado na validação local verifica a gramática SQL externa, mas não substitui compilação nem execução dos corpos PL/pgSQL. O build local passou com avisos de chunks grandes e imports do jsPDF; esses avisos não bloquearam a validação.
