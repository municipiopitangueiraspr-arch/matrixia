# G03 — origem do banco, inventário e ensaios PostgreSQL 17

## Decisão de homologação

A base GitHub c5d4adceb202c7ec73ef9993edea9a7542dd874e é uma coleção incremental de migrations, não um dump schema-only do sistema legado. G01/G02 foram reaplicadas localmente a partir do ZIP G02, commit local 4ed6d5cbd3c032f30dde64a7d3bac2ac04ad9365. Nenhuma publicação, conexão com Supabase ativo, operação em contas reais, chave de produção ou serviço pago.

**Não reconstruir banco vazio nem declarar homologação real integral com esta coleção sozinha.** É preciso o schema histórico autêntico (sem dados), incluindo trigger institucional Auth, privilégios e RPCs, seguido das migrations incrementais e fixture revisada. Stub de registro de usuário não substitui contrato legado em Supabase.

## Fontes e busca histórica

- Foram verificadas as duas refs remotas já clonadas (origin/main e origin/review/matrixia-postgis-homologacao), suas histórias e checkout local. git rev-list --all --count: 427 commits, incluindo recuperação G02.
- git log --all -i -G'CREATE (OR REPLACE )?FUNCTION.*register_invited_user' --oneline: somente 427a3be (teste de provisionamento) e 4ed6d5c (fixture histórica G01), ambos simulados.
- git log --all -S'register_invited_user': 0b0e33d (Edge legado), 427a3be (integração), 4ed6d5c (fixture).
- supabase/migrations/20261225113739_governanca_provisionamento_atomico.sql, linha 83, chama a função public.municipal_governance_register_invited_user(uuid,text,text,text,text[],text[]). O corpo real não foi localizado. 20261214110000_governance_invite_recovery_and_canonical_audit.sql fornece definição do contrato complementar municipal_governance_register_invited_assignment. 20261225122259_governanca_service_rpc_bindings.sql fornece bridges executáveis, não supre RPC de registro ausente.
- Pesquisa adicional em três ZIPs autorizados da Biblioteca (só arquivos de fonte, sem importar registros):
  - matrixia-main.zip, SHA-256 af2f2e0dcf9f4ff8549ab3c1e9cdbe45a11b9c736b6e98f5ef3248d56367a2d3, 546 entradas, nenhuma definição de register_invited_user nem DDL public.usuarios.
  - MatrixIA-Governanca-Completa-para-Homologacao.zip, SHA-256 aa19a7398494a1a2279951d4f0ae7fb482688918d9bcde70ca763eab6918a9cc, 96 entradas, definições apenas em fixtures/scripts de teste e seu patch.
  - MatrixIA-Governanca-Revisao-Visual-Funcional.zip, SHA-256 8967b7abdb3f1f8d929e1a6790e5f902cbe2c4f6b10793ffb54e42b2429044c9, 72 entradas, definições apenas em fixtures/scripts de teste e seu patch.
- Nenhum CREATE do trigger Auth institucional de cadastro de public.usuarios foi localizado. A existência e o comportamento no ambiente instalado precisam ser atestados por fonte histórica autêntica, não inferidos pelo frontend. Não fabricar definição ausente.

## Inventário e diagnóstico executável

Comando estático (rede desnecessária):

    node scripts/g03/dependencies-inventory.mjs > inventario-candidata.json

Varre somente migrations e chamadas estáticas RPC da jornada, retaguarda e Edge, com arquivo e número de linha. infrastructure-inventory.json é o snapshot durante implementação. Reexecute no candidato final. Código 2 é esperado porque faltam origens históricas explícitas. Ausência de CREATE não equivale a função ausente no banco implantado; presença lexical de CREATE não prova ordem, assinatura ou compatibilidade real. SQL dinâmico e chamadas com nomes calculados exigem revisão manual.

Primeiro bloqueio absoluto: o primeiro DDL de 20261125004000-biblioteca-saas-operacao-legado.sql define bib_bloqueios com default app_private.current_tenant_id() e FK public.bib_leitores. PostgreSQL 17.6 recém-inicializado falha imediatamente: ERROR: schema "app_private" does not exist. Isso precede a Governança.

Dependências legadas sem CREATE declarado:
- Schema app_private; identidade usuarios; vinculos_acesso_municipais; municipal_roles, municipal_org_units, municipal_modules.
- Atribuições: municipal_user_assignments, municipal_assignment_modules, municipal_assignment_scopes, municipal_role_module_restrictions, municipal_user_modules, municipal_user_secretariats, municipal_secretariats.
- Auditoria e convites: municipal_access_audit, municipal_user_invite_requests.
- Biblioteca da primeira migration: bib_leitores, bib_exemplares, bib_configuracoes.
- Funções de tenant: app_private.current_tenant_id(), app_private.current_municipio_id(); validação de papéis/módulos municipal_role_module_compatible(text,text), municipal_governance_validate_assignment(text,text[]); catálogo municipal_governance_list_roles(), municipal_governance_list_org_units(), municipal_governance_save_module(text,text,text,text,text,integer,boolean).
- Registro: municipal_governance_register_invited_user(uuid,text,text,text,text[],text[]).
- Avisos internos municipal_governance_list_internal_notices e municipal_governance_save_internal_notice (retaguarda).
- A própria plataforma Supabase fornece auth.users, auth.sessions, auth.uid(), auth.jwt(), mas não o trigger institucional MatrixIA em auth.users. Confirmar constraints, índices, triggers, RLS, grants, funções de origem, não apenas nomes.

Verificação instalada, opcional e estritamente local:

    node --env-file=/caminho/privado/g02.env scripts/g03/dependencies-inventory.mjs --installed

O comando só executa catálogo read-only, valida PG17 e marcador G02 descartável, sem coletar corpos de funções ou registros. Detector de trigger identifica candidato habilitado em auth.users cuja função mencione usuarios; positivo exige revisão manual. --sql imprime consultas de catálogo sem executá-las. SQL executado em PG17 vazio: 92 consultas do snapshot, sem erro SQL, nenhuma dependência instalada (como esperado).

## Endurecimento dos runners (G03, sem mudar o ZIP histórico G02)

scripts/g02/isolated-preflight.mjs e isolated-api.mjs agora:
- Exigem IP numérico loopback explícito. API/Mailpit precisam ser origens HTTP sem credenciais nem caminhos. SDK e link de convite devem usar a mesma origem local confirmada; redirecionamentos são rejeitados.
- Impedem override dentro da URI libpq (?host, ?hostaddr, ?service etc.), fragmentos, nomes de banco que se tornariam connection strings. psql recebe -h/-p/-U/-d explícitos e senha em ambiente do filho, não argv; PG*, PSQLRC herdados removidos; timeout de conexão e SQL.
- Rejeitam ativação de proxy Node e verificam e-mails exclusivamente .invalid no banco antes de qualquer login; rejeitam contas sem e-mail. A identidade obtida da API deve coincidir com auth.users local antes de operações mutáveis.
- 7/7 testes de política sem rede passaram (scripts/g03/dependencies-guards.test.mjs). A primeira execução revelou que o computador usa --use-env-proxy; foi preservado o bloqueio do runner real. Testes puros injetam execArgv vazio somente em funções sem I/O e incluem contraprova explícita de rejeição da flag. Não removemos proxy do runtime nem fizemos conexão com API.

O runner real G02 preserva os casos anteriores e adiciona opção G03_ACCOUNT_ONLY_REAL=legacy ou g03 em stacks descartáveis distintas. Legacy verifica capacidade indisponível, requisição account-only sem papel/unidade/módulo rejeitada, zero reserva/conta/Auth/mail. G03 verifica payload contraditório negado antes de efeitos; conta-only explícita com um convite, um registro, sem atribuições/secretarias/módulos, auditoria correspondente, primeiro acesso e sessão nova, estado pending-assignment, concessão posterior separada sem nova identidade; ACS sem lotação ainda sem acesso à visita. Esses testes de efeito no backend não substituem G53 de consentimento na interface. Foram validados sintaticamente, não executados em Auth real.

## Infraestrutura gratuita efetivamente testada

Não há CLI Supabase, Docker, Podman, socket Docker, psql ou PostgreSQL de sistema. Obtemos binários públicos nativos sem postinstall:
- @embedded-postgres/linux-x64@17.6.0-beta.15
- SHA-512 Base64 verificado f04/oSB35rc2SB4WbJLvUGeh8eNnnwbsIkLXLf86Bi43vOc7H07Znx1zROwpi08mGkUFmNrpAcXyL4Yu8YRgMw==
- Versão reportada PostgreSQL 17.6. Não equivale à build Supabase 17.6.1.063 nem fornece GoTrue, PostgREST, Mailpit ou baseline histórico.
- Modo servidor não iniciou em duas tentativas: Operation not permitted na criação de socket Unix privado, inclusive após execução aprovada, FATAL e desligamento. Não contornado por TCP ou serviço externo. Resultados em infrastructure-native-concurrency-first-attempt.json e infrastructure-native-concurrency-blocked.json. Assim, G20 com dois backends não executado.

Modo PostgreSQL single-user, sem servidor/socket/TCP, inicializou cluster descartável e executou 10 verificações reais de SQL. Todas passaram (infrastructure-native-single-results.json):
1. Ausência de app_private em banco vazio.
2. Ausência do RPC histórico register_invited_user.
3. Falha do primeiro DDL incremental.
4. Service role sem USAGE no schema privado.
5. RPC de reserva negada a cliente autenticado.
6. RPC de reserva negada ao secretário.
7. Duplicata sequencial do mesmo e-mail rejeitada.
8. Apenas uma reserva persistida.
9. Zero Auth/conta institucional para o e-mail reservado.
10. Zero auditoria de provisionamento.

Para itens 4–10, aplicou-se a fixture G01 explicitamente sintética, migrations reais de primeiro acesso/provisionamento e bridge real de serviço. Identidade e schema Auth da fixture simulados, não instalação municipal. Rejeição sequencial **não** prova concorrência entre transações. Runners eliminam seus clusters descartáveis e não deixam servidor em execução.

### Reprodução do ensaio nativo em Linux x64 (somente isolado)

Instalação fora do projeto, sem alterar lockfile MatrixIA:

    ROOT="$PWD"
    LAB="$(mktemp -d)"
    cd "$LAB"
    npm pack @embedded-postgres/linux-x64@17.6.0-beta.15 --ignore-scripts
    printf 'SHA512='; openssl dgst -sha512 -binary ./*.tgz | openssl base64 -A; echo
    # Compare exatamente ao digest acima antes de extrair.
    tar xzf ./*.tgz
    # Tarball inclui ICU 60.2; reconstrução de symlinks da biblioteca privada:
    (cd package/native/lib; for f in libicu*.so.60.2; do ln -s "$f" "${f%.2}"; done)
    cd "$ROOT"
    G03_NATIVE_CONFIRM=DISPOSABLE_NATIVE_FIXTURE G03_NATIVE_PG_BIN="$LAB/package/native/bin" node scripts/g03/dependencies-native-single.mjs

Runner de concorrência dependencies-native-pg17.mjs para computador com socket Unix privado permitido: instale pg@8.16.3 no LAB com npm install --ignore-scripts --save-exact pg@8.16.3; indique G03_NATIVE_PG_DRIVER="$LAB/node_modules/pg/lib/index.js" além das variáveis acima. O runner comprova dois backends distintos, espera de bloqueio via pg_blocking_pids, erro 23505 e uma reserva. Não passou da inicialização nesta sessão. O binário e as dependências instaladas não compõem o pacote.

## Retomada da homologação Auth real (posterior)

1. Preparar stack local PG17 + GoTrue, PostgREST e Edge server, Mailpit local; verificar comandos CLI da versão com --help. Nenhuma ligação com projeto remoto. 
2. Recuperar somente schema histórico autêntico sem dados. Confirmar trigger e corpo de registro originais; documentar migrations já aplicadas e não repetí-las. Não baixar tabelas municipais.
3. Executar dependencies-inventory em modo --installed antes dos testes (com migrations aplicáveis instaladas). Confirmar assinaturas, RLS, ACL, constraints e comportamento. Não montar stubs de produção para o check passar.
4. Preservar docs/g02/HOMOLOGACAO-REAL-ISOLADA.md e scripts G02. Rodar preflight, isolated-api com marcador, credenciais sintéticas, duas sessões e prazo OTP real. Portal numérico local, jamais Pages. Em computador que permita socket/stack local e esteja sem proxy de ambiente. 
5. Provar G53 legado: autorização parcial não gera reserva/conta/mail/atribuição/auditoria, nem após alterar resumo. G03: opção sem vínculo confirmada gera conta e convite sem concessão; segunda autorização concede atribuição. Usar G03_ACCOUNT_ONLY_REAL=legacy/g03 e teste de navegador account-only-browser, além de homologação funcional do Renan. Não iniciar com o backend antigo e frontend novo sem conferir capacidade. G20 concorrência, G22 expiração, Ana existente, Bia primeiro acesso/login novo e secretário limitado.
6. Nenhuma chamada ao ambiente ativo, nenhuma publicação, nenhuma credencial ou mensagem real.

| Prova | Estado |
|---|---|
| Reconstrução vazia, migrations disponíveis | BLOQUEADA: primeira migration falha em PG17.6; origem histórica ausente |
| SQL nativo sequencial, fixture | 10/10 PASSOU; sem Auth real |
| Guardas de rede/argumentos | 7/7 PASSOU; sem I/O |
| Dois backends nativos G20 | NÃO EXECUTADO: socket proibido |
| G20 full Auth, G22 link real expirado, Ana/Bia/secretário, G53/L08 contrato real | NÃO EXECUTADO: baseline e stack indisponíveis |
| Escrita no ambiente municipal | NENHUMA |

Conclusão: lacuna de infraestrutura reproduzida. Renan realizará homologação funcional depois e Codex revisará contratos instalados antes da publicação. Ausência de baseline não autoriza inventar esquema, nem interrompe as outras entregas G03.
