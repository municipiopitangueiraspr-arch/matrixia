# R21 — Atendimento de enfermagem (homologação)

A triagem da consulta médica permanece uma atividade distinta. A jornada **Atendimento de enfermagem** tem serviço e sala próprios; a recepção utiliza o mesmo cadastro de cidadãos, solicitação, agenda, chegada, episódio e painel de chamada nominal. A fila de triagem não recebe esses episódios. No registro do enfermeiro, a UI oferece avaliação (relato e observação), diagnóstico de enfermagem informado pelo profissional, planejamento, implementação factual, evolução e conduta de encerramento. A história versionada e o adendo preservam autoria e fatos anteriores. Não há preenchimento por IA. Os indicadores contam os encontros encerrados como enfermagem, não como médico ou triagem.

Referência primária: [Resolução Cofen nº 736/2024, arts. 2–8](https://www.cofen.gov.br/resolucao-cofen-no-736-de-17-de-janeiro-de-2024/), sobre o Processo de Enfermagem. A estrutura de registro local também se relaciona à matriz de apoio PDF-1.8.3 (Atendimento Individual). Isso não constitui certificação do prontuário nem de exportação SUS.

## Preparação da unidade de teste
1. Administrador cadastra ou confere a conta fictícia; gestor da Saúde vincula o profissional à lotação e CBO compatível (os CBOs de enfermeiro já presentes no contrato local: 223505/223565).
2. Gestor cadastra serviço de fluxo Enfermagem no Catálogo de serviços e sala de finalidade Enfermagem nas Salas da UBS. Admin disponibiliza a nova jornada e secretário revisa/atribui a conta elegível na unidade, seguindo o fluxo institucional existente.
3. A recepção pode selecionar o novo serviço, agendar com enfermeiro habilitado ou registrar chegada no dia. Enfermeiro entra no Espaço MIA, seleciona a própria jornada, sua sala, chama o cidadão fictício e começa atendimento.
4. Registre fatos fictícios em todos os campos aplicáveis, confira e grave. Conclua somente depois de confirmado o registro das etapas. Consulte o histórico próprio ou registre adendo documental autorizado.

## Limites do recorte
Sem criação automática de usuários, atribuições, permissões ou serviços. Não habilita prescrição de medicamento, pedido/laudo de exames, CID/CIAP-2, procedimentos codificados, encaminhamento regulatório ou acesso longitudinal a partir desta jornada. Esses fluxos exigem pactuação, protocolos municipais e competências específicas; a decisão profissional não é substituída. Sem registro por técnico/auxiliar nesta ficha de enfermeiro. Nenhum uso clínico real, integração SUS/RNDS, assinatura profissional ou código federal foi certificado.

Migration incremental amplia somente os valores reconhecidos de fluxo/sala/chamada e adiciona dois campos na nota canônica. Preserva os valores precedentes e RLS. A elegibilidade da jornada exige lotação vigente, CBO conferido, concessão específica ativa e recorte da unidade; a clínica lê apenas os próprios encontros e as operações da jornada. Os dois registradores G03 recebem o mesmo novo contrato de catálogo, sem concessão automática a qualquer conta.
