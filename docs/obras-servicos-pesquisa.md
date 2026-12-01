# Secretaria de Obras e Serviços Públicos — pesquisa e critérios do catálogo

## Evidências relevantes

Os documentos municipais de apoio apontam como prioridade de prestação de contas o módulo de Obras do SIM-AM/TCE-PR. O Tribunal orienta que entidades municipais paranaenses estabeleçam procedimentos formais para enviar dados corretos e no prazo, incluindo documentação mensal de execução contratual e localização da obra, como endereço e coordenadas geográficas. O SIM-AM também recebe dados de execução orçamentária e financeira, cadastro e acompanhamento de obras, licitações e contratos, bens e consumo de combustíveis. Isso fundamenta um espaço de acompanhamento e preparação de informações, mas não prova que a Secretaria de Obras seja a responsável direta pela remessa nem que exista integração automatizada com o TCE-PR. [1] [2] [3] [4]

O relatório municipal de Urbanismo enumera registros de obra potencialmente relacionados a licitação, contrato, ação orçamentária, empenho, localização, ART/RRT, orçamento, medições, fotos, recebimento e paralisação. Ele ressalva que os campos e a obrigatoriedade do leiaute corrente ainda precisam ser confirmados. O mapa municipal dos sistemas estaduais também descreve os fluxos SIM-AM, Mural de Licitações e SIT como finalidades distintas; SIT depende de transferência abrangida e o Mural de processo de contratação aplicável. O módulo de Obras do MatrixIA não deve substituir esses sistemas nem prometer transmissão de dados sem especificação e autorização confirmadas. [4] [5] [12]

Os documentos de transferências e o portal oficial do Transferegov distinguem projetos e obras associados a instrumentos de transferências dos demais investimentos municipais. Transferegov, SIT, Obrasgov/CIPI e sistemas setoriais como SIMEC ou SISMOB só devem ser citados quando a fonte do recurso, o instrumento, o objeto e o papel municipal os tornarem pertinentes. Obras pactuadas de Educação ou Saúde permanecem vinculadas aos módulos e às responsabilidades dessas secretarias; Obras/Engenharia pode prestar apoio técnico sem assumir automaticamente a titularidade do sistema setorial. [6] [7] [8]

Para engenharia, o SINAPI é mantido por CAIXA e IBGE e funciona como referência de custos de obras e serviços de engenharia. A CAIXA disponibiliza composições, insumos, relatórios e documentação técnica para consulta; isso não equivale a cadastro de obra ou sistema de remessa municipal. Assim, o catálogo pode prever orçamento e consulta de referência de custos, sem alegar integração ativa ou obrigação universal de uso em qualquer obra. [9] [4]

Os documentos também mencionam saneamento, drenagem e resíduos. SINISA, SINIR e o sistema paranaense CONTABILIZANDO RESÍDUOS/RSU envolvem informações de planejamento, serviços, operadores, infraestrutura, custos e destinação, mas a responsabilidade depende do papel municipal como titular, prestador, regulador ou declarante, além das regras e formulários vigentes. Por isso, o catálogo agrupa esses temas sob uma capacidade futura e condicionada, não como prova de que Obras opere todos esses serviços ou sistemas em Pitangueiras. [4] [10] [11]

O documento municipal de Gestão de Frotas é uma especificação/proposta de sistema transversal. Ele prevê cadastro de veículos e máquinas, abastecimento e conferência, mas não comprova implantação, frota atribuída à Secretaria de Obras, contrato ou operação ativa. Considerar um card de frota é útil apenas como escopo condicional e compartilhável entre secretarias. [13] A planilha municipal de indicadores/obrigações examinada não continha informações preenchidas que pudessem sustentar novos módulos; portanto, ela não foi usada como evidência substantiva.

## Critérios aplicados à tela

O catálogo inicial terá oito entradas próprias, organizadas em quatro grupos: **Engenharia e execução** (Projetos, Engenharia e Orçamentos; Obras, Contratos e Acompanhamento; Fiscalização, Medições e Recebimentos); **Serviços urbanos** (Manutenção Urbana e Zeladoria; Saneamento, Drenagem e Resíduos); **Obrigações e recursos** (Registros e Obrigações do TCE-PR; Transferências e Obras Pactuadas); e **Ativos municipais** (Frota, Máquinas e Equipamentos). Haverá ainda o atalho compartilhado **Gestão de Saldos, Pedidos e Entregas**, que abre a Central existente e deve retornar ao catálogo de Obras.

A tela identifica esses itens como catálogo inicial e disponibilidade futura. Os cards não afirmam que cadastros, dados históricos, obras, contratos, recursos, serviços ou integrações estejam ativos. SIM-AM/Mural têm escopo e leiautes sujeitos às regras do TCE-PR; SIT, Transferegov, Obrasgov/CIPI e sistemas setoriais são condicionais a instrumento, serviço e papel municipal; SINAPI é referência de custos; SINISA/SINIR dependem das atribuições e serviços locais; frota depende de vínculo e responsabilidade administrativa confirmados.

O escopo não duplica Planejamento e Urbanismo, Segurança Pública e Trânsito, Transporte, Educação, Saúde, Cultura e Turismo, Esporte e Lazer ou a Central de Compras. Planejamento territorial, zoneamento e licenciamento pertencem ao escopo próprio de Planejamento e Urbanismo. Obras educacionais e de saúde exigem coordenação técnica com as secretarias setoriais e seus instrumentos. Contratações continuam relacionadas à Central compartilhada, sem uma segunda implementação de compras.

A MatrixIA começa com zero dados e sem importação histórica. Esta entrega não altera banco, schema, migrations ou dados e não cria fixtures. Se módulos futuros registrarem pessoas físicas — servidores, fiscais ou equipes — devem referenciar a tabela compartilhada **Pessoa**, sem duplicar sua identidade em tabelas de Obras.

## Referências

[1]: https://www.tce.pr.gov.br/noticias/tce-pr-reforca-obrigacao-de-envio-completo-de-dados-sobre-obras-publicas-ao-sim/12410/N.htm "TCE-PR reforça obrigação de envio completo de dados sobre obras públicas ao SIM"
[2]: https://www.tce.pr.gov.br/fiscalizado/sim-sistema-de-informacoes-municipais/ "TCE-PR SIM-AM - Sistema de Informação Municipal - Acompanhamento Mensal"
[3]: https://www.tce.pr.gov.br/noticias/tce-pr-audita-municipios-que-nao-registram-dados-de-obras-publicas-em-sistema-da-corte.htm "TCE-PR audita municípios que não registram dados de obras públicas"
[4]: https://drive.google.com/file/d/1_1zUX3_NhAjD3DqACz4HH6S7eN3c3kbZ/view "Relatório municipal 12 - Urbanismo, obras, engenharia, saneamento e cidades"
[5]: https://drive.google.com/file/d/1XcnJ3k7hHXSRMTma2GF4fJsoa0NM7PD2/view "Relatório municipal 10 - TCE-PR e obrigações"
[6]: https://drive.google.com/file/d/1tFqKroXjhyXrBpBrlLGTTa8vUux8DD3s/view "Relatório municipal 08 - Transferências, convênios e prestações de contas"
[7]: https://drive.google.com/file/d/1rx4t8CVQLgt8sSLCOHQ24ikqzg4eL5tk/view "Relatório geral municipal de transmissões por secretaria"
[8]: https://www.gov.br/transferegov/pt-br/sobre/apis-integracao/sistemas-de-obras "Transferegov.br - Módulo de Obras e sistemas externos integrados"
[9]: https://www.caixa.gov.br/poder-publico/modernizacao-gestao/sinapi/Paginas/default.aspx "CAIXA - Sistema Nacional de Pesquisa de Custos e Índices da Construção Civil"
[10]: https://drive.google.com/file/d/1ImCKbe8G2dRxcwI718pZ2TArTsC8L5O-/view "Relatório municipal 18 - Outras obrigações transversais"
[11]: https://drive.google.com/file/d/1CSkd_8REtYHNDubvvQT4Ih0waLKMnbCk/view "Relatório municipal 09 - Sistemas e obrigações do Paraná"
[12]: https://drive.google.com/file/d/1sd66WBmu-CWy4k30IHOjZlJLz9rPSN7x/view "Mapa municipal de sistemas estaduais e dados municipais"
[13]: https://drive.google.com/file/d/10MoNvj5-AYzVNKwzy9BOqXApyZSQPJG5/view "Módulo de Gestão de Frotas Municipal v2.0"
