# Fase 1.2 | Identidade territorial permanente dos lotes

**Escopo:** reutilizar a identidade estável existente `public.municipal_lots.id`, torná-la explicitamente municipal e manter proveniência do DXF versionado. Esta entrega não cria uma identidade paralela, não publica geometrias, não cadastra edificações e não altera telas ou regras de microárea.

Dependência: Fase 1.1 Revisão 2 homologada e presente no banco/repositório. A versão local da base é `c5bf12d7ef358f02c5b1fe9bbaaa8021522a6ef1`. O commit remoto do agente pode ser diferente; compare conteúdo e histórico da migration, não apenas o hash de commit.

## Contrato e arquitetura

- UUID permanente: `public.municipal_lots.id`. A chave de tenant é `municipio_id`, obrigatória, imutável e referenciada a `public.municipios.id`. Inscrição cadastral única por município (normalização sem distinção de maiúsculas/minúsculas e espaços externos). Não usar número de lote, índice DXF, handle ou coordenada como UUID permanente.
- `territorio_previa.lote_origens`: proveniência privada e versionada, com FK composta do município e UUID e FK composta para o contorno de origem. Uma origem não aponta para dois lotes, nem um lote para dois contornos na mesma versão (novas versões podem preservar o UUID). Registra justificativa, autor DB e data. Origem, contorno referenciado e metadados da importação referenciada não podem ser reescritos ou removidos. Revisões futuras usam nova versão.
- `territorio_previa.registrar_lote_revisado` é uma operação privada do banco, não uma API do aplicativo. Exige decisão explícita `NOVO_LOTE` ou `MESMO_LOTE`, justificativa e, no segundo caso (novo vínculo), UUID/versão esperada. Verifica tenant ativo, classe de origem e validade PostGIS em SRID 0; mantém o mesmo UUID no replay. Usa locks de origem/versão, FKs e uniques. Novo lote é PENDENTE, sem mapa publicado e sem classificação presumida. Não confirma datum nem realiza importação automática. Nenhum script acompanha a migration para povoar a base real.
- `territorio_previa.importacoes_legado_municipios` representa atribuição explícita e revisada de uma importação do mapa anterior a um único município. O mapa legado não possui campo de tenant; não inferir propriedade pelo nome, pelo login, pela condição de mapa corrente nem pela existência de dois municípios. Esta tabela começa vazia; nenhuma atribuição é criada pela migration. Só vincular mapa legado quando a origem municipal for demonstrada. Não alterar mapa publicado existente.
- RLS do cadastro e histórico exige acesso ao tenant atual, além do papel previamente definido. O RPC `public.municipal_lot_registry_save` mantém a assinatura antiga e restringe buscas e gravações ao município autorizado. Guardas preservam imutabilidade do município, não remoção do lote, escopo de mapa e vínculo domiciliar legado. O controle de acesso por microárea para ACS será acrescentado em etapa própria antes de disponibilizar dados ao trabalhador de campo; esta fase não expõe dados de saúde. As tabelas privadas e funções de revisão não estão acessíveis a `anon`, `authenticated` ou `service_role`.
- Manter histórico do cadastro existente. Não substituir ou retropreencher `census_households.municipal_lot_id` automaticamente; dependências de domicílio não mudam.

## Migração e condições de implantação

A migration `20261224010600_territorio_lotes_permanentes.sql` é transacional, exige a Fase 1.1 e verifica se há registros legados em `municipal_lots`. A inspeção de 23/12/2026 encontrou zero lotes e histórico e dois municípios ativos. **Reconfira o estado** antes de promover: se houver lotes legados, a migration falha sem alterações parciais e exige reconciliação territorial de registros; não apague dados nem tente atribuição automática. Se o agente modificar o modelo enquanto esta fase é revisada, interrompa a aplicação até reconciliar os contratos. Verificar versões exatas, owners de tabelas, funções/policies e contexto municipal existente. A guarda permite operação privada pelo proprietário real da tabela em sessão administrativa sem JWT e permite serviço confiável com papel explicitamente confirmado; não entrega autorização a clientes e não usa a chave service_role do navegador.

A migration **não é** uma carga de lotes nem de edificações. O mapa e as entidades DXF na base operacional ficam intactos. A identidade de lote pode ser preparada em ambiente isolado, mas só revisar e registrar proveniências reais por fluxo aprovado. Publicação cartográfica, curadoria de datum e interface virão nas etapas próprias.

## Teste isolado

```bash
cd scripts/territorio-fase1
npm ci --ignore-scripts
npm run test:lotes
# Opcional: use manifesto privado obtido com o extrator da Fase 1.1:
npm run test:lotes -- /caminho/privado/manifesto-fase1.json
```

O teste PGlite usa em memória a migration legada real `20261203103000_municipal_lot_registry.sql`, a migration da Fase 1.1, as mudanças desta fase e fixtures mínimas de papéis/tenants. Não recria integralmente a base Supabase; os helpers da sessão e tabelas legadas dependentes são representados por fixtures. Não conecta ao projeto municipal.

**Resultados verificados localmente, 23/12/2026:**
- `PASS_TOTAL 36` sem manifesto (testes sintéticos): execução sequencial de migrations, isolamento de dois tenants por RPC/RLS e histórico, leitor sem escrita, duplicidade dentro de município, versão otimista, preservação de vínculos de domicílio, exigência de atribuição territorial revisada, bloqueio de três papéis na área privada, revisão explícita, idempotência, origem/geometria/metadados imutáveis, e preflight legado não vazio falhando sem perda de dados.
- `PASS_TOTAL 39` com manifesto privado do DXF original (SHA-256 `7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1`). Três verificações adicionais: registro de 1.567 lotes válidos com UUIDs distintos **apenas em município fictício em banco em memória**; repetição integral da operação mantendo os mesmos UUIDs; todas as 1.567 origens mantiveram SRID 0, estado PENDENTE e nenhuma geometria associada ao mapa legado. Não é validação de campo, aprovação de datum ou carga de dados reais. Não levar o manifesto ao GitHub.
- Regressão: 57 arquivos Vitest / 443 testes passaram; `pnpm check` passou; `pnpm build:static` passou com aviso de chunks grandes (configuração local sintética). Nenhuma alteração de front-end nesta entrega.
- `supabase/tests/territorio_lotes_fase1_2.test.sql`: 19 verificações pgTAP de catálogo fornecidas para homologação no PostgreSQL/PostGIS real; **não executadas localmente nem no Supabase municipal**. Executar também suíte anterior da Fase 1.1.
- Não foi realizado deploy nem aplicação de migration no Supabase remoto. A suíte PGlite não substitui teste da versão real do PostgreSQL/PostGIS e dos helpers RLS do projeto.

## Critérios de aceite e recuperação

1. Fase 1.1 homologada e aplicada; confirmar estado do banco e não reaplicar migration idêntica. Reproduzir tests local, pgTAP e cenários de identidade, escopo e legado no PostgreSQL real isolado com Auth/RLS reais (dois municípios, usuários sintéticos).
2. Nenhum lote legado deve existir sem município revisado no momento de aplicar a migration. Se houver, parar; preservar e planejar uma migração específica.
3. Verificar que o schema privado não aparece no PostgREST, que o RLS bloqueia todo acesso cruzado, que funções SECURITY DEFINER não concedem privilégios implícitos, que leitores não escrevem, e que front-end existente continua íntegro.
4. Conservar DXF real e mapa operacional, nenhuma carga ou confirmação de datum. Dados pessoais, credenciais e manifesto privado ficam fora do patch/ZIP.
5. Após passar os gates, o agente autorizado pode aplicar a migration exata e integrar a main conforme instrução de Renan; nunca aplicar todas as migrations pendentes automaticamente. Conferir backup e recuperação antes de promover. Em falha, confirmar rollback transacional; não apagar lote, extensão, histórico nem forçar restauração destrutiva sem plano revisado. Quando esta fase estiver em uso e houver dados dependentes, não remover coluna/tenant ou proveniência como rollback automático; preferir correção aditiva.

**Próxima fase:** 1.3, identidade e origem de edificações. Cada edificação independente do DXF, relacionamento posterior e revisado com lote. Não inferir domicílio por uma mera construção.
