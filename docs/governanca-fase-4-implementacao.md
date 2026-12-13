# Governança MatrixIA — Fase 4

## Escopo entregue

A Fase 4 reformulou localmente a experiência de atribuição para a sequência **pessoa → lotação → módulos → tarefas → revisão/justificativa → salvar**. A tela continua compatível com as RPCs legadas existentes e não ativa enforcement granular durante construção/homologação.

Foram entregues:

- seleção independente de módulos e tarefas;
- reconciliação imediata: ao retirar um módulo, suas tarefas vinculadas são retiradas da seleção;
- tarefas agrupáveis por módulo, estado (`ATIVA`, `EM_REVISAO`, `INATIVA`) e risco (`BAIXO`, `MEDIO`, `ALTO`);
- revisão antes do salvamento com pessoa, lotação, módulos, tarefas, validade e justificativa;
- inclusão de tarefas no comparativo local de alteração de alto impacto;
- criação inline de secretaria ou departamento dentro da atribuição, preservando o restante do formulário;
- gestão administrativa provisória do catálogo de tarefas na aba de Módulos, com criação, edição de estado/risco e remoção durante a sessão;
- manutenção independente do encerramento da atribuição existente, sem transformar tarefa em fonte paralela de autorização;
- testes puros para vínculo módulo–tarefa, remoção inconsistente e agrupamento.

## Arquivos principais

- `client/src/components/GovernanceModule.tsx`
- `client/src/lib/governanceTasks.ts`
- `client/src/lib/governanceTasks.test.ts`

## Contratos confirmados e limites

O inventário da Fase 0 continua válido: este clone chama as RPCs institucionais de Governança, mas não contém as migrações completas que definem as tabelas e RPCs centrais de usuários, unidades, atribuições, módulos e autorização.

Por isso, o salvamento de atribuições continua usando somente os contratos confirmados:

- `municipal_governance_validate_assignment`;
- `municipal_governance_save_assignment`;
- `municipal_governance_delete_assignment`;
- `municipal_governance_save_org_unit`;
- `municipal_governance_save_module`.

Não foi inventada nem chamada uma RPC de tarefas. O campo `task_ids` existe nesta fase como estado de experiência, revisão e homologação local; ele não é enviado para o backend legado. Quando uma atribuição é salva com tarefas, a interface informa explicitamente que as tarefas foram revisadas apenas na tela e que a persistência depende de um contrato server-side futuro.

O catálogo inicial incluído em `governanceTasks.ts` é marcado como **provisório**. Seus itens não representam registros confirmados no Supabase. A gestão administrativa atual serve para validar a jornada e o desenho de estados/risco, mas ainda não grava catálogo em banco.

## Segurança e modo de operação

Nenhuma migration remota foi aplicada. Não houve commit, push ou publicação. O enforcement granular por tarefa permanece desativado, conforme o plano: usuários autenticados continuam no modo amplo durante construção/homologação e usuários anônimos não recebem acesso por esta alteração.

A tela não trata o frontend como autoridade de autorização. A validação e o salvamento de módulos continuam passando pelas RPCs existentes, e o encerramento continua usando a RPC protegida legada.

## Validações

Executadas no repositório local `/home/ubuntu/matrixia`:

- `pnpm check` — aprovado;
- `pnpm test -- --run` — **37 arquivos e 311 testes aprovados**;
- `pnpm build:static` — aprovado;
- `git diff --check` — aprovado.

O build manteve apenas os avisos já conhecidos sobre chunks grandes e imports de `jspdf`. A suíte mantém o aviso esperado de ambiente sobre `MANUS_OAUTH_API_URL`, sem falha de teste.

## Próximo passo backend necessário

Para transformar a experiência provisória em persistência real, a próxima fase deve localizar ou versionar a fonte Supabase que define:

1. catálogo de tarefas com código estável, módulo-pai, estado, risco e histórico;
2. vínculo transacional de tarefa concedida a uma atribuição;
3. RPCs de consulta, criação, edição, inativação, concessão e revogação independente;
4. auditoria, concorrência, vigência e validações server-side;
5. grants e policies, sem ativar enforcement granular até autorização explícita.

Até essa confirmação, não se deve aplicar migration substituta nem apresentar as tarefas do catálogo local como permissões efetivas persistidas.
