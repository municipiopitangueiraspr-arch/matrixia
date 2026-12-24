# Fase 1.1 | Fundação geoespacial: entrega para revisão e homologação

**Escopo:** adicionar a infraestrutura privada necessária para a validação de geometrias PostGIS, mantendo a cartografia operacional e o DXF original intactos. Esta entrega não publica mapa, não cadastra lotes permanentes, não associa edificações e não cria funcionalidades frontend prematuramente.

Base do trabalho: commit a0f8981000f4339cf43aca9c08d97a1ff585af8e do repositório MatrixIA, pacote experimental Matrixia-Fase-1.1.zip e arquitetura técnica ACS v1.0. A migration proposta conserva o identificador da migration experimental, que ainda não havia sido aplicada no projeto municipal conforme consulta somente leitura de 23/12/2026.

## Decisões e mudanças

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/20261224010533_20261223204621_territorio_postgis.sql` | Ativar PostGIS em `extensions`, ou reutilizá-lo nesse schema. Criar área privada `territorio_previa` com origem, versão de parser, tenant canônico, CRS candidato, contornos brutos, validação, índice GiST, RLS e revogação explícita de acesso de clientes. |
| `scripts/territorio-fase1/extract_dxf.py` | Extração local reprodutível dos dois tipos de contorno do piloto. Preserva arquivo e hash, índice da entidade, handle, vértices/bulge/larguras, atributos e motivo de revisão; não apaga geometria inválida nem converte CRS. |
| `scripts/territorio-fase1/test_extract_dxf.py` | Testes de extração, não sobrescrita, quarentena e preservação de dados. |
| `scripts/territorio-fase1/test-postgis.mjs` | Testa SQL em instância PGlite em memória, sem qualquer URL/credencial Supabase; cenários sintéticos, segurança e carregamento opcional de manifesto DXF real. |
| `supabase/tests/territorio_postgis_fase1.test.sql` | 17 verificações pgTAP para executar numa instância Supabase de homologação com PostGIS real e migrations corretas. Não foi executado no ambiente municipal. |

A chave de tenant é **`public.municipios.id`**, cuja PK e vínculo de referência com `public.municipalities.tenant_municipio_id` foram verificados no banco existente. Não cria outro município nem usa identificador de feição do mapa do Censo como identidade imobiliária. O modelo de staging é privado e aditivo; nenhuma tabela operacional é movida ou editada.

A migration não aceita silenciosamente uma instalação prévia do PostGIS em outro schema: falha em transação sem deslocar extensão e sem criar staging parcial. As entidades de staging vinculam município + SHA-256 + versão do parser e índice no modelspace. Handle é apenas dado de origem; duplicidade é recusada para contornos extraídos. A vista de leitura calcula validade PostGIS e conserva o contorno bruto inválido, sem reparo silencioso. Conceder acesso a essa área dependerá de fase posterior e política explícita.

O extrator é deliberadamente restrito às duas camadas de polilinhas desta cartografia piloto, `Lotes_Urbanos` e `Edificacoes`. Para novos padrões de DXF, o importador futuro terá catálogo de mapeamento por município e versão. HATCH/TEXT não são contados como outra construção. Polilinhas abertas, bulge/arco, coordenadas não finitas, referência 3D não suportada e handles ausentes/duplicados recebem motivo de revisão, não um polígono fabricado. Extensões de origem permanecem no DXF original. Contornos auto-intersectantes estruturalmente extraíveis ficam disponíveis apenas para diagnóstico privado.

O SRID 0 preserva a referência original não confirmada. EPSG:31982 é uma hipótese de teste, não uma certificação. A transformação de teste acontece somente numa cópia em consulta, nunca por UPDATE na geometria original. Não ativar associação cadastral ou publicação até aprovação do datum e das regras de revisão geométrica.

## Reprodução local

Requisitos: Python 3.12 com ezdxf 1.4.5; Node.js (testado 24); npm para dependências exatas da pasta isolada. Não usar `supabase db push` nem executar estes scripts contra um projeto remoto. O carregador de teste só usa PGlite em memória. Não disponibilizar o manifesto bruto em GitHub, nem copiar DXF original ao repositório.

A partir da raiz da MatrixIA:

```bash
cd scripts/territorio-fase1
python -m venv .venv
# Ativar .venv no ambiente local ou usar seu interpretador diretamente.
python -m pip install -r requirements.txt
python -m unittest -v test_extract_dxf.py
npm ci --ignore-scripts
npm test
# Opcional: reproduzir triagem com DXF original, arquivo de saída novo e privado:
python extract_dxf.py "/caminho/privado/Pitangueiras_2026_DXF (1).dxf" \
  --output "/caminho/privado/manifesto-fase1.json" --srid-candidato 31982
npm test -- "/caminho/privado/manifesto-fase1.json"
```

O teste verifica a PK do tenant por fixture, permissões reais dos papéis SQL no banco isolado, validações, idempotência de identidade de importação (duplicata recusada), índices, transformação de cópia e materialização dos contornos. O manifesto original não acompanha este pacote. A comparação do arquivo conhecido por SHA-256 com os resultados prévios do piloto é expectativa de teste, não lógica operacional.

## Evidências de 23/12/2026

- Projeto municipal: PostgreSQL 17.6, PostGIS disponível 3.3.7, não instalado; schema privado não existente. Consulta realizada somente para metadados; nenhuma alteração remota.
- SHA-256 DXF preservado: `7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1`.
- Motor isolado PGlite (PostgreSQL 19, PostGIS 3.7.0 experimental), **não a versão do município**. O teste local confirmou comportamento das entidades/validação; não é homologação de instalação em PostgreSQL 17.6/PostGIS 3.3.7.

| Contornos extraídos | Total | Válidos na origem | Inválidos na origem |
|---|---:|---:|---:|
| Lotes urbanos | 1.567 | 1.567 | 0 |
| Edificações | 2.773 | 2.735 | 38 |
| Total | 4.340 | 4.302 | 38 |

Os 4.340 contornos foram carregados na área privada do banco em memória. Nenhuma quarentena de extração estrutural no arquivo original; as 38 edificações inválidas continuam preservadas, sinalizadas por ST_IsValidReason. A transformação experimental de cópias originalmente válidas produziu 6 lotes e 15 edificações adicionais com invalidez após conversão, reproduzindo o alerta do pacote piloto. Investigar essas geometrias antes da transformação/publicação definitiva; não aplicar reparo automático.

- 3 testes Python executados com sucesso, cobrindo extração, rejeição e preservação.
- **24 verificações PostGIS/PGlite sintéticas** passaram com `npm test` (sem DXF). **27 verificações** passaram com `npm test -- /caminho/privado/manifesto-fase1.json` usando o DXF original de Pitangueiras (hash acima) e a hipótese EPSG:31982. As três verificações condicionais são: (1) reprodução das contagens esperadas do piloto, quando o SHA-256 é o do DXF original; (2) carregamento integral do manifesto preservando SRID 0; (3) transformação experimental de uma cópia quando há SRID candidato. A execução normal de um revisor sem o manifesto privado termina corretamente em `PASS_TOTAL 24`. Outros manifestos podem executar apenas parte das verificações adicionais. Não denominar a ausência do manifesto uma falha; reportar a diferença entre cenários executados e opcionais.
- O teste de extensão em schema incompatível confirmou falha atômica; as tabelas operacionais fictícias sentinela do teste ficaram inalteradas.
- O teste pgTAP não foi executado na versão municipal; a versão exata de PostgreSQL/PostGIS e dependências do schema precisam ser homologadas em instância isolada antes de promover a migration. O repositório não contém necessariamente todo o histórico da base remota; a fixture local não é uma restauração completa daquela base.
- Regressão do repositório (configuração local com URL sintética inválida, sem conexão ao Supabase municipal): 57 arquivos, 443 testes Vitest passaram; `pnpm check` terminou sem erro; `pnpm build:static` gerou o site de teste com sucesso. O build emitiu aviso de chunks grandes, já fora do escopo desta fundação. Não houve deploy.
- Nenhum código de mapa ou interface existente foi modificado. Não há alegação de testes funcionais autenticados em tablet.

## Revisão por agente independente

Pedir ao revisor que trabalhe somente numa cópia isolada e compare o diff com a arquitetura v1.0, sem alterar o Supabase municipal nem abrir uma implantação. Conferir:

1. Segurança e tenant: grants, RLS, view invoker, FK composta e bloqueio aos três papéis de cliente. Incluir tentativa de bypass por IDs de outro município, schemas e consulta ao PostgREST.
2. Compatibilidade: instalar PostgreSQL 17.6 com PostGIS 3.3.7 em homologação, executar o SQL pgTAP, revalidar compatibilidade das funções e versão de extensão, conferir que schema não foi exposto e que nenhuma alteração atingiu mapa/cartografia/usuários operacionais.
3. Cartografia: repetir hash e triagem original; verificar origem desconhecida, validade, transformações e marcação de exceções. Comparar pontos de controle ou metadados originais com ortofoto estadual antes de autorizar publicação definitiva.
4. Regressão: executar testes existentes e pipeline PR; conferir que não há dados DXF, manifestos, credenciais, usuários de teste reais ou binários no diff.
5. Relatar cada divergência, resultado esperado/observado, ambiente e versão, sem modificar contratos ou reparar geometrias por decisão própria.

## Gate de aprovação e recuperação

Esta entrega está pronta para revisão de código e validação em ambiente PostgreSQL/PostGIS compatível. **Não constitui autorização de aplicação no Supabase municipal.** Antes de promover: revisão independente; homologação da versão real em ambiente separado; confirmar backup/restauração e schema/permissões; concordar com CRS provisório/pendências. Uma aprovação de branch não autoriza merge, alteração no Supabase, publicação de mapa ou exclusão de dados. Se a migration falhar, avaliar rollback automático da transação e não reaplicar sem diagnóstico. Nunca executar DROP EXTENSION em produção para reverter uma entrega; a extensão pode vir a ter dependentes. A reversão de área privada exige verificar dependências, preservar evidências e autorização específica.

Próxima fase após gate: **1.2 Cadastro territorial permanente de lotes**, mantendo identidade estável e independente de versões do DXF. A implantação de lote permanente e a publicação de geometrias devem aguardar revisão de datum e critérios de qualidade conforme o roteiro aprovado.

Referências: [Supabase PostGIS](https://supabase.com/docs/guides/database/extensions/postgis), [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [ortofoto estadual de referência](https://paranainterativo.pr.gov.br/interativo2/rest/services/Base_Cartografica/Base_Cartografica_Municipal_Ortofotos/MapServer/155).
