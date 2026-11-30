# Homologação ampla — item 13 (linha de base)

**Módulo:** Gestão de Saldos, Pedidos e Entregas
**Repositório:** `municipiopitangueiraspr-arch/matrixia`, branch `main` (clone local em `/tmp/matrixia`)
**Projeto Supabase verificado:** `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`) — `ACTIVE_HEALTHY`
**Escopo desta rodada:** revisão estática, catálogo somente leitura e verificações locais. O usuário confirmou que o projeto Supabase acessível é exclusivamente de teste e autorizou manipulação para homologação; ainda não foi executado DML nesta etapa.

> **Limite de escopo:** o fluxo de aditivos foi removido do frontend da Central e não faz parte desta homologação ampla. O backend (tabelas, dados e RPCs) foi preservado e não foi alterado nesta retirada. A validação funcional de aditivos fica para eventual módulo separado; referências a `ADITIVO` nesta linha de base registram capacidades/contratos documentais do backend, não uma tela ativa da Central.

## 1. Resultado da linha de base

Com dependências instaladas por `pnpm install --frozen-lockfile`, as verificações locais concluíram:

| Verificação | Resultado |
|---|---|
| `pnpm test` | **36 testes passaram**, em 6 arquivos. A suíte existente concentra-se em estados/utilitários, relatórios, PDF, erros de RPC e plataforma/autenticação; não contém testes de integração de RLS, documentos/Storage ou RPCs de compras. |
| `pnpm check` | **Passou** (`tsc --noEmit`). |
| `pnpm build:static` | **Passou**. Vite reportou um chunk de aproximadamente 2,03 MB (minificado), acima do aviso de 500 kB; é alerta de performance, não falha de build. |
| Repositório | `git diff --check` passou e o branch permaneceu sem alterações nesta rodada. |
| Catálogo Supabase da reconciliação | **22/22 triggers** canônicos habilitados e ligados à função `app_private.registrar_auditoria_canonica()`. |
| Ambiente de teste | Há somente o projeto ativo acima; o usuário esclareceu que ele é integralmente de teste, autorizou os testes e informou que a base original da prefeitura está em outro sistema. Não há staging separado. |

As revisões estáticas foram feitas sem executar DML. A autorização recebida permite avançar no projeto atual, mas os testes locais ainda não provam isolamento real por usuário/município, autorização de Storage ou comportamento transacional concorrente.

## 2. Pontos que bloqueiam uma homologação ampla

### 2.1 Storage de documentos — política efetiva mais ampla

O bucket `compras-documentos` é privado. Contudo, o catálogo mostra políticas antigas e novas marcadas como `PERMISSIVE`; no PostgreSQL, políticas permissivas aplicáveis se combinam por `OR`. As políticas legadas `compras_documentos_storage_select`, `..._insert` e `..._delete` verificam bucket e prefixo do município corrente, mas não exigem a associação ao registro de metadados que as políticas `compras_bucket_*` novas verificam. Assim, elas podem ampliar leitura, upload e exclusão dentro do escopo municipal em relação ao contrato mais restrito baseado em metadados.

**Implicação para a homologação:** testar no projeto autorizado, preferindo fixtures descartáveis, usuário sem papel de gestão, objeto sem metadados e objetos de outra entidade/município. Não remover as regras agora: o frontend faz upload antes de registrar metadados, de modo que a remoção isolada pode quebrar o fluxo. É necessário primeiro decidir entre pré-registro/autorização do upload e um endpoint transacional/compensável.

### 2.2 RPC documental

A migration `20261129203000_compras_item13_auditoria_documentos.sql` aceita mais de um tipo de entidade e valida o vínculo municipal da entidade **ATA**; a revisão estática não encontrou verificação equivalente de existência/vínculo para `PEDIDO`, `ENTREGA`, `OCORRENCIA`, `ADITIVO` e `ESTORNO` no corpo dessa função.

**Implicação:** antes de aprovar o contrato, testar IDs inexistentes e IDs pertencentes a outro município para cada tipo aceito. Confirmar também se o objeto existe no bucket e se o tamanho/MIME declarado nos metadados corresponde ao arquivo. Tratar como risco potencial de autorização/consistência até validação ou correção.

### 2.3 Retry e idempotência

Implementado em `20261130093116_compras_item2_auditoria_idempotencia.sql`, aplicada ao projeto de testes e registrada remotamente como versão `20261130093116`: criação/revisão/publicação de importações, recebimento, conciliação e encerramento usam wrappers transacionais com chave UUID escopada por município, usuário e operação. O contrato é devolver exatamente o resultado anterior para a mesma chave/payload e recusar a chave se o payload divergir. No cliente há no máximo uma repetição automática, somente para status HTTP 0/5xx ou falha de transporte reconhecida, e a mesma solicitação conserva a chave enquanto a sessão permanece aberta. Aprovação conserva o tratamento idempotente anterior.

**Implicação:** a inspeção somente de catálogo confirmou wrappers habilitadas para `authenticated`, funções-base sem `EXECUTE` para `authenticated`/`anon`, e nenhuma chamada a RPC operacional. O cliente recebeu teste unitário local do retry. Ainda falta homologar concorrência, timeout pós-commit e comportamento funcional com fixtures descartáveis e sessões autenticadas; esses testes permanecem reservados para a rodada final. Uma nova ação de negócio deve usar nova chave; somente retry da mesma payload reutiliza a anterior.

### 2.4 Máquina de estados e governança de pendências

A revisão estática apontou que a RPC de criação de ocorrência deve ser confrontada com os estados permitidos no backend, não apenas com o bloqueio visual da UI. Também há campos de responsável/prazo/instrução/evidência que a tela examinada não parece preencher no fluxo de pendências. Esses pontos são riscos a verificar contra o contrato completo, não testes aprovados nem afirmações sobre outros caminhos da aplicação.

Revisão de `EM_ANALISE` (30/11/2026): o estado permanece canônico em `estado_fluxo`; a projeção legada esperada é `status=PEDIDO_REALIZADO` e `status_aprovacao=AGUARDANDO_APROVACAO`. Não escrever `EM_ANALISE` em `status_aprovacao`, pois a validação e as RPCs de decisão usam o legado `AGUARDANDO_APROVACAO`. A migration `20261130121500_compras_em_analise_compatibilidade.sql` foi aplicada ao projeto de teste e registrada como `20261130122122`; não cria ação/RPC para entrar no estado. A verificação autenticada continua pendente.

### 2.5 Cobertura de auditoria

Decisão implementada e aplicada em `20261130093116_compras_item2_auditoria_idempotencia.sql`: INSERT e mudanças reais de conteúdo/relacionamentos da staging emitem evento em `auditoria_eventos`; transições que alterem somente `status` continuam em `atas_historico`. Se conteúdo e status mudarem juntos, o evento canônico captura o estado completo e o trigger legado não grava uma segunda entrada. A inspeção do catálogo confirmou os dois triggers canônicos ativos, sem executar INSERT/UPDATE autenticado; a trilha legada continua disponível à consulta existente.

## 3. Matriz de homologação no projeto de teste autorizado

**Pré-condição comum:** usar o projeto confirmado como teste, migrations revisadas em ordem, fixtures descartáveis sempre que possível e identidades de teste de menor privilégio. Para provar isolamento entre municípios, são necessárias duas identidades/escopos municipais distintos; se o ambiente não os tiver, o cenário deve permanecer inconclusivo, não aprovado. Contas pessoais não devem ser usadas como identidades de teste.

| ID | Área/cenário | Resultado esperado | Situação |
|---|---|---|---|
| H13-01 | Leitura por município e papel: município A/B, tenant admin/gestor, usuário sem papel e usuário sem vínculo | Cada sessão vê somente o escopo permitido; cruzamento de município retorna vazio/negação | Parcial: os cinco casos executados (manager A/B, solicitante A, leitor A e sem vínculo) passaram na terceira execução; dois subcasos continuam ignorados por falta de personas (tenant_admin municipal e vinculado sem papel). |
| H13-02 | Escrita direta em `compras_atas_importacoes` por `anon` e `authenticated`; testar INSERT/UPDATE/DELETE/TRUNCATE | Negada; mutações somente pelas RPCs autorizadas | Parcial, não aprovado: seis sondas INSERT/UPDATE/DELETE foram negadas conforme esperado; TRUNCATE permanece TODO para SQL/pgTAP. |
| H13-03 | RPCs de importação com usuário autorizado, papel insuficiente, município divergente e IDs inexistentes | Autorizações consistentes; nenhuma mudança parcial em caso de negação | Passaram os cinco subcasos cobertos na terceira execução com wrappers idempotentes; a homologação ampla do item 13 continua pendente. |
| H13-04 | Duas criações concorrentes da revisão para o mesmo documento e retry após timeout | No máximo uma revisão ativa; retry com mesma chave/payload retorna o ID original; payload diferente com a mesma chave é recusado | Pendente: requer identidade e escrita concorrente controlada; contrato implementado |
| H13-05 | Publicação `VALIDADO`, repetição pós-sucesso, chamada concorrente, item ausente/alterado entre análise e publicação | Atomicidade; estado/itens coerentes; sem publicação ou auditoria duplicada; retry com mesma chave/payload retorna a resposta original | Pendente: requer fixture e escrita controlada; contrato implementado |
| H13-06 | Upload/leitura/download assinado/exclusão: próprio município, outro município, perfil sem gestão, objeto sem metadados e caminho fora do escopo | Bucket permanece privado; decisões de acesso seguem contrato explícito; URL assinada tem duração/expiração verificadas | Pendente: o PDF sintético A existe no Storage, mas ainda não houve teste de acesso, URL assinada ou exclusão. |
| H13-07 | Registro documental para entidades no escopo atual da Central, com ID inexistente/de outro município, path incompatível, MIME inválido e limites de tamanho | Rejeição antes de criar vínculo inválido; sem metadado ou objeto órfão após falha | Pendente: requer fixtures e escrita controlada; `ADITIVO` excluído desta rodada e reservado ao módulo futuro |
| H13-08 | Auditoria canônica em operações controladas e tentativa de UPDATE/DELETE direto nas trilhas; exportação CSV/PDF com retry, falha e leitura | Um evento canônico esperado por operação; trilha append-only não mutável por papéis comuns; insert/edição da staging sem duplicar status-only em `atas_historico`; exportação cria apenas metadados, transita `INICIADA`→`CONCLUIDA`/`FALHOU`, deduplica por `request_id`, bloqueia download se a inicialização falhar e mantém leitura administrativa | Parcial: trigger e decisão de deduplicação implementados; integração/migration de exportação preparada apenas localmente; comportamento DML e exportação autenticada permanecem sem teste |
| H13-09 | Aprovação com saldo suficiente/insuficiente e duas chamadas simultâneas; verificar também a projeção de `EM_ANALISE` | `estado_fluxo=EM_ANALISE` mantém `status=PEDIDO_REALIZADO` e `status_aprovacao=AGUARDANDO_APROVACAO`; decisões continuam pelas RPCs oficiais; reserva só após aprovação; nenhum caminho não autorizado é criado. Se não houver operação autorizada para entrar em `EM_ANALISE`, registrar como não alcançável no fluxo atual, sem inventar transição | Pendente: migration aplicada (`20261130122122`), mas faltam identidades/sessão e pedidos/atas sintéticos; não homologado |
| H13-10 | Recebimento parcial/final e duplo envio idêntico pós-commit | Quantidades limitadas ao pedido; retry com mesma chave/payload devolve a mesma entrega sem criar nova evidência | Pendente: requer fixture e escrita controlada; wrapper implementado |
| H13-11 | Conciliação de consumo repetida/concorrente e encerramento repetido | Soma de consumo limitada; bloqueios e eventos consistentes; retries devolvem IDs/estado anteriores sem novo efeito | Pendente: requer fixture e escrita controlada; wrappers implementados |
| H13-12 | Ocorrência em estados permitidos e proibidos; resolução, pendência bloqueante, responsável/prazo/evidência | Backend recusa transição incompatível; pendência bloqueante impede conciliação/encerramento até resolução válida | Pendente: requer fixture e escrita controlada |
| H13-13 | Saldo armazenado divergente do saldo derivado e ajuste sem papel/justificativa | Divergência visível e inequívoca; ajuste não autorizado é negado e invariantes permanecem | Pendente: requer fixture e escrita controlada |

## 4. Próxima etapa recomendada

1. Usar `qgkjnzcqjhhqdgxmvtew`, autorizado pelo usuário como projeto de teste; começar por identidade, permissões e isolamento em leituras, sem alterar registros preexistentes desnecessariamente.
2. O usuário informou que criará as contas de teste e executará a homologação posteriormente. O fluxo Governança usa convites por e-mail e não aceita senha inicial definida pelo administrador; destinatários definem sua senha pelo link. Nenhum convite foi enviado nesta rodada.
3. Confirmar o mapeamento dos papéis organizacionais para as permissões `tenant_admin`/`compras_manager` e se há dois escopos municipais distintos; não presumir equivalência entre rótulos da UI e roles das RPCs.
4. Revisar e decidir as questões de desenho antes dos testes documentais: política de Storage compatível com upload-antes-registro e validação de pai/tenant por tipo de entidade em `compras_registrar_documento`. Restringir os cenários aos tipos usados pela Central atual; `ADITIVO` fica fora da homologação e será reavaliado para o módulo separado.
5. Executar H13-01 a H13-13 com fixtures sintéticas e registrar evidência, resultado real, versão da migration e critério de aprovação. Testes de concorrência e retry ficam por último, depois de comprovado o isolamento básico.
6. Só então classificar o item 13 como homologado, parcialmente homologado ou bloqueado, corrigir falhas encontradas e repetir regressões.

**Estado ao encerrar esta etapa:** linha de base local aprovada; usuário autorizou o projeto Supabase acessível para testes e informou que criará as contas e executará os testes posteriormente. Os cenários funcionais ainda não foram executados. Login admin validado e sessão encerrada; nenhum convite foi enviado, nenhuma conta foi criada e nenhum dado Supabase foi alterado. O fluxo de convite não permite ao administrador definir senha inicial. Este relatório permanece apenas no clone local e não foi commitado nem enviado ao GitHub.


## 5. Atualização após implementação do item 1 das pendências (30/11/2026)

A migration `20261130011030_compras_documentos_upload_seguro.sql` foi aplicada ao projeto de testes e registrada como `compras_documentos_upload_seguro`. O estado de desenho descrito em H13-06/H13-07 agora está implementado: pré-registro, upload imutável, finalização idempotente, compensação por ID/caminho, validação do vínculo pai/município para ATA/PEDIDO/ENTREGA/OCORRENCIA/ESTORNO, políticas Storage associadas aos metadados e limite de 25 MiB. A aceitação genérica de ADITIVO permanece no backend e fora desta homologação da Central.

A inspeção somente de catálogo confirmou três policies Storage para `compras-documentos` (SELECT disponível, INSERT pendente do próprio autor, DELETE de pendente próprio), ausência das policies legadas inventariadas, bucket ainda privado com MIME inalterado e `file_size_limit=26.214.400`. A tabela `compras_documentos_modulo` continuava vazia e não houve alteração de registros de compras. Nenhum teste autenticado de RLS, upload, URL assinada, compensação ou isolamento municipal foi iniciado; H13-06 e H13-07 seguem pendentes até a rodada final com contas e arquivos de teste. O roteiro anterior de decidir/implementar pré-registro e validação de vínculo está concluído; o próximo passo é executar os cenários já definidos, não reaplicar a migration.


## 6. Atualização de escopo e prontidão — 30/11/2026

Esta atualização prevalece sobre a linha de base e as recomendações anteriores quando houver divergência. Aditivos estão fora do frontend e dos cenários da Central atual; tabelas, dados e RPCs do backend permanecem preservados para eventual módulo separado.

Os itens de implementação 1 e 2 foram concluídos e publicados. A migration `20261130011030_compras_documentos_upload_seguro.sql` foi aplicada ao Supabase de testes; a migration `20261130093116_compras_item2_auditoria_idempotencia.sql` também foi aplicada e registrada como versão `20261130093116`. O frontend correspondente foi publicado pelo commit `1a66c4a`. As verificações locais mais recentes passaram: `pnpm check`, 40 testes, `pnpm build:static` e `git diff --check`.

Implementado no item 1: pré-registro, validação de vínculo e município, upload imutável, finalização, compensação e policies Storage restritas. Implementado no item 2: auditoria canônica de mudanças de conteúdo da staging com distinção de mudanças somente de status, além de seis wrappers idempotentes escopadas por município/usuário/operação e payload. A conferência de catálogo não substitui a execução autenticada.

A homologação H13-01 a H13-13 continua pendente conforme combinado. Não foram iniciados nesta rodada testes autenticados, upload operacional, chamadas de negócio, cenários concorrentes ou timeout pós-commit. A execução funcional deve permanecer para a rodada final e usar identidades e fixtures de teste. Antes dela, ainda é necessário concluir as decisões e implementações pendentes do item 13 e o FAQ/manual operacional conforme o checklist atualizado.

## 7. Atualização após conclusão do FAQ/manual — 30/11/2026

O FAQ/manual foi concluído na Central e em `docs/central-compras-faq-manual-operacional.md`; isso supera a referência à pendência de FAQ no último parágrafo da seção 6. Permanecem como trabalho de implementação/revisão os itens ainda abertos no checklist, e H13-01 a H13-13 seguem reservados para a rodada final. A entrega do manual não altera nem aprova cenários de homologação.

Para a entrega do FAQ/manual, `pnpm check`, os 40 testes automatizados, `pnpm build:static` e `git diff --check` passaram. O build mantém o aviso de chunk acima de 500 kB. Não foram executados testes autenticados, migrations ou alterações no Supabase nesta atualização.


## 8. Preparação local da governança de exportações — 30/11/2026

A integração da Central usa duas RPCs dedicadas (`compras_iniciar_exportacao_auditada` e `compras_finalizar_exportacao_auditada`), sem substituir a RPC administrativa existente. A migration forward `20261130113500_compras_item13_auditoria_exportacoes_governanca.sql` acrescenta `formato`, `finalizado_em`, unicidade parcial por município/usuário/`request_id` e validação no servidor. O código cliente envia somente tipo, formato, período, filtros permitidos, quantidade, correlação e chave; não serializa arquivo, linhas ou valores exportados.

A migration foi aplicada ao Supabase de testes e registrada como versão remota `20261130114827`. A verificação de catálogo confirmou as novas colunas, constraints, índice, grants somente para `authenticated` e policy ADMIN-only com RLS habilitada. O frontend foi publicado pelo commit `b0f8e96`; o workflow [GitHub Pages 46413011799](https://github.com/municipiopitangueiraspr-arch/matrixia/actions/runs/46413011799) concluiu com sucesso. Nenhuma chamada das novas RPCs foi executada sob sessão autenticada e nenhum registro foi escrito. H13-08 permanece parcial e pendente de homologação; H13-01 a H13-13 continuam reservados para a rodada final. Testar que a falha de inicialização bloqueia o download, que falha de finalização deixa uma tentativa reconciliável, que retries com a mesma chave não duplicam registros e que leitura por usuários não ADMIN permanece negada.


## 9. Aplicação de EM_ANALISE e prontidão para homologação — 30/11/2026

A migration `20261130121500_compras_em_analise_compatibilidade.sql` foi aplicada ao projeto de teste `qgkjnzcqjhhqdgxmvtew` e registrada remotamente como `20261130122122`. A verificação pós-aplicação confirmou que o sincronizador projeta `EM_ANALISE` para `PEDIDO_REALIZADO`/`AGUARDANDO_APROVACAO` e que o trigger `pedidos_sincronizar_estado_canonico` permanece instalado. A agregação de `public.pedidos` continua mostrando os mesmos dois registros anteriores; não houve DML nesta aplicação.

O preflight para a rodada autenticada encontrou 1 usuário em `auth.users`, 1 município cadastrado, pedidos em 1 município e 2 pedidos no total. Isso não atende a H13-01 (isolamento entre municípios/papéis) nem fornece identidades suficientes para testar os cenários autorizados/negados, concorrência e Storage. Nenhum teste H13 autenticado, convite de conta ou criação de fixture foi realizado nesta etapa; H13-01 a H13-13 permanecem pendentes até haver identidades de menor privilégio e escopos/fixtures de teste disponíveis. A verificação de catálogo e a aplicação de DDL não são homologação funcional.


## 10. Publicação do frontend da revisão EM_ANALISE — 30/11/2026

O frontend e os documentos relacionados foram enviados a `main` no commit `894078a`. O workflow [GitHub Pages 46418180427](https://github.com/municipiopitangueiraspr-arch/matrixia/actions/runs/46418180427) concluiu com sucesso: build e deploy aprovados. URL publicada: https://municipiopitangueiraspr-arch.github.io/matrixia/.

A publicação não altera o resultado do preflight nem comprova fluxo autenticado. H13-01 a H13-13 seguem pendentes; em particular, H13-09 não foi homologado por inspeção da migration, e a rodada necessita de usuários de teste e escopos/fixtures adicionais. Nenhuma conta ou fixture foi criada nesta etapa.

## 11. Preparação de fixtures sintéticas H13 — 30/11/2026

Por autorização explícita do usuário, foi feito DML mínimo no projeto exclusivamente de teste `qgkjnzcqjhhqdgxmvtew`. O escopo A reutiliza o município existente Pitangueiras (`da7cb43d-e27b-4448-8476-c9fdc0a2e0aa`) e recebeu apenas órgão/unidade organizacional rotulados como sintéticos; foi criado o município B sintético `8deec1bb-bdb0-470a-8f20-a7f7f49c6b92` (`h13-synthetic-b-20261130`). Foram inseridos dois órgãos/unidades por escopo, dois fornecedores, uma ata e um item por município. Os nomes e descrições identificam os registros como `H13 Fixture`/`NÃO REAL`; IDs detalhados estão no manifesto local `/tmp/h13-fixtures-manifest.md`. O primeiro bloco transacional de criação foi revertido integralmente por uma FK de unidade; o bloco corrigido foi concluído, sem duplicar os registros existentes. Nenhum pedido, entrega, documento/objeto Storage ou cenário de negócio foi criado; pedidos existentes permaneceram intactos.

Seis perfis Auth sintéticos foram inseridos para preparar os papéis planejados, mas **não devem ser usados nem distribuídos como credenciais**: o teste de login via endpoint oficial falhou para todas as contas criadas diretamente no catálogo Auth (primeiro com credenciais inválidas; após ajuste isolado do `instance_id`, o endpoint retornou erro interno). A provisão por fluxo Auth suportado ainda precisa ser corrigida e o login repetido com sucesso antes de entregar credenciais. As senhas permanecem fora do repositório, em `/tmp/h13-fixtures-private.json`; o arquivo é privado e não deve ser commitado.

**Limitação de autorização confirmada:** `app_private.current_municipio_id()` deriva o escopo do vínculo municipal ativo; `app_private.has_municipio_role()` deriva papel de `public.usuarios.perfil`, sem consumir `vinculos_acesso_municipais.role`. Além disso, `perfil='ADMIN'` concede privilégio global e não serve para comprovar isolamento por município. Até validar/corrigir esse mapeamento no fluxo, os rótulos `tenant_admin`/`compras_manager`/`leitor` gravados nos vínculos são metadados da fixture, não evidência de que a autorização efetiva esteja aplicada conforme esses nomes.

Nenhum dos cenários H13-01 a H13-13 foi executado. Não houve sessão autenticada bem-sucedida, chamada de RPC operacional, teste de RLS/Storage, teste concorrente ou alteração de saldo. Todos permanecem pendentes e nenhum foi marcado como aprovado.

## 12. Retificação de autenticação e arquivo documental — 30/11/2026

Esta seção retifica apenas o estado das contas descrito na seção 11: após preencher os campos de token Auth vazios, usar emails sintéticos no domínio reservado `example.org` e sincronizar a identidade de email, o endpoint Supabase de password-grant autenticou com sucesso as seis contas planejadas. Os IDs Auth e `public.usuarios.id` constam no manifesto `/tmp/h13-fixtures-manifest.md`; senhas ficam somente em `/tmp/h13-fixtures-private.json`, fora do repositório. O fluxo público de signup estava sob limite de envio de email, então a criação/normalização foi feita por DML restrito às seis linhas sintéticas. Os tokens não foram persistidos; as sete sessões temporárias criadas durante a validação foram revogadas depois da checagem, preservando as contas para futuros logins.

A validação comprova somente que as credenciais autenticam; **não comprova RLS, papel efetivo, isolamento por município/unidade ou qualquer cenário H13**. A ressalva sobre `has_municipio_role()` e o perfil global `ADMIN` permanece. Foi gerado `/tmp/h13-fixtures/h13-documento-sintetico.pdf` (1 página, sem dados reais) para H13-06/H13-07; ele ainda não foi carregado no Storage e nenhum metadado documental foi criado. Nenhum pedido ou outra transação de negócio foi inserido. H13-01 a H13-13 continuam pendentes e nenhum foi aprovado.

## 13. Implementação inicial da suíte de integração H13-01 a H13-03 — 30/11/2026

Foi criada uma suíte Vitest separada em `tests/h13/initial.integration.test.ts`, com helpers em `tests/h13/helpers.ts`, configuração `vitest.h13.config.ts` e comando `pnpm test:h13`. O runner não integra o `pnpm test` padrão, exige `H13_ENABLE_REMOTE_TESTS=1`, valida que a URL corresponde exatamente ao projeto de teste `qgkjnzcqjhhqdgxmvtew`, exige chave `sb_publishable_` e lê as credenciais de `H13_CREDENTIALS_FILE` sem imprimi-las. Sondas de DML/RPC requerem também `H13_ALLOW_MUTATION_PROBES=1`. Não usa `service_role` nem conexão direta ao banco.

A cobertura inicial implementada verifica leituras autenticadas das atas/itens sintéticos A/B para manager A/B, solicitante, leitor e usuário sem vínculo; negação de INSERT/UPDATE/DELETE diretos na staging de importações por `anon` e `authenticated`; e caminhos negativos/validados das RPCs `compras_criar_rascunho_ata_importacao` e `compras_salvar_rascunho_ata_importacao`, com verificação de ausência de gravação parcial. A tentativa de TRUNCATE ficou como TODO explícito para teste SQL/pgTAP, pois não é operação oferecida pelo PostgREST.

Permanecem bloqueados os subcasos que exigem identidade municipal `tenant_admin` (a conta `admin-a` tem perfil global `ADMIN`) e usuário vinculado sem role. O estado do documento e a execução autenticada foram atualizados na seção 14.

Verificações locais: `pnpm check`, 42 testes padrão em 7 arquivos e `git diff --check` passaram. A execução remota e seus resultados estão registrados na seção 14; H13-01 a H13-13 não estão globalmente aprovados.

## 14. Primeira execução autenticada H13-01 a H13-03 — 30/11/2026

**Preflight e fixture:** o projeto `qgkjnzcqjhhqdgxmvtew` foi confirmado `ACTIVE_HEALTHY`; as migrations `20261130011030` (upload documental seguro) e as migrations de importação/auditoria estavam aplicadas. Não havia fixture documental A com o nome reservado. Usando somente a chave publicável e a sessão autenticada `manager-a` (sem `service_role`), o PDF sintético de 40.594 bytes foi pré-registrado para ATA 168, enviado como `application/pdf` ao bucket privado `compras-documentos` e confirmado pela RPC. `H13_DOCUMENT_ID_A=2ab03479-094a-4e94-ad26-1d351d6d986e` foi gravado apenas em `.env.test.local`, ignorado pelo Git; os opt-ins não foram persistidos.

**Comando executado:** `H13_ENABLE_REMOTE_TESTS=1 H13_ALLOW_MUTATION_PROBES=1 pnpm test:h13`. Resultado do Vitest: 1 arquivo falhou; **8 testes passaram, 8 falharam, 2 foram ignorados e 1 ficou TODO (19 no total)**. Os opt-ins foram limitados ao processo do comando.

| Grupo | Evidência observada | Classificação |
|---|---|---|
| H13-01 | `unbound` recebeu arrays vazios, conforme esperado. `manager-a`, `manager-b`, `requester-a` e `reader-a` receberam arrays vazios onde eram esperadas as atas 168/169; os quatro testes falharam. `tenant_admin` municipal e usuário vinculado sem papel foram ignorados por falta de personas adequadas. | Parcial; não aprovado. O resultado não prova isolamento positivo das fixtures. |
| H13-02 | INSERT/UPDATE/DELETE direto falhou com a negação esperada para `anon` e `manager-a` (seis casos). TRUNCATE permaneceu TODO porque o PostgREST não oferece essa operação. | Parcial; seis evidências positivas, cenário completo ainda pendente. |
| H13-03 | A tentativa de `requester-a` foi negada com `42501`, sem gravação parcial. Os quatro testes de manager — documento inexistente, revisão inexistente, uso cruzado por B e criação autorizada por A — receberam `42501` antes dos SQLSTATE/resultado esperados; não são aprovações. | Falhou parcialmente; o gate de papel efetivo impede alcançar as validações de documento e a criação autorizada. |

O comportamento é compatível com a ressalva já documentada: `app_private.has_municipio_role()` deriva papel de `public.usuarios.perfil`, enquanto `compras_manager` está registrado no vínculo municipal. Não foi contornado nem elevado o privilégio. A checagem pós-execução encontrou 1 metadado documental disponível, 1 objeto correspondente no Storage e **0 importações com marcador H13**, portanto nenhuma importação residual foi deixada pela suíte. A fixture documental A permanece intencionalmente disponível para os próximos testes autorizados; H13-06/H13-07 ainda não foram executados.

**Conclusão:** não marcar H13-01, H13-02 ou H13-03 como aprovados integralmente. Os resultados acima são evidência parcial; H13-04 a H13-13 não foram executados e nenhum cenário H13 está globalmente homologado. Nenhum segredo foi exibido ou adicionado ao repositório.

## 15. Segunda execução após ajuste dos managers — 30/11/2026

Os perfis dos managers não foram elevados nem alterados: ambos já tinham `perfil=SECRETARIO`, vínculo municipal ativo `compras_manager` e escopo correto. A causa efetiva da leitura vazia era a ação granular `atas.visualizar` estar desativada e não haver grants para os managers. No projeto de teste, a ação foi habilitada e concedida em escopo municipal somente aos usuários sintéticos 46 (A) e 49 (B); antes da alteração havia zero grants existentes para essa ação. Nenhuma permissão foi concedida a `requester-a` ou `reader-a`.

Também foi corrigida a suíte para chamar `compras_criar_rascunho_ata_importacao_idempotente` e `compras_salvar_rascunho_ata_importacao_idempotente`. As RPCs base estão deliberadamente sem `EXECUTE` para `authenticated` desde a migration `20261130093116`; os wrappers são a superfície autorizada. Os grants das funções não foram ampliados.

**Comando:** `H13_ENABLE_REMOTE_TESTS=1 H13_ALLOW_MUTATION_PROBES=1 pnpm test:h13`. Resultado: **14 passaram, 2 falharam, 2 foram ignorados e 1 ficou TODO (19 no total)**; o processo terminou com exit code 1.

| Grupo | Resultado na segunda execução |
|---|---|
| H13-01 | Passaram manager A, manager B e usuário sem vínculo. Falharam `requester-a` e `reader-a` porque não possuem grant de leitura; os dois subcasos de personas ausentes continuam ignorados. |
| H13-02 | Passaram as seis sondas de negação de INSERT/UPDATE/DELETE direto. TRUNCATE continua TODO. |
| H13-03 | Passaram os cinco subcasos: negação para `requester-a`, validação de documento inexistente, not-found de revisão inexistente, bloqueio cruzado manager B/documento A e criação/cancelamento autenticados por manager A. |

Após a execução, a consulta de consistência encontrou 1 importação sintética com marcador H13 em estado `CANCELADO` e nenhuma importação ativa desse marcador. O documento A e seu objeto continuam disponíveis no bucket. As duas falhas restantes não foram contornadas: os grants municipais para solicitante/leitor ficam pendentes de decisão de produto/escopo, pois não foram incluídos no pedido de correção dos managers. H13-04 a H13-13 continuam sem execução; nenhum cenário H13 está globalmente aprovado.

## 16. Terceira execução após concessão de leitura a requester-a e reader-a — 30/11/2026

Por solicitação explícita, foi concedida a ação granular `atas.visualizar` em escopo municipal A aos usuários sintéticos 47 (`requester-a`) e 48 (`reader-a`). Seus perfis (`SOLICITANTE` e `ESTAGIARIO`) e vínculos (`solicitante` e `leitor`) não foram alterados; não foram concedidas permissões fora do município A nem a outras contas. Manager A/B mantêm os grants mínimos registrados na seção 15.

**Comando:** `H13_ENABLE_REMOTE_TESTS=1 H13_ALLOW_MUTATION_PROBES=1 pnpm test:h13`. Resultado Vitest: **16 passaram, 2 foram ignorados e 1 ficou TODO (19 no total)**; nenhum teste falhou.

| Grupo | Resultado na terceira execução |
|---|---|
| H13-01 | Passaram manager A, manager B, requester-a, reader-a e usuário sem vínculo. Continuam ignorados tenant_admin municipal e usuário vinculado sem papel. |
| H13-02 | Passaram as seis sondas de negação de INSERT/UPDATE/DELETE direto; TRUNCATE permanece TODO. |
| H13-03 | Passaram os cinco subcasos cobertos, incluindo negação de papel, validações de documento/importação, isolamento entre municípios e criação/cancelamento autenticados. |

A verificação pós-execução encontrou **duas importações sintéticas com marcador H13 em estado `CANCELADO` e nenhuma ativa**. O documento A continua disponível no Storage. Os opt-ins foram usados apenas no processo do teste. H13-01 a H13-03 passaram nos subcasos executados, mas H13-02 permanece incompleto pelo TODO de TRUNCATE, duas personas de H13-01 continuam sem fixture adequada, H13-04 a H13-13 não foram executados e o item 13 não está globalmente homologado.

## 17. Suíte de integração H13-04 a H13-13 — execução parcial com fixtures disponíveis (30/11/2026)

Foi implementada `tests/h13/remaining.integration.test.ts`, incluída pelo glob existente em `vitest.h13.config.ts`. As fixtures específicas de negócio são opcionais e carregadas de um caminho privado indicado em `H13_SCENARIO_FIXTURES_FILE`; testes sem a fixture adequada ficam explicitamente ignorados, com a justificativa no nome do caso. Nenhum segredo/arquivo privado foi versionado. As operações de mutação continuam protegidas pelos opt-ins de processo `H13_ENABLE_REMOTE_TESTS=1` e `H13_ALLOW_MUTATION_PROBES=1`; os testes usam sessão autenticada e chave publicável, não `service_role`.

**Execução real:** `H13_ENABLE_REMOTE_TESTS=1 H13_ALLOW_MUTATION_PROBES=1 pnpm test:h13` terminou sem falhas: **24 passaram, 8 ignorados e 1 TODO (33 casos)**. Os 16 casos anteriores de H13-01 a H13-03 repetiram os resultados da seção 16. Na nova faixa, passaram H13-04 (criação concorrente/idempotência, replay e payload divergente), H13-06 (URL assinada válida/expirada e isolamento municipal), H13-07 (registro/cancelamento de metadado e rejeições) e H13-08 (início/retry/finalização de exportação, filtro inválido e escrita direta negada). H13-13 passou somente no invariante negativo: rejeitar saldo negativo sem alterar o item sintético. Esses resultados comprovam apenas os subcasos executados, não a homologação integral de cada cenário.

**Verificação remota pós-execução somente leitura:** após a última execução, foram encontradas sete importações com marcador H13, todas `CANCELADO`, e nenhuma importação ativa. O único metadado documental retornado pela busca foi o documento A `2ab03479-094a-4e94-ad26-1d351d6d986e`, `DISPONIVEL`; o objeto PDF correspondente permanece no bucket privado `compras-documentos`. Foram encontrados dois registros H13-08 de exportação `CONCLUIDA`, formato `CSV` (um por execução ampliada). Não foram apagados nem alterados registros/trilhas na conferência. As importações canceladas e as auditorias de exportação são evidências persistentes intencionais, não resíduos a limpar.

**Casos ainda aguardando fixtures e sem execução funcional:** H13-05 requer uma publicação descartável, irreversível para ATA/itens; H13-09 requer dois pedidos sintéticos concorrentes com disputa de saldo; H13-10 requer pedido/item elegível e ainda não testa o recebimento `FINAL`; H13-11 requer pedido integralmente recebido e não conciliado; H13-12 requer pedido elegível para ocorrência; e o caminho positivo de H13-13 requer item de saldo descartável e restaurável. O cenário H13-11 foi endurecido: a fixture deve declarar `closeAfterConciliation: true` e o teste executa e repete obrigatoriamente o encerramento; fixture que não solicita encerramento não pode passar. Os pedidos/itens necessários não existiam e não foram criados nesta execução. H13-05, H13-09 a H13-12 e o ajuste positivo H13-13 continuam pendentes de fixtures sintéticas dedicadas; H13-10 também precisa de caso FINAL. O TODO restante é a sonda de TRUNCATE de H13-02, fora do PostgREST.

**Conclusão:** a suíte H13-04 a H13-13 está implementada e executada parcialmente com as fixtures existentes; não declarar H13-04 a H13-13 integralmente aprovados nem o item 13 globalmente homologado. Não foram feitas alterações no Supabase nesta conferência e nenhum commit/push foi realizado.

## 18. Correção da RPC de recebimento e resultados direcionados — 30/11/2026

A migration forward local `20261130134600_compras_entrega_alias_ambiguo.sql` foi aplicada ao Supabase de teste `qgkjnzcqjhhqdgxmvtew`. O ledger remoto confirma o nome `compras_entrega_alias_ambiguo` e a versão efetivamente registrada `20261130134713`. A correção qualifica o alias da tabela na agregação final de `compras_registrar_entrega`; não altera assinatura, regras de negócio ou ACL. O arquivo versionado deve usar a versão do ledger remoto para manter a sequência de migrations alinhada.

Depois de concedidos somente ao gerente sintético A os grants adicionais mínimos de recebimento, registro de ocorrência e encerramento, foram executados testes direcionados autenticados: H13-05 passou no caso exercitado após os ajustes; H13-10 passou na chamada oficial de recebimento para os caminhos `PARCIAL` e `FINAL`; H13-11 passou usando o pedido sintético 46, com conciliação e encerramento repetido; H13-12 passou nos casos exercitados de registro/fluxo de ocorrência. H13-10 e H13-11 foram execuções direcionadas, não uma repetição integral da suíte. Esses resultados não ampliam grants a outros usuários/unidades e não constituem aprovação de subcasos não executados.

A rodada integral anterior de H13-01 a H13-13 teve 26 aprovados, 4 falhas, 3 ignorados e 1 TODO. As falhas de H13-05 e H13-12 passaram após os ajustes acima; H13-10 e H13-11 passaram nas execuções direcionadas subsequentes. Não se repetiu cegamente a suíte integral, pois H13-09 e H13-10 persistem estado nos pedidos sintéticos. A execução direcionada de H13-11 também usou o pedido sintético 46; resultados da suíte integral antiga permanecem evidência histórica, não substituem os testes focalizados posteriores.

**Situação consolidada:** há evidência de sucesso nos subcasos executados de H13-05, H13-10, H13-11 e H13-12, mas H13-01 a H13-13 não estão integralmente homologados. Permanecem, entre outros, os subcasos de H13-01 sem personas adequadas, TRUNCATE de H13-02 (TODO), partes de documentos/auditoria, H13-09 e caminhos positivos não executados integralmente. O item 13 não deve ser declarado globalmente aprovado.

**Verificações antes desta publicação:** `pnpm check`, `git diff --check`, validação de sintaxe do provisionador e `pnpm build:static` passaram. O build preserva o aviso já existente de chunk acima de 500 kB. O workflow do Pages será confirmado após o push desta documentação e dos artefatos da suíte; nenhuma nova migration é necessária para esta publicação.


## 19. Ajuste do H13-01 ao modelo de instalação local — 30/11/2026

A matriz funcional atual considera uma instalação por prefeitura, e não um SaaS compartilhado. Por isso, o H13-01 deixa de exigir uma persona separada `tenant_admin`: `admin-a` passa a representar o administrador local da instalação; `manager-a`, `requester-a` e `reader-a` representam os demais perfis vinculados; `unbound` representa uma identidade sem vínculo municipal. A fixture `linked-no-action` é opcional até existir uma conta sintética vinculada à prefeitura A, sem as ações de leitura `atas.visualizar` e `compras.visualizar`. Nenhuma credencial é versionada ou registrada neste documento.

O H13-01 atualizado valida o perfil da própria identidade em `usuarios`, confirma o vínculo próprio ativo em `vinculos_acesso_municipais` e consulta somente a ATA/item sintético da prefeitura A. A prefeitura B permanece apenas nos testes específicos de regressão de escopo H13-03/H13-06; ela não é usada para exigir uma separação de tenants como requisito funcional da instalação local.

**Correção inicial aplicada:** a migration remota `20261130172514_compras_item13_itens_ata_select_acao` substituiu a condição ampla de `itens_ata_select_authenticated` por `has_municipio_access(municipio_id) AND has_current_module_action('atas','visualizar',NULL)`. A policy passou a respeitar a permissão solicitada. Naquele estado inicial, a policy granular combinava `atas.visualizar` ou `compras.visualizar`; a revisão posterior dessa segunda policy está registrada na seção 20.

**Estado desta alteração:** migration aplicada no Supabase de testes e arquivo local alinhado ao ledger remoto; helpers e testes H13-01 ajustados. A verificação de catálogo confirmou ambas as policies e RLS ativa. A validação local anterior teve `pnpm check`, `pnpm test` (42 testes) e `git diff --check` aprovados; não foi executada sessão autenticada H13 após a migration. A persona `linked-no-action` ainda não foi provisionada e a homologação H13-01 continua pendente.

## 20. Separação das autorizações de leitura de itens_ata — 30/11/2026

Na revisão da `itens_ata_granular_select`, identifiquei que a condição anterior (`atas.visualizar OR compras.visualizar`) misturava duas autorizações de módulos distintos e duplicava a regra de Atas já coberta por `itens_ata_select_authenticated`. A policy granular foi alinhada ao módulo Compras: agora exige `has_municipio_access(municipio_id)` **e somente** `has_current_module_action('compras','visualizar',NULL)`. A policy `itens_ata_select_authenticated` continua exigindo `has_municipio_access(municipio_id)` e `atas.visualizar`.

As duas policies são permissivas e o PostgreSQL as combina por `OR`: uma pessoa com vínculo municipal e `atas.visualizar` pode ler itens de ata pela policy de Atas; uma pessoa com vínculo e `compras.visualizar` pode lê-los pela policy de Compras. Não é necessário acumular as duas ações. O acesso à tabela-pai `atas` continua condicionado à policy própria de Atas; por isso, o H13-01 inclui a persona opcional `compras-reader-a`, que deve ler o item sintético da prefeitura A, mas não a ATA, quando possuir somente `compras.visualizar`. `linked-no-action` deve continuar sem leitura de ATA e de itens, sem nenhuma das duas ações.

A migration forward `20261130173241_compras_item13_itens_ata_compras_action` substituiu a condição mista, manteve o escopo municipal e contém assertions de regressão para RLS, para a regra de Compras isolada e para a policy de Atas preservada. Não altera grants nem cria/edita usuários ou vínculos. A matriz H13-01 e o helper de aliases foram atualizados para reconhecer o caso opcional de Compras-only. O catálogo remoto confirmou as duas condições separadas e RLS ativo; `pnpm check`, `pnpm test` (42 testes) e `git diff --check` passaram. A homologação autenticada segue pendente até provisionamento privado das personas opcionais e execução dos testes.
