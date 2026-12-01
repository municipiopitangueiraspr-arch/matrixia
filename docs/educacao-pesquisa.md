# Secretaria de Educação — catálogo de módulos

> **Status:** catálogo aprovado e tela publicada no GitHub Pages em 01/12/2026 (commit `156304a`; workflow `46676962772`; HTTP 200). Os cards condicionais são entradas de catálogo, não integrações ativas.

## Critério de organização

O catálogo abaixo foi organizado a partir da seção de Educação do *Relatório de mapa de transmissões por secretaria*, da seção correspondente do *Mapa de sistemas estaduais do Paraná* e dos registros da área 02-educacao no *Catálogo Mestre de Sistemas*. Esses documentos distinguem obrigação geral, responsabilidade por atribuição, participação condicional em programas e consulta a dados. Eles não comprovam que cada programa, recurso, conselho, sistema ou integração esteja ativo em Pitangueiras. [1]

A proposta mantém os fluxos separados por responsável e finalidade. Não presume contas, integrações ou dados existentes. O MatrixIA começa vazio, sem importação histórica; dados novos serão inseridos manualmente via SQL. Caso módulos educacionais passem a registrar estudantes, responsáveis ou profissionais, a identidade deve referenciar o cadastro compartilhado de Pessoas, sem duplicar os dados pessoais em tabelas de cada módulo.

## Catálogo recomendado

### Rede escolar e registros

- **Censo Escolar e Situação do Aluno.** As escolas abrangidas declaram seus dados; a Secretaria coordena e acompanha somente as unidades da rede e do sistema sob sua competência. Inclui as etapas de matrícula inicial e, posteriormente, rendimento e movimento. O Censo é obrigatório para as escolas abrangidas, mas a Prefeitura não declara indiscriminadamente dados de escolas estaduais, federais ou privadas fora de sua competência. A frequência do Censo depende do calendário e dos atos de cada ciclo. [2] [3] [4]
- **Frequência do Bolsa Família — Sistema Presença.** Card condicional à participação municipal no programa e à coordenação educacional designada. Abrange apenas estudantes beneficiários elegíveis; não é um módulo de frequência de toda a rede escolar. As escolas apuram a frequência e a coordenação segue o calendário MEC/MDS. [5] [6]
- **Sistemas estaduais de registro e vagas.** Card condicional a solicitação, autorização ou adesão ao SERE/SEGEA e limitado às instituições e ao escopo formalmente autorizado. O GERE+ Paraná deve ser tratado como consulta a indicadores, não como remessa municipal. Nenhuma adoção local está comprovada pelos documentos consultados. [1] [7] [8] [9]
- **Ensino médio público e EPT — SGP/Pé-de-Meia e SISTEC.** Fluxos distintos e condicionais. O Pé-de-Meia/SGP só deve aparecer como operação municipal se houver oferta municipal de ensino médio público e o termo aplicável. O SISTEC só se aplica a unidades autorizadas que ofertem Educação Profissional e Tecnológica abrangida. Nenhum dos dois substitui o Censo Escolar. [10] [11] [12] [13]

### Transporte escolar

- **Transporte escolar: operação e registros.** Organiza estudantes atendidos, escolas, rotas, veículos, condutores, monitores, fornecedores, custos e quilometragem somente para o serviço sob responsabilidade municipal. Separar o cadastro/gestão no SIGET ou no SETE da informação usada para programas estaduais/federais e da prestação financeira. O PETE é relacionado à rede estadual no Paraná; o PNATE é assistência suplementar para alunos elegíveis da educação básica pública rural. Recebimento, execução e prestação de contas dependem do enquadramento e do exercício. [3] [14] [15] [16] [17]

### Financiamento, prestação de contas e planejamento

- **SIOPE/MAVS e SisCACS — MDE, Fundeb e controle social.** O SIOPE é fluxo bimestral do ente, com prazo legal de até 30 dias após o encerramento de cada bimestre. Educação conduz a confirmação das informações educacionais; Contabilidade/Finanças fornece e concilia dados de origem; o CACS-Fundeb mantém atuação autônoma de controle social. O SisCACS é cadastro do conselho, separado da declaração no SIOPE/MAVS. A confirmação de calendário operacional, perfis e situação local do conselho ainda é necessária. [18] [19] [20] [21]
- **PNAE e PDDE: execução e prestação de contas.** Card condicional a benefício, recebimento, execução, entidade responsável e exercício. Manter trilhas próprias para alimentação escolar/PNAE e PDDE: perfis EEx/UEx, documentos, compras, prestação e pareceres são diferentes. PDDEWeb é cadastro, não prestação de contas; CAE e CACS-Fundeb têm atribuições distintas. Os canais variam por programa, exercício e perfil, inclusive diante da migração para SiGPC Ágil. [17] [22] [23] [24]
- **Novo PAR/SIMEC e obras educacionais pactuadas.** Card condicional à participação no ciclo, ao instrumento e a eventual recurso ou obra. Diagnóstico e solicitação não significam aprovação nem repasse. Se houver obra pactuada, acompanhar o instrumento e articular evidências técnicas com Obras/Engenharia; não aplicar SIMEC Obras a qualquer obra municipal. [25] [26] [27]

### Gestão e integração

- **Atalho compartilhado: Gestão de Saldos, Pedidos e Entregas.** Mantido separado dos módulos próprios da Educação, como nas demais secretarias. É um acesso ao módulo central existente, sem pressupor saldo, pedido ou histórico educacional.

A proposta contém **oito cards educacionais e um atalho compartilhado**. Os cards condicionais devem ter etiquetas visíveis, como “Se houver adesão”, “Conforme oferta” ou “Por recurso/instrumento”. Se um card for aprovado sem seu fluxo operacional estar implementado, deve funcionar como entrada de catálogo e não ser apresentado como serviço ativo.

## Confirmações locais antes de ativar fluxos

Antes de configurar prazos ou formulários, confirmar: quais unidades e etapas pertencem à rede municipal e quem declara/conferirá o Censo; participação municipal no PBF e responsável pelo Sistema Presença; eventual solicitação/adesão a SERE/SEGEA; oferta municipal de ensino médio ou EPT; redes, rotas e frota sob operação municipal e recursos efetivamente recebidos; papéis locais de Educação, Finanças/Contabilidade e CACS-Fundeb no SIOPE/MAVS; execução de PNAE/PDDE e entidades envolvidas; e participação no PAR, termos ou obras FNDE ativos. Sem confirmação, manter o item condicional e sem automação.

## Referências

[1]: https://drive.google.com/drive/folders/1PwF9d8jV51Kc1O2HZFaI7xM0bDFwD2nB?usp=sharing "Pasta de documentos de apoio fornecida pelo usuário"
[2]: https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2008/decreto/d6425.htm "Decreto nº 6.425/2008 — Censo Escolar"
[3]: https://www.planalto.gov.br/ccivil_03/leis/l9394.htm "Lei nº 9.394/1996 — Lei de Diretrizes e Bases da Educação"
[4]: https://www.gov.br/inep/pt-br/areas-de-atuacao/pesquisas-estatisticas-e-indicadores/censo-escolar/etapas-da-coleta "INEP — Etapas da Coleta do Censo Escolar"
[5]: https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2023/lei/l14601.htm "Lei nº 14.601/2023 — Programa Bolsa Família"
[6]: https://in.gov.br/web/dou/-/portaria-interministerial-mec/mds-n-12-de-17-de-dezembro-de-2025-676171528 "Portaria Interministerial MEC/MDS nº 12/2025 — frequência escolar"
[7]: https://nrecampomourao.educacao.pr.gov.br/carta-servicos/registro-escolar "SEED-PR — serviço de cadastramento do SERE"
[8]: https://www.educacao.pr.gov.br/Noticia/Sistema-de-georreferenciamento-para-matriculas-sera-usado-em-seis-municipios-em-2026 "SEED-PR — SEGEA e municípios participantes em 2026"
[9]: https://www.educacao.pr.gov.br/Noticia/Parana-lanca-nova-ferramenta-para-fortalecer-gestao-e-ampliar-resultados-na-educacao "SEED-PR — GERE+ Paraná"
[10]: https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2024/lei/l14818.htm "Lei nº 14.818/2024 — Programa Pé-de-Meia"
[11]: https://www.gov.br/mec/pt-br/acesso-a-informacao/perguntas-frequentes/pe-de-meia/sou-gestor-de-uma-rede-de-ensino "MEC — Pé-de-Meia para gestores de rede"
[12]: https://www.gov.br/mec/pt-br/acesso-a-informacao/perguntas-frequentes/sistec "MEC — Perguntas frequentes do SISTEC"
[13]: https://www.in.gov.br/en/web/dou/-/portaria-n-31-de-18-de-janeiro-de-2022-374986642 "Portaria MEC nº 31/2022 — SISTEC"
[14]: https://www.fundepar.pr.gov.br/Pagina/Programa-Estadual-de-Transporte-Escolar "Fundepar — Programa Estadual de Transporte Escolar"
[15]: https://www.fundepar.pr.gov.br/Pagina/Sistema-de-Gestao-do-Transporte-Escolar "Fundepar — SIGET"
[16]: https://www.planalto.gov.br/ccivil_03/_ato2004-2006/2004/lei/l10.880.htm "Lei nº 10.880/2004 — PNATE"
[17]: https://www.gov.br/fnde/pt-br/acesso-a-informacao/legislacao/resolucoes/2026/resolucao-cd-fnde-no-15-de-03-de-setembro-de-2026/@@download/file "FNDE — Resolução CD/FNDE nº 15/2026 e SiGPC Ágil"
[18]: https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2020/lei/l14113.htm "Lei nº 14.113/2020 — Fundeb"
[19]: https://www.gov.br/fnde/pt-br/assuntos/sistemas/siope "FNDE — SIOPE"
[20]: https://www.gov.br/fnde/pt-br/assuntos/sistemas/siope/sobre-o-mavs "FNDE — MAVS"
[21]: https://www.gov.br/fnde/pt-br/assuntos/sistemas/cacs-fundeb "FNDE — SisCACS"
[22]: https://www.planalto.gov.br/ccivil_03/_ato2007-2010/2009/lei/l11947.htm "Lei nº 11.947/2009 — PNAE e PDDE"
[23]: https://www.gov.br/fnde/pt-br/acesso-a-informacao/legislacao/resolucoes/2026/resolucao-cd_fnde-no-4-de-26-de-fevereiro-de-2026.pdf/@@download/file "FNDE — Resolução CD/FNDE nº 4/2026, PNAE"
[24]: https://www.gov.br/fnde/pt-br/assuntos/sistemas/pddeweb "FNDE — PDDEWeb"
[25]: https://www.gov.br/mec/pt-br/novo-par "MEC — Novo PAR"
[26]: https://www.planalto.gov.br/ccivil_03/leis/l12695.htm "Lei nº 12.695/2012 — PAR e apoio voluntário"
[27]: https://www.gov.br/mec/pt-br/assuntos/noticias/2026/novembro/mec-lanca-novo-ambiente-de-monitoramento-do-novo-par "MEC — ambiente de monitoramento do Novo PAR"
