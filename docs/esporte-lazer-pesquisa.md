# Secretaria de Esporte e Lazer — catálogo de módulos

> **Status:** pesquisa, implementação e publicação concluídas. O commit `248bab0` foi publicado no workflow Pages `46683506413`; a página e o bundle responderam HTTP 200, com o catálogo presente no bundle. A tela separa Esporte e Lazer de Cultura e Turismo. Os cards são um catálogo inicial, não indicam módulos operacionais, integrações ou adesões já ativas.

## Base e condicionantes

O relatório municipal de apoio trata cultura, esporte, lazer e turismo em conjunto para mapear sistemas e obrigações de informação. Para Esporte, ele identifica o Sinesp/SNIIE e o GEEM como condicionais à adesão municipal, o PROESPORTE como dependente de edital e projeto, o SIT como ligado a transferências voluntárias e o SIM-AM como remessa transversal de orçamento, contabilidade, patrimônio, obras e contratos. O relatório também registra lacunas que dependem de confirmação local, sem inferir adesões, recursos, entidades ou estruturas existentes. [1]

A Lei Geral do Esporte prevê que o Sinesp integre os entes que aderirem e condiciona por lei própria a esses aderentes certas disposições do Título I sobre órgãos, fundos, planos e programas. Ela descreve competências municipais relacionadas à execução de políticas esportivas, instalações e profissionais, avaliação de plano municipal e contribuição de dados ao SNIIE. Assim, o card sobre plano e indicadores deve permanecer explicitamente condicionado à confirmação de adesão local; não se deve apresentar um formulário GEEM obrigatório para todos os municípios. [2]

O GEEM é um instrumento de coleta e diagnóstico de gestão esportiva, com seis dimensões: dados da entidade, recursos humanos, instalações, cultura esportiva, ações e governança. A página da UFPR também o organiza pelos níveis de formação, excelência e esporte para toda a vida. O preenchimento e os dados de GEEM não são uma integração ativa do MatrixIA. [3]

O PROESPORTE é um programa estadual de fomento por projetos e editais. A página oficial admite pessoas jurídicas de direito público da administração direta e indireta entre os potenciais proponentes, mas a inscrição, seleção, execução e prestação dependem da chamada e do instrumento aplicável. O card não afirma que Pitangueiras participou, foi contemplada ou recebeu recursos. [1] [4]

O SIT do TCE-PR trata de prestação de informações relacionada a transferências voluntárias estaduais e municipais. Por isso, a tela deve relacioná-lo a instrumento/transferência existente, não a todo evento, atividade ou gasto esportivo. Prazos e preenchimentos concretos devem seguir as normas e instruções vigentes para cada instrumento. [1] [5]

## Catálogo proposto

A tela terá sete entradas próprias, em quatro grupos, mais o atalho compartilhado de Administração e Finanças:

- **Programas e participação:** Atividades e programas esportivos; Lazer comunitário e esporte inclusivo. Descrevem serviços e ações somente conforme a oferta e a responsabilidade municipal.
- **Comunidade esportiva e eventos:** Atletas, equipes e entidades; Eventos e competições municipais. O cadastro de pessoas deve referenciar a tabela compartilhada **Pessoa**; equipes e organizações são registros próprios, sem duplicar identidade pessoal.
- **Estrutura e planejamento:** Espaços, quadras e equipamentos; Planejamento e indicadores esportivos. Inventário e manutenção se limitam a espaços sob responsabilidade municipal. Sinesp/SNIIE/GEEM aparecem somente como condicionais à adesão municipal formal.
- **Fomento e obrigações:** Projetos, recursos e prestação de contas. PROESPORTE, SIT e outros instrumentos dependem de edital, projeto, transferência ou obrigação concreta; a tela não deve sugerir repasses ativos.
- **Gestão e integração:** atalho compartilhado **Gestão de Saldos, Pedidos e Entregas**, com retorno ao catálogo esportivo.

O acesso à Secretaria de Esporte e Lazer deve permanecer separado do card **Cultura e Turismo** já existente. Como todo o MatrixIA começa com zero dados e sem importação histórica, esta entrega não cria cadastros, fixtures, integrações nem altera o Supabase. Os módulos ainda não implementados devem avisar que serão disponibilizados futuramente.

## Referências

[1]: https://docs.google.com/document/d/1fzL6127e2bYki80T9g2w2kgIYET0eu-R/edit "Relatório municipal de apoio: Cultura, esporte, lazer e turismo — obrigações municipais de informação"
[2]: https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2023/lei/l14597.htm "Lei nº 14.597/2023 — Lei Geral do Esporte"
[3]: https://ipie.ufpr.br/geem/ "UFPR/IPIE — Gestão do Esporte nos Estados e Municípios"
[4]: https://www.esporte.pr.gov.br/Pagina/Proesporte-Lei-de-Incentivo-Edital-06 "Secretaria do Esporte do Paraná — PROESPORTE, Edital 06"
[5]: https://www.tce.pr.gov.br/conteudo/resolucao-n-140-de-18-de-agosto-de-2026.htm "TCE-PR — Resolução nº 140/2026 sobre transferências voluntárias e SIT"
