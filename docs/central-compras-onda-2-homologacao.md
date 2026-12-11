# Central de Compras — roteiro de homologação da Onda 2

## Estado

A implementação está no branch local `feat/compras-onda-2`. Typecheck, testes, build estático e checagem de whitespace passaram. As migrations da Onda 2 estão versionadas localmente, mas **não foram aplicadas a nenhum Supabase remoto**.

## Alvo e separação de ambientes

O workflow `.github/workflows/deploy-pages.yml` executa build em `push` para `main` e deploy no site GitHub Pages deste repositório. O `workflow_dispatch` também usa o mesmo destino de Pages; não há atualmente um site de preview separado. Portanto, fazer merge em `main` publica o site público existente, não cria por si só um ambiente isolado de homologação.

O workflow usa as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` do repositório. Antes de publicar, confirmar que a URL configurada é do projeto Supabase de homologação aprovado e que esse projeto recebeu as migrations necessárias. Não inferir o alvo apenas pelo nome do workflow ou pelo estado do branch.

## Sequência recomendada

1. **Confirmar o alvo:** validar com a equipe qual projeto Supabase e qual URL/site serão usados pela homologação. Verificar o ledger remoto de migrations e a configuração das variáveis do Pages, sem expor chaves.
2. **Preparar o banco de teste:** comparar as versões instaladas com as migrations locais. Como o repositório possui lacunas históricas de migrations, não executar um `db push` indiscriminado sem reconciliar o ledger.
3. **Aplicar e validar uma migration por vez no projeto de homologação:**
   - `20261210220000_compras_onda2_staging_listas.sql` — staging, revisão/publicação e listas idempotentes;
   - `20261210221000_compras_saldos_abertura.sql` — saldo de abertura e ajustes;
   - `20261210222000_compras_consumo_reservas_coerentes.sql` — consumo pós-abertura e disponibilidade coerente com reservas.
4. **Verificar no PostgreSQL real:** compilação dos corpos PL/pgSQL, grants/ACLs, RLS e policies de Storage; transação e rollback da criação da lista; repetição com o mesmo request idempotente; upload e confirmação de JSON staged; revisão/publicação; e concorrência entre aprovação, consumo e ajuste.
5. **Usar apenas fixtures sintéticas identificadas como homologação**, depois de autorizado o uso do projeto. Não criar pedidos/consumos históricos para representar o legado. Limpar somente fixtures criadas para esse roteiro, sem tocar em registros operacionais existentes.
6. **Validar a interface:** usar a URL do backend de homologação, percorrer a busca item-first, carrinho multi-Ata, reabertura do recibo, PDFs separados/unificado, staging manual/JSON, revisão/publicação e saldos em viewport estreita.
7. **Publicar o frontend:** após backend e smoke tests aprovados, integrar a branch em `main` conforme o fluxo Git do repositório. O push em `main` inicia o workflow de Pages e publica no site público existente; monitorar o workflow e verificar HTTP 200 da página e dos bundles.
8. **Registrar evidência:** anotar commit, versões de migrations confirmadas, alvo utilizado, run do GitHub Actions e resultados de smoke test. Declarar eventuais cenários não executados, sem marcar homologação integral antes de cobrir a matriz.

## Limites de autorização e segurança

A autorização do usuário para publicar a `main` do Pages não autoriza, por si só, aplicar migrations ao Supabase nem criar registros de teste. A aplicação remota das migrations e qualquer criação de fixtures aguardam autorização explícita para o projeto-alvo. Não publicar o frontend antes de confirmar que as variáveis do Pages apontam para o backend compatível; caso contrário, as novas jornadas podem chamar RPCs ainda inexistentes.

O parser `pglast` usado na validação local verifica a gramática SQL externa, mas não substitui compilação nem execução dos corpos PL/pgSQL. O build local passou com avisos de chunks grandes e imports do jsPDF; esses avisos não bloquearam a validação.
