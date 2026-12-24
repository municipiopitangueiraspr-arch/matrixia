# Fase 6B — Famílias e pessoas compartilhadas

A migration `20261224035730_acs_familias_pessoas_canonicas.sql` estende
`census_families` e `census_family_members`, sem catálogo de pessoa paralelo.
O cadastro individual compartilha `pessoas` e `pessoa_identificadores`; o
membro canônico utiliza `pessoa_id` e deixa `citizen_id` legado nulo.
Linhas antigas preservam o guard e histórico anteriores. As novas têm
RLS restritiva, unicidade de pessoa ativa, um responsável por família
pela restrição preexistente, vínculo e auditoria privada.

O ACS abre a família a partir do domicílio autorizado e a pessoa a
partir da família autorizada. Entrevistas R2 com contexto de domínio,
versão otimista, idempotência, confirmação transacional e retomada
verificada. Famílias podem compartilhar o mesmo domicílio; total
declarado não supera moradores declarados; quantidade de integrantes
não pode ser reduzida abaixo de vínculos ativos. Campo data de
residência, referência e integrantes é interno, não ficha oficial.

CPF/CNS exatos e normalizados são resolvidos pelo mecanismo da fase 5.
Candidato local só é reutilizado quando nome, nascimento e sexo
coincidem e não há vínculo ativo. Divergência, vínculo anterior, ausência
de documento ou conflito não criam duplicata nem revelam destino;
criam revisão privada e devolvem `REVISAO_PENDENTE`. A revisão ainda
precisa da resolução institucional da próxima etapa. Novas pessoas
com identificador válido não encontrado são gravadas atomicamente
com identificador e vínculo. Correção de pessoa já vinculada exige
motivo, versão, pertença e situação ativa; não recupera documentos
integrais para preencher entrevista e não modifica identificador nem
parentesco silenciosamente. A trilha de correção tem antes/depois
privado. Respostas de rascunho efetivado são apagadas. Nenhum status
de revisão significa cadastro efetivado.

Interface: mapa → domicílio → famílias e pessoas, atualizar família,
incluir integrante, atualizar integrante, resumo e confirmação
definitiva. A lista de família mostra somente membros ativos e
revisões próprias pendentes. Não armazena PII no navegador. Não
habilita alteração de vínculos, transferência ou óbito sem a próxima
etapa de domínio; mudança não pode ser disfarçada de novo indivíduo.

Testes: `npm run test:acs-familias` em scripts/territorio-fase1
executa 18 verificações sintéticas (criação, reuso, isolamento,
revisão, capacidade, atualização, ACL etc.). 12 pgTAP de metadados
fornecidos, executar no ambiente equivalente; fixture é mínima, não
é homologação integral. Testes de UI e build em evidências da fase.
Não publicar nem transmitir dados e-SUS.
