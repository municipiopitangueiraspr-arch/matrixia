# Saúde S03.1 — Meu território e visitas (ACS)
Incremento sobre S01 e S02; Prefeitura Única. Reaproveita a lógica de reconhecimento por lote/microárea, visita presencial/telefone/comunicado, resultados e agenda de retorno aprovada no legado. Mantém cadastro de pessoa, família, domicílio e mapa canônicos. Não substitui o sistema oficial.

## Disponibilização e competência
1. Administrador: Gestão de jornadas > Preparar versão > **ACS: meu território e visitas**; publicar a versão e disponibilizar à unidade da Secretaria de Saúde, por vigência. A publicação por si só não autoriza nenhum servidor.
2. Secretário da Saúde: Distribuir jornadas > selecionar a oferta e o servidor, revisar e confirmar a atribuição.
3. O servidor precisa ter origem funcional vigente, lotação na mesma unidade, vínculo da conta com pessoa/profissional, CBO 515105, equipe e microárea vigentes. A atribuição G03 e todas essas condições são revalidadas no servidor; nenhum acesso é concedido pelo CBO, conta ou interface isoladamente. Sem atribuição, a jornada não aparece. Revogação, expiração, retirada de oferta, bloqueio, alteração de origem ou lotação suspendem a competência de acordo com os contratos.
4. Camadas de lotes e edificações devem estar publicadas e compartilhadas com a Saúde. A primeira importação real é responsabilidade da equipe.

## Duas jornadas
- Meu território e visitas: visualizar apenas os contornos de lotes atribuídos à própria microárea, com totais de domicílios/famílias/moradores vinculados. Selecionar lote no mapa ou na lista; consultar domicílios, moradores e histórico das próprias visitas. Verde significa domicílio cadastrado, não conclusão de todos os dados do e-SUS.
- Registrar visita: lote, domicílio opcional e pessoa atualmente vinculada opcional; data civil municipal, modalidade, motivo e resultado; agenda opcional de retorno. Confirmação explícita, recibo idempotente. Sem prontuário, diagnósticos ou prescrições.
- Meus retornos: reprogramação com motivo/histórico, cancelamento explícito, conclusão apenas por nova visita realizada no mesmo alvo. Não encerra automaticamente demanda clínica. Retorno a pessoa transferida não fica visível fora do vínculo atual.
- Registros de visita são privados, preservados com referência à versão de mapa e ao vínculo profissional. Sem armazenamento persistente de conteúdo pessoal no navegador; locator de recibo somente em memória da sessão. Em caso de resposta perdida, conferir recibo ou encerrar intenção antes de outra gravação.

## Correção G03
O laboratório reproduziu falha de RLS no catálogo institucional: os papéis internos de G03 já tinham SELECT de colunas organizacionais, mas não havia política de leitura das estruturas públicas. A migração acrescenta exclusivamente leitura de metadados organizacionais ativos a esses três papéis de runtime, condicionada ao ator pronto pela função existente. Mantém RLS ativa e não acrescenta privilégios aos papéis anon/authenticated, nem a dados de saúde. Mantém o mesmo fluxo G03 de catálogo/oferta/revisão/concessão/revogação, sem criar um segundo cadastro de permissões.

## Limites
S03.1 é a primeira fatia operacional. Cadastro/edição de cidadãos e famílias pelo ACS dentro da área, classificação territorial assistida, formulários assistenciais completos, acompanhamento de condições/barreiras, busca ativa integrada aos demais serviços, ACE, sincronização offline e exportação e-SUS ficam para os próximos incrementos. Não simula esses contratos nem os considera concluídos. Ainda não foi feito login autenticado no ambiente compartilhado; o teste de campo deve utilizar exclusivamente registros fictícios enquanto os sistemas oficiais permanecem em uso.
