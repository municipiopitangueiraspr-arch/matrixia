# Revisão de nomes e assinaturas das RPCs transacionais — Central de Compras

**Projeto Supabase consultado:** `Inteligência Municipal` (`qgkjnzcqjhhqdgxmvtew`), projeto informado como ambiente de teste.
**Escopo:** comparação somente leitura entre chamadas em `client/src/components/procurement`, `client/src/lib/atasOperations.ts`, migrations locais e catálogo PostgreSQL remoto.
**Data da inspeção:** 29/11/2026.
**Resultado da inspeção histórica:** divergência de contrato confirmada no fluxo de aditivos; demais chamadas transacionais centrais abaixo conferem estaticamente em nome e parâmetros observados. Nenhuma RPC foi executada nesta revisão.

> **Atualização de escopo:** após esta inspeção, o fluxo de aditivos foi retirado do frontend da Central de Gestão de Saldos, Pedidos e Entregas. Este parecer preserva a análise como referência histórica para um módulo separado a ser definido. Tabelas, dados e RPCs de aditivos no Supabase permanecem intactos; este documento não solicita nem executa mudanças no backend. A divergência de aditivos não bloqueia a homologação do frontend atual da Central.

## 1. Análise histórica do contrato de aditivos — módulo futuro

| Consumidor | Nome/argumentos usados pela UI | Catálogo remoto | Resultado |
|---|---|---|---|
| `ProcurementComplementaryPages.tsx` — salvar | `compras_criar_aditivo(p_ata_id, p_numero, p_tipo, p_data_assinatura, p_justificativa, p_valor_aditivo, p_dados)` | `compras_criar_aditivo` não foi encontrado no catálogo remoto. O banco oferece `compras_salvar_aditivo(p_ata_id integer, p_numero text, p_tipo text, p_data_assinatura date, p_justificativa text, p_itens jsonb DEFAULT '[]', p_documento_referencia text DEFAULT NULL, p_observacoes text DEFAULT NULL, p_nova_data_inicio date DEFAULT NULL, p_nova_data_fim date DEFAULT NULL, p_novo_valor_global numeric DEFAULT NULL, p_aditivo_id bigint DEFAULT NULL, p_versao integer DEFAULT NULL) RETURNS jsonb`. | **Incompatível.** A chamada à criação pode falhar por rotina inexistente. Mesmo renomear não basta: `p_valor_aditivo` e `p_dados` não fazem parte da assinatura nova; o retorno remoto é um envelope JSON com `aditivo_id`, `versao`, `status` e `avaliacao`. |

A migration versionada local `20261127210000_compras_atas_cadastro_aditivos.sql` define `compras_criar_aditivo` com seis parâmetros; `20261127213000_compras_atas_aditivos_dados.sql` cria uma sobrecarga de sete parâmetros com `p_dados`. Nenhuma dessas assinaturas coincide com a rotina que o catálogo remoto apresenta atualmente. O histórico SQL remoto completo que explica a transição não está no clone local.

O formulário atual envia um valor rotulado como “valor do aditivo” e um JSON livre de itens. A assinatura remota recebe `p_novo_valor_global` (valor global de destino, não necessariamente o delta exibido) e `p_itens` estruturado. Portanto, antes de corrigir a chamada, é preciso decidir a semântica do campo monetário e mapear os itens para o contrato real de avaliação/snapshot. Não se deve passar o valor atual diretamente para `p_novo_valor_global` sem confirmar essa semântica.

Na UI inspecionada à época, também não havia chamada a `compras_previa_aditivo` antes de salvar. Se o fluxo for retomado no módulo separado, avaliar alinhamento à prévia e ao retorno real de `compras_salvar_aditivo`, exibição de `aditivo_id`/versão e uso desses dados nas ações seguintes.

### Aplicação do aditivo — observação histórica para o módulo futuro

A UI chama `compras_aplicar_aditivo(p_aditivo_id)` e o catálogo remoto declara `compras_aplicar_aditivo(p_aditivo_id bigint, p_versao integer DEFAULT NULL) RETURNS jsonb`. A chamada atual é válida por causa do default, mas o corpo remoto só confere concorrência de versão quando `p_versao` é informado. A tela não envia versão; recomenda-se carregá-la e enviá-la para impedir aplicação baseada em rascunho desatualizado. O banco ainda bloqueia estados inválidos e compara snapshots/valores, mas isso não substitui a verificação de versão do rascunho.

## 2. Assinaturas transacionais remotas conferidas

A notação abaixo registra os tipos do catálogo remoto; parâmetros com default estão marcados. Para a maioria das chamadas, a UI encaminha todos os argumentos obrigatórios e usa exatamente os nomes declarados no PostgREST. `p_pedido_id` em ações do pedido é acrescentado pelo helper `action()` de `ProcurementOrdersPage.tsx`.

| RPC remota | Assinatura real resumida | Uso/resultado da comparação |
|---|---|---|
| `compras_criar_ata_com_itens` | `(p_ata jsonb, p_itens jsonb) RETURNS jsonb` | Chamada via `createAtaWithItems`; nome e argumentos conferem. O frontend tipa o JSON como `{ id: number }`; confirmar que o objeto retornado contém `id` no contrato implantado. |
| `compras_atualizar_ata_com_itens` | `(p_ata_id integer, p_ata jsonb, p_itens jsonb) RETURNS jsonb` | Chamada de edição confere. |
| `compras_criar_pedido_rascunho_com_itens` | `(p_numero_pedido text, p_ata_id integer, p_orgao_solicitante_id integer, p_fornecedor_id integer, p_data_solicitacao date, p_unidade_id uuid, p_unidade_organizacional_id uuid, p_itens jsonb, p_numero_requisicao text DEFAULT NULL, p_observacoes text DEFAULT NULL, p_justificativa text DEFAULT NULL, p_local_entrega text DEFAULT NULL) RETURNS jsonb` | A criação direta encaminha os parâmetros esperados. A migration local mostra que o JSON de retorno inclui `id`, compatível com o acesso usado para definir data prevista. |
| `compras_finalizar_carrinho` | `(p_pedidos jsonb) RETURNS jsonb` | `finalizeCart` envia `p_pedidos`; contrato de envelope esperado (`ok`, `pedidos`, `pedidos_criados`, `transacional`) bate com o tipo usado. |
| `compras_atualizar_data_prevista_entrega` | `(p_pedido_id integer, p_data_prevista_entrega date) RETURNS pedidos` | Argumentos usados na atualização pós-criação conferem. |
| `compras_enviar_pedido_aprovacao` / `compras_aprovar_pedido` | `(p_pedido_id integer) RETURNS jsonb` | Ações acrescentam `p_pedido_id`; conferem. |
| `compras_rejeitar_pedido` | `(p_pedido_id integer, p_justificativa text) RETURNS jsonb` | Argumentos da ação conferem. |
| `compras_devolver_pedido` | `(p_pedido_id integer, p_itens jsonb, p_justificativa text) RETURNS jsonb` | Argumentos da ação conferem. |
| `compras_responder_devolucao` | `(p_pedido_id integer, p_aceitar boolean, p_justificativa text DEFAULT NULL) RETURNS jsonb` | Argumentos da ação conferem. |
| `compras_cancelar_pedido` | `(p_pedido_id integer, p_justificativa text) RETURNS jsonb` | Argumentos da ação conferem. |
| `compras_registrar_entrega` | `(p_pedido_id integer, p_itens jsonb, p_tipo text DEFAULT 'PARCIAL', p_data_entrega date DEFAULT CURRENT_DATE, p_documento text DEFAULT NULL, p_observacao text DEFAULT NULL, p_ocorrencia jsonb DEFAULT NULL) RETURNS jsonb` | Nome e parâmetros enviados conferem. Observação funcional, não de assinatura: a UI fixa `p_tipo` em `PARCIAL`; confirmar se existe caminho de recebimento explicitamente final no contrato. |
| `compras_registrar_ocorrencia` | `(p_pedido_id integer, p_tipo text, p_descricao text, p_severidade text DEFAULT 'NORMAL', p_entrega_id uuid DEFAULT NULL) RETURNS jsonb` | Parâmetros enviados pela fila conferem. |
| `compras_resolver_ocorrencia` | `(p_ocorrencia_id bigint, p_resolucao text) RETURNS jsonb` | Parâmetros enviados conferem. |
| `compras_ajustar_itens_pedido` | `(p_pedido_id integer, p_itens jsonb, p_justificativa text DEFAULT NULL) RETURNS jsonb` | Nome e argumentos conferem; justificativa é enviada fora do rascunho. |
| `compras_substituir_itens_pedido` | `(p_pedido_id integer, p_itens jsonb) RETURNS jsonb` | Nome e argumentos conferem para edição do rascunho. |
| `compras_solicitar_estorno` | `(p_pedido_id integer, p_itens jsonb, p_justificativa text) RETURNS jsonb` | Argumentos enviados conferem. |
| `compras_aprovar_estorno` | `(p_estorno_id bigint, p_aprovar boolean, p_observacao text DEFAULT NULL) RETURNS jsonb` | Argumentos enviados conferem. |
| `compras_conciliar_consumo_pedido` | `(p_pedido_id integer, p_lancamentos jsonb, p_observacao text DEFAULT NULL, p_data_consumo date DEFAULT CURRENT_DATE) RETURNS jsonb` | Argumentos enviados conferem. |
| `compras_encerrar_pedido` | `(p_pedido_id integer, p_observacao text DEFAULT NULL) RETURNS jsonb` | Argumentos enviados conferem. |
| `compras_registrar_documento` | `(p_entidade text, p_entidade_id text, p_nome_arquivo text, p_storage_path text, p_mime_type text, p_tamanho_bytes bigint) RETURNS jsonb` | Chamada de registro documental usa o nome e os seis campos do contrato. |
| `compras_criar_rascunho_ata_importacao` | `(p_documento_id uuid, p_ata_id integer, p_dados jsonb, p_itens jsonb, p_pendencias jsonb) RETURNS uuid` | Chamada de criação de rascunho confere. |
| `compras_salvar_rascunho_ata_importacao` | `(p_importacao_id uuid, p_dados jsonb, p_itens jsonb, p_pendencias jsonb, p_status text) RETURNS jsonb` | Chamadas de salvar/validar conferem em nome e campos. |
| `compras_analisar_publicacao_ata_importacao` | `(p_importacao_id uuid) RETURNS jsonb` | Chamada de análise confere. |
| `compras_publicar_ata_importacao` | `(p_importacao_id uuid, p_confirmar boolean, p_conflitos_confirmados jsonb DEFAULT '[]') RETURNS jsonb` | Chamada de publicação confere. |
| `gestao_atas_ajustar_saldo` | `(p_item_ata_id integer, p_saldo_novo numeric, p_justificativa text) RETURNS jsonb` | Chamada de ajuste confere. |
| `gestao_atas_consulta_saldos` | `(p_ata_id integer DEFAULT NULL, p_item_ata_id integer DEFAULT NULL, p_orgao_id integer DEFAULT NULL, p_periodo_inicio date DEFAULT NULL, p_periodo_fim date DEFAULT NULL, p_limite integer DEFAULT 2000) RETURNS jsonb` | Chamada da consulta envia todos os filtros previstos. |
| `gestao_atas_reconciliacao` | `(p_ata_id integer DEFAULT NULL, p_limite integer DEFAULT 1000) RETURNS jsonb` | Chamada sem argumentos e chamada com ata/limite são aceitas pelos defaults/assinatura. |

A consulta do catálogo encontrou ainda outras RPCs públicas de administração, relatórios, notificações, artefatos e integração. Elas não foram classificadas como mutações transacionais do fluxo pedido→aprovação→recebimento→consumo neste parecer.

## 3. Recomendações e ordem segura

1. Para eventual módulo separado de aditivos, conciliar nome, campos de entrada, semântica do valor e JSON de retorno antes de homologar ponta a ponta. Esse item não integra nem bloqueia a homologação da Central frontend atual.
2. Se houver implementação futura, recuperar/identificar a migration autoritativa que implantou `compras_salvar_aditivo` e versioná-la no repositório antes de qualquer alteração de banco; as migrations locais antigas não representam a assinatura remota atual. Nenhuma alteração Supabase faz parte da retirada do frontend.
3. Se o módulo separado for aprovado, projetar seu frontend em revisão própria: prévia; mapeamento explícito de itens; `p_novo_valor_global` com semântica definida; tratar `aditivo_id` e `versao`; enviar versão na aplicação; preservar justificativas e exibir erros de concorrência.
4. Gerar/atualizar tipos TypeScript a partir do banco após reconciliar a fonte canônica, ou centralizar contratos de RPC tipados para reduzir divergência de nomes e parâmetros.
5. Depois da correção, testar em fixtures descartáveis do projeto de teste: criação/salvamento, revisão concorrente, prévia, aplicação, retry e impacto em valor global, vigência, itens e saldos. Não foram feitos esses testes nesta revisão.

## 4. Limites

A verificação consultou o catálogo `pg_proc` do projeto remoto e comparou os usos estáticos encontrados no frontend e nas migrations presentes no clone. Não executou chamadas RPC, DML, DDL, migrações, build, commit nem push. Catálogo e assinatura provam que o nome/tipos estão implantados, mas não homologam autorização por papel/município, transições, resultados funcionais ou comportamento concorrente. O conjunto local de migrations é incompleto em relação ao estado remoto, portanto divergências do clone devem ser reconciliadas com a fonte autoritativa antes de inferir o histórico de implantação.


## 5. Atualização — wrappers idempotentes do item 2 (30/11/2026)

A migration local `20261130093116_compras_item2_auditoria_idempotencia.sql` foi aplicada ao projeto de testes e registrada no remoto como versão `20261130093116`, nome `compras_item2_auditoria_idempotencia`. Antes da aplicação, o catálogo confirmou as assinaturas/retornos das seis RPCs-base usadas pelos wrappers: criação de rascunho (`uuid`), salvar rascunho, publicar, registrar entrega, conciliar consumo e encerrar (`jsonb` para as cinco últimas). Os nomes e argumentos repassados pelos wrappers correspondem ao catálogo remoto.

Após a aplicação, a consulta somente de catálogo confirmou as seis funções `_idempotente` como `SECURITY DEFINER`, executáveis por `authenticated` e não por `anon`; as seis funções-base ficaram sem `EXECUTE` para `authenticated` e `anon`. Também foram encontrados ativos os dois triggers da staging e o ledger privado com RLS ativo, sem policies ou grants diretos para `authenticated`/`anon`. Nenhuma chamada funcional de RPC ou operação DML foi feita nesta atualização.

O resultado estabelece o contrato técnico, não homologação: retry concorrente, timeout pós-commit, auditoria em mutações autenticadas, isolamento por papéis/municípios e transições do fluxo seguem pendentes para a rodada final indicada no roteiro de homologação. A análise de aditivos acima permanece histórica e fora do frontend atual da Central.
