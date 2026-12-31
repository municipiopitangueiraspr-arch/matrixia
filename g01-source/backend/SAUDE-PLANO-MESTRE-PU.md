# MatrixIA — Plano Mestre da Secretaria de Saúde (Prefeitura Única)
31/12/2026 • Referência de desenvolvimento incremental. Não é certificação e-SUS, declaração de conformidade legal, nem substituição dos sistemas oficiais.

## Decisões que não podem mudar silenciosamente
- Uma prefeitura, uma identidade canônica de pessoa (person_master), uma estrutura municipal, uma base territorial compartilhada. Somente Governance cria contas, secretarias/departamentos/unidades. Saúde complementa unidades existentes com seus dados institucionais.
- A autorização é determinada no backend por identidade, vínculo válido, função e escopo. Não se infere função clínica de uma lotação administrativa, nome, CBO ou resposta da MIA.
- A base territorial original é imutável por versão. O domínio da Saúde vincula unidades/equipes/microáreas/lotes às identidades canônicas; não altera o DXF.
- Um ato clínico, demanda, visita, fila, estoque e evento devem usar seus contratos canônicos; não criar um cadastro paralelo por tela. Preservar autoria, vigência, histórico, correções, recibos e idempotência.
- Capturar o dado necessário uma vez, de maneira simples. Exportações futuras têm mapeamento explícito, versão de leiaute, códigos oficiais confirmados, validação da condição de obrigatoriedade/rejeição e rastreio. Não enviar ao SUS sem homologação independente.
- Nenhum acesso a prontuário, diagnóstico, prescrição ou decisão de prioridade clínica por perfil administrativo ou IA. Painel de TV mostra somente identificação adequada e destino, sem dado clínico.
- Implantação incremental: contrato e backend → testes sintéticos isolados → interface conectada → testes integrados e regressão → Pages/Supabase de homologação → Renan/equipe testam. Não se presume substituição do ambiente oficial.

## Matriz de entregas e dependências
Base documental: levantamento de 83 arquivos autorizado (MatrixIA-Parecer-Documentos-Apoio.md), Matriz_Coleta_Exportacao_Saude.xlsx, Dicionário Mestre Dados, ACS–ACE–MEDICOS v6, catálogo/jornadas MatrixIA-Saude-Jornadas-V6.csv (M01–M21) e matriz de rastreabilidade V6 R2 (1.138 linhas/357 referências, não campos oficiais distintos). As decisões aprovadas para os cinco grupos ACS também permanecem. Os leiautes oficiais precisam confirmar versão antes da exportação.

| Entrega | Escopo funcional | Módulos documentais / dependências |
|---|---|---|
| S01 | Organização das unidades, equipes, salas e territórios | M01 + fundação M08/M18. Governança M03 mapa, health_units, health_teams, health_rooms, territory_microareas. |
| S02 | Identidade canônica e cadastro domiciliar, família, cidadão e profissional; relacionar contas a profissional por confirmação explícita, sem duplicar pessoa; vincular profissional a unidade/equipe/microárea e CBO com vigência | M01/M18; depende S01. CI/CDT; referências CNES/INE/CNS/CBO. |
| S03 | Cinco grupos ACS: reconhecimento, cadastros/movimentações, visitas/agenda, acompanhamentos, busca ativa/demandas; ACE com jornada de inspeção e vigilância separada | M01/M04/M15; depende S02; autorização vigente e offline seguro. |
| S04 | Catálogo de serviços, central de demandas, recepção/agenda e chegada, triagem clínica por profissional, fila e painel por nome conforme política municipal e privacidade | M08/M01; depende S02/S03 e salas S01. Uma demanda/episódio, chamada repetida não cria outro episódio. |
| S05 | Consulta médica/enfermagem, saúde bucal, psicologia/fisioterapia/nutrição, procedimentos, encaminhamentos, cuidado longitudinal, mulher/criança/crônicos | M02/M03/M12/M13. Depende S04. Cada especialidade coleta o próprio ato; não duplicar prontuário ou dar acesso indiscriminado. |
| S06 | Vacinação e farmácia: registro assistencial, lote/validade e movimentação de estoque; exames/laboratório, especialistas, regulação, transporte e retorno | M05/M09/M10/M11/M19; depende fluxo S04/S05. RNDS/RIA e pactuação a confirmar por contrato. |
| S07 | Vigilâncias epidemiológica, sanitária e ambiental; notificações/auditoria, ações coletivas e linhas de cuidado integradas | M04/M14/M15. |
| S08 | Indicadores e cofinanciamento; exportação com versões, rejeições e reprocessamento; planejamento, transparência, orçamento, patrimônio, escalas, conselho e SAM | M06/M07/M16–M21. Financeiro contábil somente com origem real. SAM consome métricas autorizadas agregadas. |

## S01 — escopo implementado nesta versão
Reutiliza as tabelas municipal_service_units (Governança), health_units (CNES), health_teams (INE), health_rooms (destino de chamada), territory_microareas e territory_lot_microareas (M02/M03). Único vínculo novo: health_team_microareas, vigência e histórico, FK composta equipe/unidade e um vínculo atual por microárea. Não cria novas pessoas ou profissionais; a vinculação profissional com identidade canônica será S02, usando health_professionals e health_professional_postings existentes.
- CNES (7 dígitos) e INE (10 dígitos) são opcionais enquanto não confirmados. Não se inventa código. A validação de formato não comprova registro oficial. O usuário percebe pendência e poderá cadastrar quando tiver fonte confirmada.
- Administrador geral ou secretário integral da Saúde com vínculos institucionais válidos configuram unidades, registram/renomeiam equipes/salas, criam microárea canônica e organizam responsabilidade territorial. Secretário não cria unidade municipal; usa as existentes. O administrador pode voltar à Governança para cadastrá-las.
- Vínculo territorial exige confirmação; transferência/retirada preserva histórico e motivo. Se houver lotação profissional vigente ou futura incompatível, a mudança não ocorre silenciosamente. Não se transfere lotes, prontuários ou profissionais automaticamente.
- Nenhuma permissão clínica é concedida. Módulo aparece no Espaço MIA como quatro jornadas administrativas da Saúde por competência do contexto: unidade, equipe, sala, microárea. O mapa permanece fonte territorial.
- Não altera dados do backend legado ou recria entidades antigas. O S01 não inclui execução clínica, cadastro de cidadão/profissional, assinatura, exportações ou operação de ACS.

## Reaproveitamento comprovado do legado
Consulta somente de estrutura no backend de referência (não consultados registros). As antigas tabelas health_microareas, health_microarea_lot_links, health_professional_assignments e health_teams históricas seguem intactas. Códigos de referência locais:
- 20261224135613_20261224011636_saude_organizacao_escopo_municipal.sql: equipe pertence ao estabelecimento, escopo institucional, vínculos com vigência e prevenção de desativação/movimentação com dependências.
- 20261224135916_20261224020046_saude_microareas_lotes_acs.sql: área pertence à equipe, proteção dos vínculos profissionais vigentes/futuros, histórico e não alteração silenciosa dos lotes. Adaptação PU preserva a mesma regra usando a microárea canônica e a FK equipe/unidade, sem copiar o antigo modelo SaaS ou as funções de autorização legadas.
- As provas de ACS, central de demandas, recepção, triagem, vacinas RNDS/RIA, odontologia, especialidades, farmácia, exames, regulação e transporte permanecem materiais de referência de negócio para S02–S07; cada contrato deve ser adaptado e novamente testado no banco Prefeitura Única. Não declarar compatibilidade por ter funcionado no SaaS.
