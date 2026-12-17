# Context pack — Recebimento e Almoxarifado

## Origem e estado atual

- Projeto: `municipiopitangueiraspr-arch/matrixia` (GitHub Pages), branch `main`, clone local em `/home/ubuntu/matrixia`.
- Backend Supabase: projeto `Inteligência Municipal`, ref `qgkjnzcqjhhqdgxmvtew`, status `ACTIVE_HEALTHY`.
- O projeto Webdev não está anexado nesta tarefa; a implementação será validada no checkout GitHub.
- Modo de trabalho: migração. Já existem CRUDs, RPCs, jornadas e auditoria confiáveis nos domínios de compras e biblioteca.

## Padrões estudados

- Biblioteca: experiência principal por mesa de trabalho + jornadas determinísticas; retaguarda administrativa permanece para consulta e exceções.
- Compras: `ProcurementDeskPage` como mesa; `ProcurementJourneyConsole` como console; `compras_jornadas` + RPCs para retomada; `ReceiptsMonitorPage` atual é somente acompanhamento e informa que não registra entrada.
- O novo nome adotado para a primeira entrega do produto é **Recebimento e Almoxarifado**. A Central de Compras permanece como módulo de origem/acompanha- mento.

## Backend confirmado

- Tabelas existentes: `pedidos`, `itens_pedido`, `pedidos_entregas`, `pedidos_entregas_itens`, `pedidos_ocorrencias`, `compras_jornadas`, `fornecedores`, `unidades_organizacionais`.
- View existente: `compras_vw_pedidos_entregas`, que consolida solicitado, entregue, pendente e número de entregas.
- RPCs existentes: `compras_aprovar_pedido`, `compras_registrar_entrega`, `compras_registrar_entrega_idempotente`, `compras_obter_jornada`, `compras_obter_jornada_ativa`, `compras_salvar_jornada`.
- `compras_registrar_entrega` aceita apenas pedidos aprovados, limita a quantidade ao pendente por item, registra a entrega e ocorrência na mesma operação, e atualiza `pedidos.estado_fluxo` para `PARCIALMENTE_RECEBIDO`, `COM_DIVERGENCIA` ou `RECEBIDO` conforme o total.
- A aprovação cria reserva e muda o pedido para `APROVADO`; a fila do almoxarifado pode ser derivada de pedidos aprovados com quantidade pendente. Não há, no esquema atual, uma entidade separada de “tarefa de entrega” criada na aprovação.
- Os triggers de escopo/RBAC protegem as tabelas de entrega; a RPC continua sendo o único caminho seguro de gravação.

## Decisão de primeira onda

Implementar um módulo frontend vertical e seguro usando as RPCs atuais, sem duplicar regra de banco:

1. Cartão de entrada na Secretaria de Administração e Finanças.
2. Mesa de trabalho própria do Recebimento e Almoxarifado, com indicadores de aguardando, atrasados, parciais e divergências.
3. Fila operacional de pedidos aprovados/pendentes; a aprovação passa a aparecer imediatamente como uma entrega a receber (fila derivada, sem falso registro de mercadoria).
4. Jornada “Registrar recebimento” reaproveitando `ProcurementJourneyConsole` e `compras_registrar_entrega` após confirmação explícita.
5. Ações de contato do fornecedor quando telefone/e-mail estiver disponível, sem simular cobrança ou criar auditoria falsa.
6. Retaguarda administrativa separada para histórico de recebimentos e detalhe do pedido.
7. Retorno/atualização no módulo Gestão de Saldos, Pedidos e Entregas por meio do estado canônico do pedido e das entregas registradas.

## Lacunas pendentes

- O backend ainda não tem uma tabela persistente de agenda/tarefa de entrega independente do pedido. Nesta onda, a fila derivada evita inventar uma entidade e o documento registra esse limite.
- A RPC atual usa `p_tipo = PARCIAL` no adaptador do frontend; quando a soma atinge o solicitado, o estado canônico vira `RECEBIDO`. Isso preserva o contrato atual, mas a distinção formal de “entrega integral” pode ser refinada numa próxima migration.
- O perfil granular do responsável do almoxarifado deve ser homologado com Governança antes de abrir nova permissão; o módulo não contorna os guards existentes.

## Validação esperada

- `pnpm check`
- testes unitários/componentes do novo workdesk e integração de fluxo
- `pnpm build:static`
- `git diff --check`
- inspeção do status Git e publicação apenas após validação; nenhuma migration remota será aplicada nesta primeira onda sem contrato aprovado.

## Regras operacionais confirmadas pelo usuário

O recebimento hoje é executado por uma única pessoa, mas pode acontecer em locais diferentes. O local deve ser informado na entrada: **Central do Almoxarifado** ou **diretamente no departamento**. Na central ficam normalmente alimentos não perecíveis, material de limpeza e material de expediente; nos departamentos ficam principalmente alimentos perecíveis. Quando o recebimento for direto no departamento, a unidade/departamento deve ser selecionada.

Cada entrega pode ser integral ou parcial, e a conferência deve acontecer por item. Se foram solicitadas 10 unidades e chegaram 8, o sistema deve gravar 8 como recebido, manter 2 pendentes e permitir uma observação específica daquele item, por exemplo: “O fornecedor não trouxe porque não encontrou no mercado; previsão de chegada em X dias”. A observação geral da entrega não substitui a observação por item.

Também existe recebimento com composição física diferente da composição esperada. Exemplo: o pedido espera um pacote com 8 rolos de 50 metros, mas o fornecedor entrega um pacote com 8 rolos de 30 metros. A tela deve funcionar como uma calculadora: registrar quantidade e composição esperadas, quantidade e composição efetivamente recebidas, calcular a quantidade equivalente (400 m esperados contra 240 m recebidos, fator equivalente de 0,6), manter o saldo equivalente e permitir aceitar a entrega sem recusar o fornecedor.

Essa equivalência não deve ser tratada automaticamente como divergência bloqueante. A pessoa deve poder aceitar a entrega, registrar a diferença e justificar por item. A próxima onda deve estender o contrato de recebimento com local, composição esperada/recebida, fator de equivalência, quantidade equivalente e observação por item, preservando a quantidade física para auditoria.

## Fluxo confirmado de operação em campo

O local da entrega é informado pelo operador no momento da criação do pedido. A jornada de recebimento não deve pedir que o conferente escolha o local novamente. Ela deve exibir o local já informado no pedido como contexto da conferência. Se houver diferença entre o local comunicado pelo fornecedor e o local do pedido, isso deve ser tratado como alerta/ocorrência, não como simples edição silenciosa.

O fornecedor normalmente avisa que está a caminho para entregar determinado pedido em determinado local. A mesma pessoa confere tanto na Central do Almoxarifado quanto nos departamentos, usando um tablet. Por isso, a entrada da jornada deve permitir localizar rapidamente o pedido por número, fornecedor, local de entrega ou outros dados relevantes e iniciar a conferência no próprio local.

Na conferência de cada item, a opção padrão será **Entrega completa**. Quando o operador marcar **Entrega parcial**, a tela abrirá a quantidade entregue, o saldo restante, a observação do motivo e, quando necessário, os campos da composição física alternativa. A decisão de parcialidade é por item: uma mesma entrega pode completar alguns itens e deixar outros parcialmente recebidos.

O módulo deverá ganhar uma navegação lateral própria. A primeira opção será sempre **Mesa de Trabalho**, seguida pelas telas de retaguarda, como Conferências/Recebimentos, Pendências e divergências, Histórico e Consultas. A Mesa de Trabalho será composta por cards das jornadas: iniciar conferência, registrar recebimento, acompanhar parciais, tratar divergência, acompanhar entregas atrasadas/cobranças e consultar histórico.
