# Grupo 1 — território operacional, diagnóstico e correções

## Base e escopo

Base de código: 8774a8278c4b44417b8c2f20e82b93ded3add777. Não houve alterações no Supabase ativo, no Pages, no DXF original ou nas migrations históricas. A inspeção agregada remota indicou uma microárea ativa, mas nenhuma publicação da nova cartografia, nenhum lote/edificação permanente, nenhum vínculo territorial canônico e nenhuma lotação ACS vigente. A existência de mapa legado não permite inferir esses dados.

## Como iniciar a operação

1. Entrar como gestor autorizado, em Gestão Territorial/PostGIS. Selecionar o DXF original e o manifesto privado do extrator 1.1.0 (SHA-256 conferido no navegador antes de qualquer importação). O arquivo DXF não é enviado pelo formulário.
2. Importar origem explicitamente; revisar o contorno e abrir versão. Informar EPSG e evidência técnica/documental somente quando confirmados por responsável. Hipótese 31982 não é confirmação.
3. Registrar novas identidades, inclusive seleção em lote de até 100 contornos válidos e previamente conferidos. Quando já existe identidade, usar a opção de vincular identidade existente; nunca criar outra só porque a geometria mudou. Geometrias inválidas devem permanecer na origem e ser excluídas da versão com justificativa, não reparadas silenciosamente.
4. Conferir lote/edificação e vínculos usando candidatos espaciais como auxílio, não como verdade cadastral. Os vínculos continuam revisões explícitas; não há associação automática, ocupação inferida ou cadastro de moradores. Classificar uso/ocupação somente com evidência.
5. Revisar e aprovar versão, publicar com confirmação. Versão anterior arquivada/restaurável. O mapa e o Censo legado continuam independentes.
6. Na organização da Saúde, criar equipe/unidade/microárea e lotação vigente para a conta ACS; conceder as jornadas por Governança. Na retaguarda territorial, escolher lotes permanentes no mapa ou na lista e vincular em lote à microárea (com justificativa e versão esperada por lote). A fronteira é definida pela união dos lotes revisados; nenhuma zona legada será promovida automaticamente. O vínculo de lote é único.
7. ACS consulta apenas a sua microárea autorizada e o mapa corrente. Pesquisa por código, tipo ou endereço cadastrado; filtro de reconhecimento (todos os usos) e das duas etapas cadastrais (não residenciais excluídos dos indicadores de cadastro). Edificações podem ser ocultadas. Localização voluntária é usada só no navegador e não é persistida. Ausência de geometrias não significa imóvel vazio.
8. Selecionar lote e registrar observação guiada: uso observado, divergência e nota opcional sem dados pessoais. Confirmação grava uma revisão imutável e o servidor determina as cores. “Não consegui confirmar” mantém reconhecimento não concluído. A observação não altera a classificação oficial; gestor pode consultar o histórico na retaguarda e fazer revisão cartográfica explícita, quando cabível.

## Contratos incrementais

Migration única 20261225124018_acs_operacional_reconhecimento.sql:
- health_acs_observations e health_acs_save_observation: escopo por sessão, prefeitura, microárea, lotação e versão corrente; permissão de reconhecimento para gravar, reconhecimento ou consulta para ler; chave de operação/revisão esperada, histórico append-only, replay idempotente.
- health_acs_field_map: extensão compatível com endereço cadastral e reconhecimento. Mantém os 22 grants do catálogo, a autorização e as etapas cadastrais já existentes.
- health_acs_admin_map_page e health_acs_review_lots_batch: gestor autorizado, filtros por microárea e endereço, seleção paginada, revisão em transação com controle de conflito e autorização por lote.
- health_acs_admin_observations: leitura de observações da própria prefeitura, sem abrir tabelas privadas via API.
- territorio_admin_registrar_identidades_selecionadas: lote de decisões explicitamente revisadas. Reusa comando existente e suas validações/auditoria, sem alterar geometria nem vincular lote/edificação.

## Evidências locais (primeiro ciclo, antes dos suplementos)

- DXF original autorizado: 6.148.364 bytes; SHA-256 7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1, antes/depois idêntico. Manifesto privado excluído do patch e do ZIP.
- Extrator: 1.567 lotes e 2.773 edificações; SRID 0, hipótese EPSG:31982. 1.567 lotes válidos, 2.735 edificações válidas e 38 inválidas; 987 edificações com mais de uma sobreposição positiva. Não são vínculos ou certificação cadastral.
- Python: 3/3 testes de extração.
- PGlite reconhecimento: 28/28; inclui replay, concorrência, fronteira municipal, gestor versus ACS, consulta somente leitura, projeção de endereço, observação e rollback de atualização em lote. O fixture usa as funções de contexto/território reais e simulador de permissão de jornada; a cadeia de segurança de Governança permanece teste distinto.
- PGlite cartografia: 35/35; cadeia de território com o manifesto privado: 301 verificações passando (já inclui as 35 cartográficas e verificações condicionais). Não somar novamente. PGlite não substitui a homologação municipal PostgreSQL 17.6/PostGIS 3.3.7.
- Vitest: 8/8 (mapa ACS e workspace admin).
- Chromium local, 6/6 cenários em mock estritamente sintético: hash/importação sem gravação prévia, identidades explícitas, revisão/aprovação/publicação, seleção/atribuição da microárea, busca/endereço/observação/cor e ausência de erro de runtime. As capturas mostram somente fixture sintético, não dados municipais.
- Não executado: autenticação real, validação técnica de CRS, importação e publicação efetiva no Supabase, lotação real, testes de campo. Essas atividades cabem à homologação da autoridade municipal, não devem ser simuladas na base ativa.

## Comandos locais

- `python scripts/territorio-fase1/extract_dxf.py CAMINHO_PRIVADO --output NOVO_MANIFESTO_PRIVADO.json --srid-candidato 31982`
- `cd scripts/territorio-fase1 && python -m unittest -v test_extract_dxf.py && node test-cadeia.mjs CAMINHO_MANIFESTO_PRIVADO.json && npm run test:acs-reconhecimento`
- Na raiz: `pnpm exec vitest run client/src/components/CartographyAdminWorkspace.test.tsx client/src/components/acs/AcsRecognitionMap.test.tsx`
- `CHROMIUM_PATH=/caminho/chromium ACS_TERRITORY_SCREENSHOTS=/pasta/evidencias node scripts/territorio-fase1/test-acs-territorio-browser.mjs`

A integração final deve usar main atual, migrations incrementais e testar o fluxo sem excluir dados reais. O sistema oficial municipal permanece separado.

## Complemento de filtros operacionais (§5.4–5.5)

A migration incremental 20261225130339_acs_operacional_mapa_indicadores.sql oferece indicadores efêmeros e sem dados nominais por lote, somente para sessões com acesso ao mapa e à respectiva jornada. Cada grupo é omitido se não autorizado. Consulta paginada por até 100 lotes, com mapa, área e lotação vigentes verificados. Lotes de outra área e contexto obsoleto são rejeitados; moradores transferidos são retirados da projeção corrente. Contatos históricos de outra área/lote não são revelados.

- Atualização cadastral: total de atualizações auditadas e última data, sem validade inventada; azul significa registro existente, não conclusão.
- Visitas: contatos realizados e tentados somente para permissão de histórico; agendamentos e atrasos somente para permissão de agenda (independentes). Verde não é inferido pela seleção do lote.
- Retornos: abertos, atrasados, cumpridos e próximo retorno registrado. Atrasos usam data municipal.
- Acompanhamentos e buscas: tarefas abertas/encerradas e atrasos quando existentes. Encerramento da tarefa de busca não presume resolução da necessidade clínica.
- Busca por pessoa/família é opção online exclusivamente com consulta cadastral e acesso ao mapa, via diretório autorizado; seleciona apenas lote/edificação presentes na microárea carregada. Não mantém cadastro nominal no cache.
- Indicadores são lidos novamente após atualização; respostas antigas não sobrevivem à revogação de grant/contexto, nem são armazenadas na sessão offline. A legenda distingue cinza (sem registro), azul (registro existente), laranja (pendência), vermelho (atraso) e verde (encerramento/cumprimento confirmado). Os filtros das duas etapas cadastrais continuam baseados nos estados calculados no servidor; não mudam por mero clique.

Validação adicional: `node scripts/territorio-fase1/test-acs-mapa-indicadores.mjs`: 12/12 em fixture sintético, incluindo controle de escopo, transferência, revogação e contagens. Vitest mapa e indicadores: 7/7, incluindo corrida de atualização e revogação. Chromium: 10/10 cenários, agora incluindo seleção explícita de uma entre duas edificações (08), etapa1 laranja/etapa2 cinza e mudança para verde apenas após refresh da resposta do servidor (38), filtros por pendência e seleção nominal no lote autorizado. Capturas sintéticas sem dados municipais.

## Complemento §5.1 — logradouros e limites auxiliares

O extrator 1.1.0 mantém integralmente o contrato de contornos de lotes/edificações e adiciona os campos opcionais `auxiliares_versao: "1.0.0"` e `referencias_auxiliares`. Manifestos anteriores continuam utilizáveis. A extração usa o mesmo DXF e confere seu SHA-256 antes/depois, sem alterar a origem. Linhas abertas do sistema viário e meio-fio são traçados no sistema original; MTEXT é rótulo isolado, não atribuído automaticamente a via; contornos de perímetro são traçados fechados, sem converter em polígono legal. Curvas não linearizadas, coordenadas anômalas e outras geometrias não suportadas permanecem para revisão, sem inventar uma prévia.

Na gestão cartográfica: selecione ambos os arquivos, confira o SHA local e revise a prévia auxiliar. Guarde a origem principal se ainda não existir e, separadamente, confirme “Guardar referências auxiliares privadas”. Para uma origem já existente, a importação principal fica desabilitada. Na aba “Referências auxiliares”, escolha a origem, filtre camada/rótulo, selecione o elemento no mapa/lista e faça conferência/sinalização de revisão técnica com justificativa. O preview não é georreferenciado. Nenhuma publicação é criada por essa operação; o CRS continua indeterminado. Não há inferência de nome de rua, endereço, relação com lote, limite legal ou microárea. Essas associações, quando necessárias, exigem validação documental/humana e contrato próprio.

Migration incremental `20261225131806_acs_operacional_referencias_auxiliares_dxf.sql`: armazenamento privado de referências brutas, ligado à importação municipal já existente e seu tamanho/hash, sem acesso direto à tabela. Ingestão atômica com confirmação, validação da geometria de prévia contra os pontos brutos, proibição de índice conflitante com contornos cadastrais e não sobrescrita. Revisões append-only com ator, data, justificativa, decisão e versão esperada/replay idempotente. Não altera o schema/base cartográfica operacional ou contratos de lotes/edificações; não instala novo CRS nem autoriza qualquer nova jornada ACS.

DXF autorizado: 227 referências válidas para prévia bruta (71 traçados e 55 rótulos de Sistema_Viario, 4 contornos Perimetro_Urbano_2025, 97 Meio_Fio); as 4 entidades HATCH de perímetro aparecem no inventário, mas não são geometria repetida. 4.340 contornos cadastrais mantidos. SHA-256 do DXF antes/depois idêntico. Manifesto privado não integra o ZIP. A contagem é inventário de origem, não vias ou limites oficiais.

Validação final das camadas auxiliares: cadeia territorial 298/298 sem manifesto privado e 313/313 com o manifesto atualizado (15 adicionais condicionais; não somar as variantes). 4/4 Python; 46/46 PGlite cartografia sintético (inclui 11 novos cenários), 47/47 com manifesto do DXF privado (inclui as 227 referências em fixture isolado; nenhuma publicação real). Para executar: `node scripts/territorio-fase1/test-admin-cartografia.mjs CAMINHO_MANIFESTO_PRIVADO.json`. Chromium 12/12, incluindo prévia e revisão de rótulo independente. A exigência de ambiente real não foi simulada: não houve importação/publicação no Supabase ativo.
