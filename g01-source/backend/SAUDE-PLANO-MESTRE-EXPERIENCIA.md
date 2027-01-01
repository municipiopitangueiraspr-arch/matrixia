# MatrixIA — Plano mestre de experiência de trabalho da Saúde
**Versão 1 • 01/01/2027 • G01 / Prefeitura Única**

> Um servidor recém-contratado consegue executar uma atividade sem pedir ajuda; um servidor experiente consegue realizá-la sem perder tempo.

## 1. Propósito e linha de base

A MatrixIA deve ser uma mesa de trabalho, não um catálogo de sistemas. A MIA apresenta atividade real, com prioridade operacional explícita e próximo passo verificável. Ela orienta, mas não decide atos clínicos nem concede acesso. O servidor escolhe e confirma o que executar. Jornada é uma unidade de intenção e execução; a retaguarda continua existente para consultas, correções justificadas, configuração e relatórios.

Linha de base conferida no Git: main `70b90ce477832f9acf1eb9c010f91e71d77638a8`, pasta `g01-source`, publicada em /matrixia/g01/. Backend único Prefeitura Única, uma UBS, 5 microáreas, população aproximada de 3.200; somente dados sintéticos nos ensaios. Preservar DXF, usuários, integrações, histórico, permissões, nomenclatura institucional, matriz de coleta e requisitos dos documentos de apoio já catalogados. O legado é referência somente de leitura.

### Diagnóstico do código atual (não confundir com observação de usuários reais)
- `Desk.tsx`, `desk-discovery.ts`, `UnitDesk.tsx` e `PrivateG03Desk.tsx`: já há descoberta por palavras cotidianas, agrupamento, favoritos em memória, ações autorizadas e atenção territorial. A mesa não é uma folha em branco.
- `useFieldAttention.ts`: já oferece retorno ACS/ACE, mas não resume recepção, consulta, farmácia ou regulação; hoje não renova sozinha enquanto a mesa fica aberta. Havendo mais de uma atribuição não escolhe arbitrariamente. Manter esse comportamento de escolha consciente.
- `main.tsx`: já controla destinos por perfil/competência e revalida antes de abrir. Não criar rota que acesse prontuário, fila ou gestão por atalho sem o mesmo controle.
- `ubs-flow.ts`: há fila e estágio canônicos, competência/posting e unidade verificados, chamadas por nome, demanda, agenda, triagem, enfermagem, consulta, odontologia, vacinação e multiprofissional; o backend não oferece ainda uma projeção mínima de trabalho diário para a mesa.
- `UbsWorkspace.tsx`: já possui Chamar próximo e Retomar atividade, mas a seleção de contexto, agenda e detalhe precisam ser medidas da mesa até a conclusão. A recepção tem paginação e busca; a triagem/consulta preservam fila integral para a ordem correta.
- `PharmacyWorkspace.tsx`: R19–R25 já cobrem entrada manual, dispensação, catálogo, perdas e extrato; preservar saldo/lote/autor e não reintroduzir a rolagem corrigida no R22.
- `AcsWorkspace.tsx`, `AceWorkspace.tsx`, `MapDrawing.tsx`: mapa interativo já existe; a próxima avaliação é da trajetória lote → ação → confirmação → mapa/agenda, especialmente por toque.
- `RegulationWorkspace.tsx`, `TransportWorkspace.tsx`, `EpiWorkspace.tsx`, `SanitaryWorkspace.tsx`, `HealthReportWorkspace.tsx`: não confundir lista operacional com gestão; aproveitar estados reais e paginação, não criar listas paralelas.
- `TransactionNotice.tsx`, `StatusVisual.tsx`: padrão de sucesso, erro e alertas preexistente. Consolidar mensagens e contraste em vez de inventar um segundo componente.

## 2. Padrão universal de jornada

1. Entrada: MIA identifica servidor e contexto institucional; pesquisa por intenção cotidiana; mostra tarefas verificadas, recentes e jornadas disponíveis.
2. Seleção: nome de ação no verbo (Registrar chegada, Chamar próximo, Registrar visita). Uma ação principal por etapa. Seleção necessária quando houver mais de um contexto; nunca adivinhar unidade, paciente, prioridade clínica ou prescrição.
3. Execução: dados que já existem vêm preenchidos do registro canônico, quando autorizados; solicitar apenas os complementos necessários. Campos condicionais aparecem quando pertinentes. Atalhos e navegação por teclado para quem conhece a rotina.
4. Revisão: resultado e consequência claros. Preservar confirmações de gravação clínica, mudança de vínculo, estoque e outras ações relevantes; suprimir apenas confirmação redundante comprovada.
5. Gravação: validar no backend, transação idempotente, revisão atual, autoria, data civil municipal e evidência factual; distinguir confirmação do registro de falha de atualização da tela.
6. Conclusão: toast verde legível por ≥3 s, sem OK obrigatório; erro vermelho em linguagem humana com explicação, correção e possibilidade de tentar novamente/cancelar quando seguro; atenção laranja. Cor acompanhada por texto/ícone; nenhum diagnóstico por cor.
7. Continuidade: depois de salvar, oferecer próximo passo real ou retorno para a lista mantendo busca/filtro quando seguro. Retomar atividade canônica já gravada, sem criar um registro duplicado. Rascunho não gravado só conforme regras existentes; nunca expor dados sensíveis em storage ou reapresentar após revogação, troca de perfil ou contexto.
8. Retaguarda: relatórios, estoque e histórico acessíveis a quem compete; nenhuma grade de indicadores durante atendimento. A agenda da MIA reflete origem e responsável, não cria obrigações duplicadas ou falsos zeros.

## 3. Mapa operacional por perfil

| Perfil | Entrada do dia | Jornada de referência | Próximo passo / encerramento | Verificação backend |
|---|---|---|---|---|
| Recepção | Solicitações novas; agenda do dia; entrada direta | Buscar cidadão (distinguir homônimos), selecionar serviço, hoje ou data futura, confirmar chegada | Fila adequada já atualizada; nova recepção sem recadastro | Mesmo cidadão/demanda/agendamento/episódio; roteamento catálogo, agenda sem conflito, nenhum diagnóstico |
| Triagem | Próximo paciente; retomar chamado próprio | Escolher sala uma vez, chamar por nome, sinais relatados e aferidos | Encaminhar à fila correta, próxima pessoa | Mesmo episódio; ordem e exceções existentes; profissional habilitado |
| Médico | Fila e consulta em andamento | Chamar, iniciar, registrar avaliação, prescrição/exame/encaminhamento necessários | Concluir e retornar à fila; adendo histórico | SOAP factual, autoria e revisão, sem decisão automática |
| Enfermagem | Atendimentos próprios e retorno | Atendimento/processo de enfermagem, registro e evolução | Concluir e acompanhar encaminhamento autorizado | Fila própria distinta da triagem e médico, CBO + atribuição válida |
| ACS | Mapa da microárea, visitas/retornos/busca ativa | Selecionar lote, tipo de visita, família/pessoa, registrar resultado | Cor conforme estágio real, retorno/demanda quando apropriado | Microárea vigente, identidade única, controle de revogação e offline seguro |
| ACE | Mapa do território, retornos e coletas | Selecionar imóvel, atividade, observação/monitoramento, registrar | Atualizar situação; encaminhar para análise | Escopo territorial, autoria; sem inferir resultado de laboratório |
| Farmácia dispensação | Receitas pendentes | Localizar receita, conferir itens, quantidade e lote disponível | Registrar entrega, atualizar saldo e fila | Estoque único, validade, sem duplicar entrega, trilha logística |
| Farmácia gestão | Pendências de cadastro/estoque confirmadas | Entrada manual, catálogo, perdas, extrato | Conclusão e histórico; divergência encaminhada | Autor, documento, lote e saldo canônicos, sem fake Compras |
| Vacinação | Fila/retornos e estoque quando autorizado | Conferir cidadão, registrar ato ou transcrição explicitamente | Retorno e histórico | Separar ato e transcrição, lote, competência e versão oficial quando confirmada |
| Saúde bucal | Fila/retomar | Ficha e odontograma por arcada, procedimento/encaminhamento | Retorno/encerrar | Mesmo prontuário, atos preservados, sem retirar dentes/campos |
| Psicologia/fisio/nutrição | Atendimentos e retornos | Plano, evolução e medidas próprias | Agendar retorno e concluir | Autorização profissional e dados estritamente necessários |
| Regulação clínica | Pedidos a avaliar | Localizar, analisar, registrar decisão/justificativa | Disponibilizar para agendamento autorizado | Separar decisão clínica da operação de agenda |
| Agendamento/regulação | Solicitações autorizadas e compromissos | Selecionar vaga, agendar, reagendar, registrar execução/falta | Informar origem e transporte quando necessário | Agenda e caso vinculados, sem repetir paciente/serviço |
| Exames | Coletas e resultados conforme função | Escolher exame, coletar ou receber documento/resultado | Resultado na origem, retificação registrada | Coleta e resultado separados, registro factual, histórico |
| Transporte gestão | Solicitações e viagens planejadas | Aproveitar agenda, organizar viagem, veículo, motorista e reservas | Comunicar lista ao motorista; acompanhar execução | Vagas, horários, autorização, sem dados clínicos no manifesto |
| Motorista | Viagens do dia | Manifesto, embarque, saída, chegada, desembarque | Finalizar viagem | Somente suas viagens e dados necessários |
| Vigilância epidemiológica | Notificações/investigações a acompanhar | Registrar, investigar e acompanhar caso autorizado | Pendências e histórico | Separar notificador/investigador, sigilo e regras oficiais |
| VISA | Estabelecimentos/retornos de inspeção | Localizar, registrar inspeção e correção | Programar/acompanhar retorno | Designação válida, histórico e mapa sem alterar DXF |
| Secretário | Pendências estruturais, atividades agregadas, indicadores | Unidade/equipe/salas, microáreas, catálogo, autorizar jornadas | Validar configuração e oferta com histórico | Sem criar identidade ou invadir prontuário |
| Administrador | Pendências de governança/configuração | Usuários, lotações, papéis, segurança, jornadas e mapa | Gravação/auditoria; operação clínica só com competência própria | Gestor global não é automaticamente profissional clínico |

## 4. Ondas de implementação (dependências e gates)

**UX01 — Mesa e acolhimento:** inventariar contratos e ações; resumo mínimo da recepção e filas clínicas, sem nomes/IDs na mesa; derivar das mesmas fontes existentes. Abrir a jornada real, destacar atividade em andamento e confirmar contexto. Ampliar por perfil nas ondas seguintes. Fonte ausente/sem acesso é indisponível, nunca zero. Não usar IA para autorização, prioridade, seleção de registro ou execução.

**UX02 — Fluxo UBS:** simular recepção → triagem → médico/enfermagem → prescrição/exame/encaminhamento → atendimento concluído; casos de hoje, agenda futura, homônimo, registro parcial, retorno e indisponibilidade. Reduzir clique de navegação, reaproveitar contexto. Painel nominal mantém identificação adequada e sala, sem senha ou dado clínico.

**UX03 — Trabalho no território:** ACS/ACE, visita e cadastro a partir do mapa, filtros e retorno à posição preservados quando seguro, agenda e demanda integradas. Teste de toque real/tablet, sem acesso fora de microárea. Offline: não relaxar quarentena/validação; pendência de origem permanece.

**UX04 — Farmácia, vacinação e especialidades:** fila e continuidade, campos condicionais, busca de estoque/lote, odontograma, registros multi, vacinas e documentação. Respeitar limites de protocolo municipal, não inferir dispensação controlada/decisão clínica nem dados oficiais inexistentes.

**UX05 — Regulação, exames, transporte, vigilâncias e secretaria:** próximos passos por situação canônica, agenda de viagens, faltas, devoluções, retornos, relatórios só de gestão. Revisar filas grandes, origem/destino e integração entre perfis.

**UX06 — Aceitação transversal:** revisão do fluxo inteiro por usuário e dispositivo, contraste, teclado, erros, acessibilidade, latência e regressões. Consolidar documentação com evidências e lacunas para Renan/equipe. Manter G01; publicação incremental apenas quando rodada estável.

Em cada onda: (a) mapear ações e contrato atual; (b) corrigir backend incrementalmente somente quando necessário; (c) prova em PostgreSQL/GoTrue e massa sintética isolada; (d) integrar frontend aos contratos reais, sem mocks de produção; (e) executar interface gráfica com login normal por perfil, credenciais e dados fictícios já disponíveis; (f) comparar antes/depois, aprovar regressão e publicar candidata no Pages/Supabase de testes; (g) homologação de Renan e equipe. Nunca usar visita guiada como prova de login. Sessões expiradas exigem acesso legítimo de teste, não contorno.

## 5. Régua objetiva (metas propostas, não resultados já medidos)

| Métrica | Aceite proposto |
|---|---|
| Descoberta | ≥90% das tarefas de amostra localizadas na busca/mesa sem orientação; primeira opção relevante deve corresponder à intenção. |
| Entrada na execução | Até 2 ações da mesa para chegar à jornada comum, excluindo digitação e escolhas de segurança; retomar em 1 ação quando contexto único. |
| Navegação | Zero troca de módulo só para obter dado já autorizado e existente; zero repetição de dado canônico no mesmo fluxo. |
| Eficiência | Medir cliques/toques, passos e tempo antes/depois por tarefa; meta reduzir ≥25% interações de navegação redundantes onde houver baseline. Não penalizar confirmação necessária nem forçar meta cega. |
| Autonomia iniciante | Teste com servidor recém-apresentado: executar roteiro sem instrução externa, erros críticos zero, registrar dúvidas e pontos de hesitação. Prova real com equipe, não simulação de IA. |
| Fluidez experiente | Testes com servidor experiente em cenário repetido; primeiro controle útil visível sem rolagem desnecessária, manter filtro e caminho de volta. |
| Validação | 100% das operações críticas da amostra confirmadas por persistência e autoria; repetir/rede instável não duplica gravação; nenhuma operação considerada concluída sem recibo. |
| Perfil | Nenhum dado ou ação indevida mostrado; backend revalida competência; escopo, função e revogação preservados. Não há concessão de acesso pela MIA. |
| Dispositivos | Desktop 1440x900, tablet 1024x768 e 768x1024, celular 390x844 e largura mínima 320; 44px como referência de controles de toque, sem overflow horizontal involuntário, navegação por teclado. Mapa com interação por toque. |
| Feedback | Sucesso verde ≥3s; falha vermelha com motivo/solução; laranja para atenção. Ícone e texto, contraste legível, nenhum alerta falso ou dado sensível exibido desnecessariamente. |
| Disponibilidade | Carregando, sem registros, sem acesso e falha são estados distintos; medir p50/p95 local e remoto sem prometer latência sem dados. |
| Interoperabilidade | Campos da matriz/documentos preservados, fonte e versão oficiais verificados antes de exportar, sem declarar conformidade SUS por teste local. |

## 6. Roteiro de evidências e homologação
Uma linha por caso: versão, perfil, contexto UBS, jornada, pré-condição, passos, cliques de navegação, tempo, erros, campos solicitados, evidência antes/depois, resultado de persistência, status (aprovado/reprovado/não executado), pendência, responsável. Não registrar credenciais, tokens, prontuários reais ou imagens de pessoas reais. Capturas de tela sintéticas identificadas. Ambiente local: credenciais sintéticas próprias; remoto: usar contas fictícias existentes por login normal (sem resetar automaticamente senhas ou usar perfis reais). Reutilizar dados sintéticos existentes com cuidado; ações mutáveis claramente identificadas e sem alterar dados reais.

Aprovação técnica não substitui experiência humana. Renan e equipe validam o roteiro por perfil, com ênfase em tablets e computadores, sem substituir o sistema oficial da prefeitura. Critério de parada: fluxo aprovado ou impedimento técnico documentado; avançar em etapas independentes quando possível. Sem looping infinito de auditoria; corrigir achado reproduzível, testar e entregar.

## 7. Primeira alteração a desenvolver (UX01/R26)
Resumo de trabalho por competência para recepção e filas clínicas: projeção não persistida, sem dados pessoais; backend utiliza exatamente os filtros de demanda e elegibilidade existentes, e não um segundo motor de fila. Contagens de novas solicitações, agendamentos do dia que ainda aguardam chegada, pessoas aguardando e atividade em andamento (conforme papel). Não conta pacientes de outra competência ou unidade, não cria uma nova tabela nem muda autorização. Testar em laboratório antes de criar o componente da mesa. Depois acoplar a interface à jornada real. As demais ondas permanecem planejadas, não concluídas.

