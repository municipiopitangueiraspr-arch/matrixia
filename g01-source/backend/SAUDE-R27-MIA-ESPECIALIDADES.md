# Saúde R27 — Mesa MIA, Farmácia, Regulação e Transporte

Continua o Plano Mestre de Experiência da Saúde na G01 sem criar uma segunda agenda, motor de fila, tabelas ou novos privilégios.

## Contratos de somente leitura

- **ubs_pharmacy_work_summary**: exclusivamente dispensação. Usa a farmácia da unidade e a situação canônica da receita (validade, cancelamento, saldo de itens e entrega parcial). Se não há farmácia, retorna `not_configured`; se há mais de uma, `choose_location`, sem agregar nem adivinhar. Se única, `pending` e `partial`. A gestão do estoque não ganha leitura de prescrições por esse contrato.
- **ubs_regulation_work_summary**: somente avaliação da regulação ou agenda da regulação. Usa a mesma seleção de demandas do contrato de regulação. Distingue recebimento, análise e autorização para agendar; a agenda operacional inclui a quantidade de agendamentos de hoje. Contagens distintas por demanda, não por linha de exame. A MIA não decide prioridade, avaliação ou autorização clínica.
- **ubs_transport_work_summary**: gestor de transporte vê solicitações aguardando ida, retornos a organizar, agendamento alterado que exige revisão, viagens planejadas hoje e viagens em andamento. Motorista vê exclusivamente suas viagens planejadas hoje e em andamento; sem exposição da lista de passageiros na mesa. Viagem planejada não é viagem em andamento; alterações de agendamento não desaparecem como zero operacional. Retorno após a ida permanece uma pendência logística, mesmo que a etapa de regulação mude.

Todos reutilizam a autorização institucional, postagem profissional quando pertinente, unidade, revogação, dia civil e os filtros já usados nas jornadas. Não retornam nomes, identificadores de pessoas/episódios/receitas/viagens, diagnóstico, prescrição, localização pessoal ou registro clínico. Não fazem gravação. Nenhuma mudança nas políticas, grants, schema, migrations ou registros históricos. Nenhum novo dado coletado para exportação oficial.

## Interface
A mesma MIA apresenta o cartão contextual autorizado: abrem-se a fila de receitas, avaliação/agenda da regulação e a lista de solicitações/viagens ou viagens do motorista. Para o gestor, se não houver solicitações de planejamento/revisão, o atalho abre diretamente a aba Viagens. Zero somente após confirmação adequada do backend; ausência de configuração, fonte indisponível e múltiplas lotações são situações distintas. Sem dados pessoais no cartão, mesma identidade visual e sem ação automática. Frontend não concede competência.

## Validação
Backend primeiro em laboratório sintético PostgreSQL/GoTrue; depois execução do aplicativo completo por login normal e perfil PostgREST no navegador. Os testes específicos incluem receita pendente/parcial/concluída, múltiplas farmácias, separação de competência, demanda clínica/operação, motorista A/B, alteração de agendamento, retomada de retorno e revogação. Conferir capturas desktop/tablet/celular e logs PASS anexados à evidência. Homologação autenticada remota e teste com servidores humanos permanecem etapas distintas, não inferidas pelo laboratório.
