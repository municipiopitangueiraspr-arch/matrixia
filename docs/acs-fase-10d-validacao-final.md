# Fase 10D — revisão de filas, histórico e auditoria

## Correções finais

- Agenda, acompanhamentos, buscas ativas, necessidades do setor e demandas filtram no servidor antes de paginar. As RPCs retornam 100 registros e mais uma linha de controle; a interface nunca mostra a linha excedente. Ordenação determinística por prazo/data e ID. A página pode mudar durante movimentação concorrente; atualizar após uma alteração, sem pressupor uma fotografia estática.
- Históricos de contatos, acompanhamentos, tentativas, necessidades e demandas também são pagináveis. Respostas atrasadas de consulta não devem substituir histórico da seleção atual. A escolha opcional de vínculo a contato na jornada de acompanhamento mostra apenas os contatos recentes; o histórico completo continua consultável na tela própria.
- Catálogo de serviços, regras de busca, revisões de identidade, decisões de movimentação e versões de complementos e-SUS passaram a integrar a auditoria de metadados de gestão, sem expor respostas, documentos ou justificativas pessoais.
- A Fase 7–9 ainda não foi aplicada remotamente. Suas migrations de criação e respectivos testes pgTAP foram ajustados **antes** da entrega definitiva para receber os parâmetros opcionais de paginação. Não substituir ou reaplicar migrations eventualmente já executadas: se a inspeção atual indicar execução, interromper e preparar migration incremental revisada.
- Teste cumulativo sintético inclui 104 tarefas adicionais na fixture, paginação/resto, filtros, rejeição de offset negativo e isolamento por microárea. Teste de auditoria comprova as categorias adicionais e isolamento entre municípios.
- A interface não armazena PII offline. O mapa não nominal pode ser consultado nesta sessão por prazo limitado. Transações offline com dados pessoais continuam bloqueadas até política de dispositivos, criptografia/custódia e testes de recuperação/revogação. Não há transmissão oficial e-SUS.
- O roteiro de smoke Chromium usa o componente real ACS com RPCs sintéticos substituídos localmente. Não equivale a teste autenticado (e não se destina ao build/Pages). A execução depende de Playwright e binário Chromium. O agente homologador deve registrar a execução em ambiente habilitado e testar os fluxos também via autenticação e PostgREST reais.

## Limites e gates da promoção

A fixture PGlite PostgreSQL 19/PostGIS 3.7.0 não é o schema municipal 17.6/PostGIS 3.3.7. O histórico divergente do Supabase e a ausência de backup recuperável validado impedem promoção automática. Teste integral do schema isolado e perfis distintos, reconciliação do histórico, pré-validação de vínculos/importações legadas, cartografia/CRS, regressão dos módulos existentes, acessibilidade no tablet e backup/restore são gates explícitos do pacote, não alegações de aprovação. Nenhuma migration foi executada no banco municipal pelo Dot.

A base de integração local contém campos complementares, contratos, identificação de origem, revisões, dados de contexto e bloqueio de layouts. A homologação oficial, parâmetros LEDI/PEC/SISAB vigentes, exportador e transmissão são trabalho separado.
