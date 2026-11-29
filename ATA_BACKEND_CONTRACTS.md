# Contratos confirmados — módulo completo de atas

Projeto Supabase ativo: `qgkjnzcqjhhqdgxmvtew` (Inteligência Municipal), status ACTIVE_HEALTHY.

## Fontes legadas preservadas
- Tela: https://municipiopitangueiraspr-arch.github.io/intranetpref/controle-de-saldos/gestao-atas.html#cadastro
- Consulta: https://municipiopitangueiraspr-arch.github.io/intranetpref/controle-de-saldos/js/modules/consulta.js?v=20261016-governanca-2
- Cadastro: https://municipiopitangueiraspr-arch.github.io/intranetpref/controle-de-saldos/js/modules/cadastro.js
- Gestão: https://municipiopitangueiraspr-arch.github.io/intranetpref/controle-de-saldos/js/modules/gestao.js
- Carrinho: https://municipiopitangueiraspr-arch.github.io/intranetpref/controle-de-saldos/js/modules/carrinho.js?v=20261015-no-breadcrumb-1
- Pedidos: https://municipiopitangueiraspr-arch.github.io/intranetpref/controle-de-saldos/js/modules/pedidos.js?v=20261015-no-breadcrumb-1
- Aditivos: https://municipiopitangueiraspr-arch.github.io/intranetpref/controle-de-saldos/js/modules/aditivos.js

## Tabelas-base confirmadas
`atas`, `itens_ata`, `fornecedores`, `orgaos`, `unidades_organizacionais`, `atas_orgaos_consumidores`, `atas_historico`, `consumos`, `pedidos`, `itens_pedido`, `pedidos_reservas`, `pedidos_entregas`, `pedidos_entregas_itens`, `pedidos_eventos`, `compras_documentos_modulo`.

Campos críticos confirmados: `atas.municipio_id` é obrigatório; `atas.numero_ata` é obrigatório; itens exigem ata, número, descrição, unidade, quantidade contratada, valor unitário, valor total, saldo de quantidade, saldo de valor e município; pedidos exigem município, usuário, ata, órgão, fornecedor, data, unidade e unidade organizacional; consumos exigem órgão, unidade, unidade organizacional e município.

## RPCs públicas confirmadas
- Pedido/carrinho: `compras_criar_pedido_rascunho`, `compras_substituir_itens_pedido`, `compras_finalizar_carrinho`.
- Aprovação: `compras_enviar_pedido_aprovacao`, `compras_aprovar_pedido`, `compras_rejeitar_pedido`, `compras_devolver_pedido`, `compras_responder_devolucao`, `compras_cancelar_pedido`.
- Operação: `compras_registrar_entrega`, `compras_encerrar_pedido`, `compras_registrar_ocorrencia`, `compras_solicitar_estorno`, `compras_aprovar_estorno`.
- Ata/importação: `compras_gerar_ata`, `compras_criar_rascunho_ata_importacao`, `compras_salvar_rascunho_ata_importacao`, `compras_analisar_publicacao_ata_importacao`, `compras_publicar_ata_importacao`, `compras_registrar_documento`.
- Saldos: `gestao_atas_ajustar_saldo`, `gestao_atas_reconciliacao`.
- Apoio: `compras_listar_notificacoes`, `compras_marcar_notificacao_lida`, `compras_obter_configuracao_municipio`.

Nenhuma mutação real foi executada durante a auditoria. A implementação deve chamar essas RPCs com autenticação/RLS e não criar backend paralelo.
## Relatórios (item 11)
Os relatórios são calculados no Supabase. A tela não recalcula saldo, consumo nem projeção. Todas as RPCs abaixo são `SECURITY INVOKER`, com EXECUTE somente para `authenticated`. O RLS das atas, dos itens e dos pedidos vale para o usuário, então o resultado respeita o escopo municipal e o perfil. Sem vínculo com o município o erro é `42501`. Erro de permissão nunca é devolvido como lista vazia.
- `compras_relatorios_catalogo()` devolve `{relatorios:[{id,titulo,grupo,descricao,filtros}], favoritos:[ids]}`.
- `compras_alternar_relatorio_favorito(p_relatorio_id text)` liga ou desliga o favorito do usuário. O id é normalizado para maiúsculas. Devolve `{relatorio_id, favorito, favoritos}`. Id desconhecido dá `22023`.
- `compras_relatorio(p_relatorio, p_periodo_inicio, p_periodo_fim, p_ata_id, p_orgao_id, p_limite=2000)` devolve o envelope `relatorio, titulo, descricao, grupo, colunas[{chave,rotulo,tipo}], linhas, total_linhas, resumo[{chave,rotulo,valor,tipo}], observacao_calculo, filtros_suportados, filtros, limite_aplicado, truncado, gerado_em, gerado_por{id,nome}, municipio{id,nome}`. O limite máximo é 5000. Período invertido ou relatório inválido dá `22023`; ata ou órgão inexistente dá `P0002`.
- Tipos de coluna: `texto`, `numero`, `moeda`, `percentual`, `data`, `datahora`, `estado`, `booleano`.
- Ids do catálogo: EXECUCAO, SALDOS, CONSUMO, PROJECAO, VENCIMENTOS, RISCOS, FORNECEDORES, PEDIDOS, APROVACOES, DIVERGENCIAS, ADITIVOS, HISTORICO, AUDITORIA.
- O saldo derivado usa a fórmula canônica da view `vw_matrixia_atas_saude_itens` (contratado − reservado ativo − consumido). O saldo armazenado é mostrado ao lado, com a divergência.
- A janela padrão da PROJECAO é de 180 dias exatos (hoje − 179 até hoje). O relatório informa isso em `observacao_calculo`.
- Exportação: CSV (separador `;`, UTF-8 com BOM, preâmbulo com município, geração, usuário, filtros, avisos e "Como é calculado") e PDF (A4 paisagem, paginação "Página X de Y"). Os dois usam o mesmo modelo, com as linhas devolvidas pela RPC. Texto que começa com `=`, `+`, `-`, `@` é neutralizado nas colunas de texto.
## Permissões das RPCs (etapa de segurança)
Migration `20261129141110_compras_seguranca_rpcs_views`. EXECUTE foi revogado de PUBLIC e `anon` em todas as funções `compras_*`, `gestao_atas_*` e `registrar_consumo_*`. A view `compras_vw_saldos_operacionais` foi removida (sem uso e fora do RLS). A migration inclui uma guarda de regressão que falha se alguma dessas funções voltar a ser executável por `anon`.
