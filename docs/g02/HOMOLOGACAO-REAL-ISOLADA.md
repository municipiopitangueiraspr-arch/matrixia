# G02 · Protocolo executável para Supabase/PostgreSQL 17 real (não executado no plantão)

O objetivo é fechar as pendências G20, G22 e os percursos efetivos em ambiente **inteiramente descartável**. O programa `scripts/g02/isolated-api.mjs` usa Supabase Auth, PostgREST/RPC, Edge Functions instaladas e Mailpit reais. Não troca JWT por identidade artificial. A prova de concorrência também usa dois processos psql e dois backends identificados por pg_backend_pid; a prova de link emprega token do e-mail, tempo real e verifyOtp. O código não envia tokens, senhas ou corpo de e-mail ao relatório. O preflight falha antes de qualquer operação mutável se não for loopback/PG17/marcador descartável.

## Bloqueios desta execução
- O computador não dispõe de Docker, Podman, socket Docker, psql ou CLI Supabase. O conector identificou somente o projeto municipal ativo (main), sem branch isolada; outro projeto está inativo e não pertence a esta missão. Apenas metadados foram consultados; não se consultaram nem alteraram tabelas do projeto ativo.
- A main disponível é uma série de migrations incrementais sobre um legado. O CREATE de register_invited_user e parte das tabelas iniciais não estão presentes. **Não** simular a função faltante quando se deseja homologação real. A fixture PGlite G01 faz isso exclusivamente para o laboratório. O Codex deve disponibilizar baseline/schema real sem registros municipais, com triggers, Auth, RLS, grants e funções originais, não restaurar cópia de dados reais.
- Ausência de infraestrutura impede certificar a execução do script por completo aqui. Foram verificadas sintaxe e guardas. A instalação, preparação do schema, seed sintético e resultados reais devem ser confirmados no ambiente isolado antes de qualquer promoção.

## Preparação da stack (somente local)
1. Em cópia descartável, instalar Docker/CLI local e psql 17. Confira `supabase --help`, `supabase start --help` e `supabase functions serve --help`. A stack deve ser PG17. Não usar `--remote`, `link`, `db push` para host nem o projeto municipal.
2. Gere configurações locais (em diretório novo) para PG17, Mailpit e serviço Auth. Exemplo TOML complementar, não substituir `supabase/config.toml` histórico:
```toml
[db]
major_version = 17
[auth]
site_url = "http://127.0.0.1:5173"
additional_redirect_urls = ["http://127.0.0.1:5173"]
[auth.email]
otp_expiry = 60
max_frequency = "1s"
[auth.rate_limit]
email_sent = 100
[mailpit]
enabled = true
port = 54324
```
A grafia/nome da configuração Mailpit depende da versão da CLI; confira `supabase init` da própria versão. Confirme que o SMTP local captura tudo, não envia para fora. Não instale serviço SMTP de terceiros. Consulte [config local](https://supabase.com/docs/guides/local-development/cli/config) e [teste de Auth com Mailpit](https://supabase.com/docs/guides/auth/testing-auth-flows).
3. Instale o baseline **sem dados**, migrations históricas aplicáveis, incluindo a G01 `20261226200142_mia_governance_guarded_review.sql`. G02 não altera migration nem grants. Instale as funções Edge originais `invite-municipal-user` e `governance-first-access` na stack local com JWT. Configure `MUNICIPAL_PORTAL_URL=http://127.0.0.1:5173`; não use o fallback Pages. Verifique o link do e-mail aponta à stack local. Use `supabase functions serve` local e não deploy remoto.
4. Crie somente contas sintéticas (domínios `.invalid`) e o município/estrutura sintética nas telas/API ou seed previamente revisado da stack isolada. Requisitos da fixture: dois administradores SYSTEM_ADMIN ativos no mesmo município; secretário/gestor com escopo de tarefas ACS na unidade sintética; Ana com Auth e primeiro acesso completos, sem atribuição de Governança inicial, **com** lotação profissional ACS válida vinculada à unidade de teste; um vínculo fora do escopo do secretário, para teste negativo; catálogo census ativo com Agendar visita e Cadastro família; estrutura de Saúde (município, estabelecimento, equipe e microárea válidos) no mesmo município e unidade, para lotação de Bia após comprovar bloqueio. Bia não deve existir, nem o endereço exclusivo gerado da execução. O script verifica contas existentes sintéticas, contexto admin, unidade, banco, e usa e-mails únicos por execução. Se o schema real tiver outra restrição de categoria/lotação, ajuste a fixture **sem** atenuar as regras, registre a adaptação. Não modificar RLS ou substituir RPCs.
5. Gere UUID aleatório de laboratório. Atestando que o banco é novo e só tem dados sintéticos, faça **somente nesse banco local** `COMMENT ON DATABASE postgres IS 'G02-SYNTHETIC-UUID-LOCAL';` (substitua UUID pelo valor e use nome real do banco). O script verifica o marcador e a versão antes de tocar na API. Copie `CONFIG-REAL-ISOLADO.env.example` para arquivo privado fora do Git, preencha apenas credenciais locais. Não compartilhe o arquivo preenchido.
6. Instale as dependências do repo e execute:
```bash
node --env-file=/caminho/privado/g02.env scripts/g02/isolated-preflight.mjs
node --env-file=/caminho/privado/g02.env scripts/g02/isolated-api.mjs
```
Um resultado parcial/red não aprova a candidata. O script não limpa contas/históricos, não repete automaticamente efeitos. Em caso de falha, inspecione a fixture; restaure outra cópia descartável, não o projeto ativo. `G02_OTP_WAIT_SECONDS` deve exceder a expiração real configurada. Não simular a expiração com alteração da senha provisória. O endpoint de validação [verifyOtp](https://supabase.com/docs/reference/javascript/auth-verifyotp) usa token hash do link local.
7. Validar também pelo frontend real: `VITE_SUPABASE_URL=http://127.0.0.1:54321 VITE_SUPABASE_PUBLISHABLE_KEY=<chave local> pnpm dev:static --host 127.0.0.1 --port 5173` (verifique a porta efetiva e origine a variável sem persistir chave no Git). Faça login real com admin A/B, Ana e secretário; crie nova Bia sintética, siga o e-mail do Mailpit, primeiro acesso e login fresco; faça a conferência de tarefas e trilha administrativa. Use a interface G02 para demonstrar consentimento parcial, sem marcar a caixa conjunta, cheque que Auth/convites/vínculos/auditoria não se alteraram; só depois marque autorização das duas operações. Não use a prévia PGlite como substituto. Inclua desktop, tablet e celular, captura sem credenciais, arquivo de resultados e divergências.

## Asserções e critérios
A prova ANA usa consulta + wrapper G01 e confere tarefa efetiva/negação da outra, auditoria. G20 executa a função de reserva em transações de dois backends independentes e duas chamadas Edge simultâneas com sessões Auth distintas, exigindo uma única identidade, conta, atribuição, e-mail e evento. G22 convida endereço específico, espera tempo configurado, valida link real sem sessão. BIA abre link real, demonstra primeiro acesso pendente, executa Edge de primeiro acesso, verifica sessão antiga negada e login novo, diagnóstico sem lotação; depois a fixture instala separadamente estrutura profissional sintética e comprova somente visita. SECRETÁRIO consulta escopo, não cria nem lista diretório municipal, revoga atividade de Ana, verifica negação e auditoria e tenta concessão fora da unidade.

Se qualquer etapa estiver bloqueada pela ausência de baseline ou ferramentas, documente NÃO EXECUTADO. A prova não promete 100% real e não autoriza publicação. A validação independente do Codex e autorização de Renan continuam indispensáveis.
