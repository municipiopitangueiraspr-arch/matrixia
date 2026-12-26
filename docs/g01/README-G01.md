# MatrixIA · Plantão G01: Governança guiada pela MIA
**Base de integração:** main c5d4adceb202c7ec73ef9993edea9a7542dd874e.
**Estado:** desenvolvimento/laboratório, sem publicação. A versão tem uma jornada funcional e foi validada com SQL e Edge locais, camada Auth/e-mail sintética. Não equivale a homologação autenticada do Supabase municipal. Não aplique no ambiente compartilhado durante este plantão.

## O que já existe
- No Hall, após login e primeiro acesso válido, MIA recebe uma intenção de Governança, extrai pistas (nome/e-mail, papel, unidade, visitas) e inicia pesquisa/revisão sem modelo. Pesquisa de identidade, homônimos, convites pendentes e ausência/incompletude.
- Usuário ativo, primeiro acesso, criação pelo mecanismo institucional existente, revisão do vínculo, módulos e tarefas, vigência, justificativa, delegação de jornadas ACS no escopo, auditoria e leitura efetiva. Renan inicia, revisa e confirma; a MIA não executa instrução de texto.
- Revisão vinculada ao resumo, ações em espera, retomada, correções e encerramento, sem rascunho de PII na conversa ou histórico persistido da MIA. Na retaguarda efêmera permanece o mecanismo existente, sem gravar o rascunho da jornada G01.
- Novo wrapper de revisão no servidor, sem fallback para um salvamento irrestrito. Aplica lock, verifica identidade, alçada, catálogo e snapshot, chama o salvamento original; mantém auditoria e permissões legadas. A alteração da atribuição não cria automaticamente lotação clínica/territorial; diagnóstico aponta falta.
- Serviço vigente de convite exige papel, unidade e módulo e registra a concessão inicial pendente (não há separação "convite puro" no contrato atual). A revisão declara isso explicitamente; não aceita consentimento implícito ou verbal. A justificativa do convite continua a institucional padrão do serviço legado; a justificativa específica de uma atribuição posterior é persistida. Datas personalizadas são suportadas na atribuição existente, não no convite inicial.
- Uma conta provisória usa resposta protegida efêmera; nunca pedir/registrar senha no chat. Retaguarda conserva recuperação de cadastros; a confirmação de um convite não é acesso ativo. Se houver erro incerto, consultar antes de repetir.

## Prévia executável local sem dados municipais
No diretório do repositório após aplicar o patch:
```bash
pnpm install --frozen-lockfile --ignore-scripts
(cd scripts/territorio-fase1 && npm ci --ignore-scripts)
node scripts/g01/preview.mjs
```
Abra no navegador o endereço local que o comando imprime. A página tem tarja "HOMOLOGAÇÃO ISOLADA". No seletor de teste, Administrador, Secretário, Operador e Bia (após convite). Nenhum e-mail real é enviado. Banco PGlite reinicia ao encerrar. Para primeira jornada digite: "A Ana vai começar como ACS na UBS Centro. Vê se ela já tem cadastro e me ajuda a liberar as visitas". Escolha Ana Silva, confira papel/unidade, selecione as jornadas, informe justificativa e revise. A confirmação chama as funções SQL reais incluídas em migrations, não o projeto ativo.
O seletor simula identidade Auth; a aplicação real usa Supabase Auth e GovFirstAccess já existentes. A função legado register_invited_user não tem definição CREATE no conjunto de migrations disponível: fixture mínima faz apenas o contrato de registro. As functions Edge reais são executadas via VM com Auth e caixa de correio local sintéticos, e reserva/finalização/onboarding reais em SQL. O ambiente de banco não é a stack Supabase PostgreSQL 17 inteira. Não publique a fixture.

## Testes reproduzíveis
```bash
pnpm check
pnpm test
pnpm build:static
node scripts/g01/checkpoint-db.mjs
node scripts/g01/provision-db.mjs
node scripts/g01/matrix-backend.mjs
```
Para navegador, instale Playwright e Chromium em ambiente de teste gratuito. A execução do laboratório usou Chromium 131.0.1. Se Playwright estiver em um diretório separado, defina PLAYWRIGHT_MODULE como o caminho absoluto do módulo instalado; CHROMIUM_PATH aponta ao binário Chrome/Chromium local. Não use uma sessão municipal.
```bash
G01_VIEWPORT=1440x900 G01_PORT=4212 G01_EVIDENCE_DIR=../evidencias-desktop node scripts/g01/matrix-browser.mjs
G01_VIEWPORT=768x1024 G01_PORT=4213 G01_EVIDENCE_DIR=../evidencias-tablet node scripts/g01/matrix-browser.mjs
G01_VIEWPORT=390x844 G01_PORT=4214 G01_EVIDENCE_DIR=../evidencias-mobile node scripts/g01/matrix-browser.mjs
G01_VIEWPORT=1024x768 G01_PORT=4211 G01_EVIDENCE_DIR=../evidencias-horizontal node scripts/g01/journeys-browser.mjs
G01_PORT=4216 G01_EVIDENCE_DIR=../evidencias-acessibilidade node scripts/g01/accessibility-browser.mjs
```
Cada caso da matriz abre um navegador/contexto novo com banco sintético reiniciado. Registros por caso descrevem modo, resultado, dimensão, asserções e trilha de chamadas sem conteúdo sensível. Os testes de concorrência exercitam duas requisições no browser e reserva real em SQL; fixture serializa a conexão PGlite, não certifica o scheduler simultâneo de múltiplas conexões PostgreSQL 17. O script de jornada repete três percursos; para a autorização independente de ACS, lotação é criada explicitamente na fixture após a constatação de ausência, jamais pela MIA.
Provas de linguagem: arquivos reserva-36.json e reserva-12-pos-lacre.json (candidata A), reserva-B12.json (candidata B); arquivos de SHA e lacre preservados. Em B, repetição dos casos A **é regressão**, não nova prova. Para rodar em cópia isolada:
```bash
G01_PORT=4215 G01_RESERVE_FILE=scripts/g01/reserva-36.json G01_EVIDENCE_DIR=../reserva36 node scripts/g01/reserva-browser.mjs
G01_PORT=4215 G01_RESERVE_FILE=scripts/g01/reserva-12-pos-lacre.json G01_EVIDENCE_DIR=../reserva12 node scripts/g01/reserva-browser.mjs
G01_PORT=4215 G01_RESERVE_FILE=scripts/g01/reserva-B12.json G01_EVIDENCE_DIR=../reserva-B12 node scripts/g01/reserva-browser.mjs
```
Para regressão estática original, com NODE_PATH apontando ao diretório node_modules de Playwright:
```bash
node scripts/territorio-fase1/test-mia-hall-browser.mjs
node scripts/territorio-fase1/test-mia-space-visual.mjs
```
Os scripts interceptam hosts externos por fixture. O teste original do Hall foi atualizado somente na expectativa do fluxo G01: a retaguarda real continua acessível; agora abre jornada guiada, estaciona e retoma. Os demais testes foram preservados.

## Integração futura (somente após autorização específica)
1. Compare a main mais nova com a base identificada e preserve trabalho paralelo. Aplique G01.patch em base compatível, usando git apply --check antes. Os arquivos completos novos/alterados estão em arquivos/.
2. Em **Supabase exclusivamente isolado e autorizado**, instale migrations históricas e em seguida 20261226200142_mia_governance_guarded_review.sql. Não há fallback para RPC antiga no frontend MIA. Verifique ACL, revalidação de sessão e RLS e teste com administradores distintos; servidor compartilhado fica intacto.
3. Use serviço Auth real e coletor SMTP isolado, registros sintéticos, sessões e papéis distintos. Reproduza dois convites concorrentes, perda de resposta, primeiro acesso, revogação, atribuição, consulta efetiva, auditoria, permissão negada. Verifique a versão PostgreSQL municipal (17) e contratos ausentes da cópia. Não envie convites reais.
4. Homologue acessibilidade com leitor de tela físico e dispositivos reais. Refaça build, regressão de login/Hall/ACS/Compras e 64 casos em três tamanhos. Não promova se houver efeitos indevidos, vazamento, falso sucesso ou caso crítico.
5. Somente depois da autorização do Renan e validação independente do Codex, integre mudanças em main conforme política do projeto e promova o backend/frontend no ambiente que ele autorizar. Nunca aplique automático em produção.
Reversão: docs/g01/ROLLBACK.sql remove apenas os dois endpoints novos; reverter patch do frontend primeiro. Não apaga usuários, concessões, DXF, convites ou auditorias existentes. Nenhuma reversão foi aplicada no plantão.
