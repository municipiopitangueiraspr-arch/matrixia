# MatrixIA · G02: Governança guiada pela MIA

Base remota conhecida: main `c5d4adceb202c7ec73ef9993edea9a7542dd874e`. G01 B.1 preservada exatamente; G02 e suas candidatas são experimentais e **não foram publicadas**. A prévia usa dados sintéticos, PGlite, transportes Auth/e-mail fictícios. Não confundir com Supabase PostgreSQL17 e Auth real.

## Integração local
O pacote contém patch cumulativo a partir da main acima e patch incremental a partir da cópia G01 B.1 (isto é, main + G01.patch exato). Escolha apenas uma das duas rotas. Preserve alterações posteriores, não aplique dois patches cumulativos. A migration incremental G01 já consta no cumulativo; **G02 não precisa de migration nova**: o contrato de convite e atribuição conjunta continua o existente. Não alterar migrations históricas nem RLS/ACL/Edge. Os arquivos completos novos/alterados também estão no ZIP.

```bash
git apply --check G02-cumulativo.patch
git apply G02-cumulativo.patch
pnpm install --frozen-lockfile --ignore-scripts
(cd scripts/territorio-fase1 && npm ci --ignore-scripts)
node scripts/g01/preview.mjs
```
O comando abre uma prévia local com seletor de atores e aviso de simulação. Não use a URL do Pages. Sem sessão real, e-mail externo ou gasto. Exercite Ana (homônimas), Bia (conta inicialmente ausente) e secretário. Para Bia, a revisão mostra claramente **dois efeitos**; caixa de consentimento conjunta vinculada ao hash lógico da revisão, desmarcada por padrão. A ordem "autorizo só o convite" cancela a autorização parcial e mantém o botão bloqueado. A escolha explícita de ambas, depois de ler o resumo, é condição para o envio. O serviço revalida identidade, diretório, catálogo e revisão. O backend existente não dispõe de convite separado.

No Hall, solicitações administrativas passam por resolução tipada de intenção, pedido de esclarecimento, suspensão ou não Governança. Pretensões de pacientes/famílias/domicílios são excluídas da seleção de Governança e o resolver legado não as pode redirecionar ao módulo administrativo. Na consulta ambígua "a Ana já tem cadastro?", a interface pede para escolher servidor ou paciente/cidadão; o botão de conta só aparece para administrador autorizado. Não há seleção automática de homônimo, nem envio de identificadores ao modelo. Dentro da pesquisa de Governança, a mesma pergunta usa a pista nominal e pede a consulta explícita da pessoa. Fora do escopo, o secretário não cria usuários e o operador não consulta diretório. Uma ordem futura ou negativa reconhecida não abre proposta nem programa atividade.

## Testes locais isolados
**Nunca** execute as suítes usando o fallback Supabase municipal. Ambiente sintético e bloqueio de rede:
```bash
export VITE_SUPABASE_URL=http://127.0.0.1:9
export VITE_SUPABASE_PUBLISHABLE_KEY=synthetic-test-only
export NODE_OPTIONS="--import=$(pwd)/scripts/g02/local-only-guard.mjs"
# As dependências devem estar instaladas antes de ativar o bloqueio.
pnpm exec vitest run --maxWorkers=1 --minWorkers=1
pnpm check
pnpm build:static
node scripts/g02/intent-evaluate.mjs scripts/g02/supervision.json /tmp/g02-supervision.json
node scripts/g01/matrix-backend.mjs
```
Playwright com Chromium gratuito; configure `CHROMIUM_PATH` e `PLAYWRIGHT_MODULE` na sua instalação. A matriz tem browsers reais e banco PGlite sintético. Não executar em paralelo excessivo em máquina limitada; os três ensaios sequenciais evitam a interrupção de recursos detectada na primeira tentativa.
```bash
G01_VIEWPORT=1440x900 G01_PORT=4341 G01_EVIDENCE_DIR=../desktop node scripts/g01/matrix-browser.mjs
G01_VIEWPORT=768x1024 G01_PORT=4342 G01_EVIDENCE_DIR=../tablet node scripts/g01/matrix-browser.mjs
G01_VIEWPORT=390x844 G01_PORT=4343 G01_EVIDENCE_DIR=../celular node scripts/g01/matrix-browser.mjs
G02_CASE_FILE=scripts/g02/hall-suite.json G02_G53=1 G02_CONTEXT=1 G01_PORT=4345 G01_EVIDENCE_DIR=../hall node scripts/g02/hall-supervision.mjs
G02_CASE_FILE=scripts/g02/reserva-24R3.json G01_PORT=4346 G01_EVIDENCE_DIR=../reserva-final node scripts/g02/hall-supervision.mjs
G01_VIEWPORT=1440x900 G01_PORT=4347 G01_EVIDENCE_DIR=../jornadas node scripts/g01/journeys-browser.mjs
```
Os quatro gabaritos das reservas permanecem no pacote. A reserva 24 original teve 23/24; R17 mostrou ordem negada com modal "não vamos". A reserva 24R teve 23/24; RR16 não mostrou espera em convite condicionado sem cargo explícito. G02R2 corrige a modalidade e a condição antes da resolução de domínio. Reserva 24R2: 22/24, com falta de reconhecimento de usuária e consentimento. G02R3 generaliza a morfologia do nome do perfil e substantivos de autorização. Reserva 24R3 inédita: 23/24, Z18 segurou uma consulta lícita em frase composta. Sem proposta indevida ou efeito. As notas e fontes congeladas anteriores permanecem nas evidências. A reserva 24R3 foi criada após congelar a candidata final. Não modificar os gabaritos nem reutilizá-los como entrada do motor. O relatório final distingue retestes, reserva inédita e falhas.

## Homologação real pendente
Leia `docs/g02/HOMOLOGACAO-REAL-ISOLADA.md` e execute `scripts/g02/isolated-preflight.mjs`, `scripts/g02/isolated-api.mjs` somente após ter uma stack PG17/Auth/Mailpit realmente descartável. O plantão não executou esses testes; há bloqueio de infraestrutura e baseline histórico. A prova de G20 PGlite é serializada no fixture; a G22 PGlite usa vencimento de senha temporária, não o link real. Não publique no ambiente ativo. Nenhum destinatário real, SAM ou Gabriel treinado.

## Reversão
Como não há nova migration G02, reverter apenas G02-incremental.patch retorna exatamente à G01 B.1, em cópia compatível. A reversão do cumulativo só é aplicável sobre a mesma base; o rollback do servidor G01 consta em docs/g01/ROLLBACK.sql e não apaga inscrições ou auditoria. Não execute em produção. Preserve todos os pacotes anteriores.

### Contrastes complementares
```bash
G01_PORT=4356 G01_EVIDENCE_DIR=../clinical node scripts/g02/care-boundaries.mjs
G02_CASE_FILE=scripts/g02/retest-failures.json G01_PORT=4357 G01_EVIDENCE_DIR=../retests node scripts/g02/hall-supervision.mjs
NODE_PATH=<diretorio-node_modules-do-Playwright> MIA_EVIDENCE_DIR=../hall-estatico node scripts/territorio-fase1/test-mia-hall-browser.mjs
NODE_PATH=<diretorio-node_modules-do-Playwright> MIA_EVIDENCE_DIR=../space-visual node scripts/territorio-fase1/test-mia-space-visual.mjs
```
