# Fase 1.8 | Validação territorial integrada

Roteiro executável da cadeia territorial 1.1–1.7 e critérios de homologação do bloco territorial. Os testes locais são realizados somente em banco isolado em memória e configuração front-end sintética. As migrations não foram executadas no Supabase municipal por este agente. Homologação institucional, backup e compatibilidade com schema completo continuam gates de promoção.

## Executar a cadeia

```bash
cd scripts/territorio-fase1
npm ci --ignore-scripts
python -m unittest -v test_extract_dxf.py
npm run test:cadeia
# Opcional: arquivo privado gerado com o DXF original autorizado:
npm run test:cadeia -- /caminho/privado/manifesto-fase1.json
```

O agregador executa oito suítes sequenciais e falha se uma terminar sem PASS_TOTAL ou com erro. A versão opcional só envia o manifesto aos scripts que o aceitam; não publica arquivo, não conecta ao banco municipal, não transfere automaticamente dados. A coordenada de hipótese CRS impressa pelo teste PostGIS é omitida no agregado de evidência. Não guardar manifesto ou DXF no Git.

Na raiz, com configuração sintética (URL não produtiva), execute `pnpm test`, `pnpm check`, `pnpm build:static`. Testes de UI jsdom não são teste autenticado do navegador/tablet real.

## Resultado local verificado

| Suíte | Sintéticos | Com manifesto opcional |
|---|---:|---:|
| Fundação PostGIS | 24 | 27 |
| Identidades de lotes | 36 | 39 |
| Identidades de edificações | 40 | 43 |
| Vínculos lote–edificação | 51 | 54 |
| Classificação e elegibilidade | 46 | 46 |
| Versões e restauração cartográfica | 50 | 50 |
| Administração PostGIS | 32 | 32 |
| Cadeia integrada e paginação | 5 | 7 |
| **Total** | **284** | **298** |

A cadeia sintética (284) e a opcional (298) foram efetivamente executadas. Os 3 testes Python do extrator passaram; a cadeia opcional foi executada com o DXF original autorizado, SHA-256 `7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1`. Os demais scripts que não aceitam manifesto continuam sintéticos, sem inferir classificação de uso. O novo caso integrado carregou **4.340 contornos** pelo contrato de administração em banco fictício (1.567 lotes válidos, 2.735 edifícios válidos, 38 edifícios inválidos preservados), leu 44 páginas sem lacunas ou duplicações e confirmou ausência de IDs permanentes, vínculos, domicílios ou versão publicada gerados pela importação. Tenant diferente e usuário sem perfil gestor não obtiveram os dados. A fixture sintética separada de 251 contornos reproduz paginação. Uma execução PGlite mediu cerca de 419 ms para importação e 1006 ms para leitura das 44 páginas; são tempos locais informativos, não SLA nem teste PostgREST/produção. Os dados originais permaneceram privados.

Na etapa 1.7, foram verificados 58 arquivos/447 Vitest, TypeScript e build. Os 17 pgTAP da 1.1 passaram também na imagem oficial Supabase PostgreSQL 17.6/PostGIS 3.3.7 em fixture descartável (run GitHub Actions 51474229355, conferido por logs). Ele não equivale à homologação da cadeia inteira em schema completo. Os demais pgTAP fornecidos exigem execução real isolada. Não declarar aprovação de produção.

## Matriz dos gates de homologação externa

1. Backup lógico recuperável e privado, testado por restauração em ambiente isolado compatível; não usar runner público para dados reais/credenciais. Free não possui backup automático acessível. Baseline de schema e histórico de migrations reconciliados e revisados; não replay/repair indiscriminado no projeto municipal. A correção histórica recente já foi comprovada, mas não commitada/publicada no banco.
2. Confirmar base remota, dependências anteriores e ausência de modelos paralelos. Aplicar apenas migrations próprias da entrega em sequência e homologar em PostgreSQL 17.6/PostGIS 3.3.7; fixtures reais de helpers Auth/RLS, ao menos dois tenants, gestores e ACS. Executar pgTAP de cada fase e testes comportamentais, incluindo concorrência e rollback. Não promover até os negativos de segurança passarem.
3. Sem dados reais: validar manifesto de tamanho real, limites de request PostgREST, paginação, integridade de origem, índices, estabilidade dos UUID, múltiplas edificações por lote, interseções/ambiguidade, uso explícito, omissões, transformação válida e falha preservando referência anterior. Não confirmar CRS do DXF original sem evidência institucional de metadados/pontos de controle. As sobreposições brutas (987 com múltiplas áreas positivas) exigem revisão, não atribuição em massa.
4. No navegador autenticado e tablet: fluxo de gestão de origem → revisão/identidade → vínculo/uso → CRS documentado → versão → aprovação/publicação privada/rollback, fechamento de confirmação não aceita, ausência de escrita direta de clientes, mapa legado preservado; teste rede instável, limites e tamanho de artefato. Acesso futuro de ACS será por microárea e jornadas, não por tela de gestor. Registrar versões, screenshots sem dados pessoais e resultados de aceitação em ambiente isolado.
5. Validação do fluxo ampliado com unidades, equipes, profissionais, microáreas e Grupos 1–5 será adicionada nas próximas etapas. A conclusão técnica do pacote local não dispensa a homologação independente e a convivência com legado. A exportação e-SUS real não será transmitida nesta entrega.

## Recuperação

Falha de migration ou troca de versão exige interrupção, rollback transacional confirmado, diagnóstico e reteste. Identidades, vínculos e registros históricos não devem ser apagados para reverter. Preferir correção aditiva. Nunca excluir extensão, mapa publicado ou dados por impulso. A publicação do front-end não certifica datum nem realiza publicação do mapa.
