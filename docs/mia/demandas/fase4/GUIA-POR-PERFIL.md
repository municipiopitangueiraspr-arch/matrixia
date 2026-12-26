# Fase 4 — Guia de operação por perfil

Documento de homologação. Não contém senhas, dados pessoais reais nem dados clínicos. As contas e demandas citadas são sintéticas do município de teste.

## ACS solicitante

1. Abra **Minhas Solicitações**. Você vê somente demandas que você enviou, com filtros por situação (ativas, finalizadas, todas, reagendadas ou situação específica).
2. Em **Avisos das minhas solicitações**, confira contagens (ativas, aguardando sua ação, finalizadas, não lidas) e a linha do tempo por evento: recebimento, aceite, devolução, reprovação, agendamento, reagendamento, falta e conclusão/realização.
3. **Marcar como lido** confirma apenas o seu aviso; repetir a marcação é idempotente.
4. **Abrir solicitação** revalida sua permissão no servidor antes de abrir o destino. Se o acesso tiver sido revogado, o aviso não abre.
5. Se a solicitação estiver **Devolvida para correção**, leia o motivo no histórico, corrija a necessidade e use **Reenviar ao setor**. O reenvio mantém o mesmo ID e não duplica a demanda.
6. No **Espaço MIA**, as pendências de demandas mostram apenas contagens próprias (devolvidas aguardando correção, avisos não lidos, ativas). Nenhum nome, serviço ou motivo aparece no painel; o detalhe só abre após revalidação.

## Operador de setor

1. Abra **Minha fila** (Espaço MIA ou Saúde → Central interna de demandas). Use lista ou quadro, filtros por serviço, equipe, responsável, prioridade, prazo e situação.
2. Abra uma solicitação por vez e execute somente ações válidas para a situação atual: receber, aceitar, devolver com motivo, reprovar com motivo, agendar, reagendar, registrar falta ou confirmar realização quando o setor registrou o atendimento.
3. Se houver responsável designado, somente ele registra transições; assumir/atribuir usa operador elegível da revisão vigente do serviço.
4. Serviços administrativos sem agenda usam **Concluir solicitação administrativa**; isso não equivale a atendimento clínico realizado.
5. Cada ação grava evento versionado, notifica o criador e espelha na auditoria municipal com campos de controle.

## Triagem administrativa

1. Solicitações sem setor definido aparecem como **aguardando destino**; nenhuma entrega é confirmada antes do encaminhamento.
2. Publique/ajuste o setor responsável na revisão vigente do catálogo e use **Encaminhar** na solicitação. O histórico preserva a transferência.
3. Não registre atendimento clínico na triagem; aceite/agendamento dependem do setor de destino.

## Gestor municipal / gestor de unidade

1. Em **Território, Unidades e Equipes → Catálogos**, a **Visão gerencial de demandas** aparece somente se o servidor autorizar. Não há painel gerencial obrigatório ao entrar no sistema.
2. Confira total no escopo, concluídas no período, prazo vencido, vencendo em breve, espera média, por situação, por setor/unidade e por serviço.
3. Definições aplicadas: período usa `created_at` para ativas e o evento final para concluídas; espera em dias corridos desde a criação até o encerramento ou hoje; SLA em dias úteis conforme a revisão do serviço, com “vencendo em breve” até 2 dias úteis do vencimento; reenvio após devolução conta como a mesma demanda. O mesmo escopo vale para totais e detalhes.
4. Em **Território → Auditoria**, use **Auditoria de solicitações de Saúde** para consultar autor, data/hora, ação, situação, versão, agendamento e justificativa administrativa. O antes/depois expõe apenas campos de controle; motivos clínicos/pessoais permanecem no histórico autorizado da demanda.

## Limitações reais

- Homologação visual foi **emulada** (desktop 1440×900, tablet 1024×768 e 768×1024, celular 390×844), não em dispositivo físico.
- A demonstração contínua usou massa sintética e, para permitir `REALIZAR`, o horário de agendamento sintético foi ajustado ao passado de forma transparente, sem evento clínico fictício. Isso comprova o fluxo no servidor, não atendimento real.
- Sincronia de Minhas Solicitações usa polling/foco (60s) e atualização manual; não há canal em tempo real.
- Troca de perfil no mesmo tablet depende da invalidação de sessão/contexto já corrigida na R2; dados de tela anteriores não devem ser reutilizados após logout.
- Reprovação terminal e roteamento foram preservados das fases anteriores e cobertos pela suíte; o ciclo F4 executado autenticamente concentrou aceite→agenda→realização nas demandas assistenciais sintéticas.
