# Espaço MIA — Inventário ACS

O registro `client/src/mia/space/domains/acs.ts` é distribuído por domínio, separado da interpretação e do catálogo de serviços. Reutiliza as 22 tarefas de Governança ACS já implementadas. O carregador consulta `getUser` (titular idêntico), `health_acs_field_context` (lotação e microárea, município e tenant) e `municipal_governance_acs_effective_tasks` (lista efetiva). Não deriva permissões de cargos, rótulos, UUIDs fornecidos no texto ou cache do dispositivo. Falha, desconexão ou tarefa desconhecida não concede acesso.

| Grupo | Destinos efetivos | Tarefas |
|---|---|---|
| Reconhecimento | jornada mapa e consulta territorial | `acs.territorio.reconhecer`, `acs.territorio.consultar` |
| Cadastros | jornadas mapa, domicílios, famílias e pessoas, transferência/óbito | `acs.cadastro.domicilio`, `.atualizar_domicilio`, `.familia_pessoa`, `.movimentar`, `.obito`, `.consultar` |
| Visitas | jornadas de registro, agendamento, reprogramação; agenda e histórico | `acs.visita.agendar`, `.registrar`, `.reprogramar`, `.corrigir`, `.consultar` |
| Acompanhamentos | seleção contextual e consulta | `acs.acompanhamento.registrar`, `.consultar` |
| Busca ativa | próxima busca, leitura e solicitações | `acs.busca.registrar`, `.consultar`, `acs.demanda.criar`, `.consultar` |
| Retaguarda | relatórios, exportar após confirmação de tela, complemento cadastral local | `acs.relatorio.consultar`, `.exportar`, `acs.esus.complementar` |
| Campo offline | preparação/consulta do cofre existente | `acs.offline.prepare` é capacidade de navegação derivada apenas quando há ao menos uma tarefa ACS vigente; nenhuma autorização offline inferida pelo catálogo MIA |

A entrada ACS recebe `initialDestination`, `initialIntentId` e `initialParameters` opcionais. A seleção solicitada acontece uma única vez após revalidação independente das tarefas e lotação; o destino precisa corresponder ao intent conhecido e ao grant exato. Não chama RPC de início de cadastro, gravação, exportação ou aprovação automaticamente. O parâmetro endereço (logradouro + número) entra como filtro editável no mapa autorizado, sem seleção de lote, pessoa ou edificação automática. Quando o mapa não contém o endereço, permanece possível editar o filtro e selecionar um lote autorizado manualmente; não se cria uma segunda busca territorial. Sem destino MIA, a entrada ACS continua a mesa de trabalho normal. Não alteramos o cofre offline, o service worker, o replay, a autorização local ou os mecanismos de rascunho existentes. A MIA não afirma poder executar uma jornada offline: o atalho de preparação abre o componente existente online; a rota independente offline continua como anteriormente.

Pendências: o Espaço MIA deve apresentar somente indicadores reais agregados autorizados pelo grant `acs.relatorio.consultar`; nomes/identificadores de pacientes e respostas de entrevistas não são carregados no hall. O detalhamento e retomada continuam na mesa ou jornada ACS original.

Validação local: 4 testes de catálogo/capabilities, 4 de montagem da rota e revalidação exata, 6 testes existentes do mapa ACS (14/14). Nenhuma escrita no Supabase ou GitHub. A homologação autenticada deve confirmar lotação válida, grants e mapa publicado no ambiente de testes municipal.
