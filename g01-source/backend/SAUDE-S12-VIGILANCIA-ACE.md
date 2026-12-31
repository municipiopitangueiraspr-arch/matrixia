# MatrixIA Prefeitura Única — S12: Vigilância territorial e endemias

## Jornada do ACE
O servidor recebe a jornada `saude.ace.territorio_vigilancia.v1` por publicação institucional, oferta, atribuição explícita do secretário, conta ativa, vínculo profissional com CBO 515140 e lotação/equipe/microárea vigentes. ACS (515105), administrador, prefeito e demais perfis não recebem a atividade automaticamente. A lotação é independente da concessão do ACS; a cartografia compartilhada e o cadastro de microáreas são reutilizados, sem cópia do mapa.

A mesa apresenta apenas lotes da área vigente, no mapa publicado e compartilhado à Saúde. Busca por número, registro e texto do mapa; seleção por elemento ou lista. Exibe status da última inspeção e pendências, sem nomes de moradores, CPF, CNS, prontuário ou classificação clínica. O verde indica inspeção registrada e o laranja retorno pendente, não risco entomológico.

### Inspeção factual
- Data civil e turno, tipo de imóvel observado, atividade (rotina, ponto estratégico, levantamento, monitoramento, retorno ou orientação), visita compartilhada, lote e edificação opcional da publicação atual.
- Desfecho realizado, ausente, recusado ou não localizado. Ausência exige motivo e retorno; não gera achado negativo nem ação fictícia.
- Quando realizada, registra se houve avaliação, achado suspeito/observado ou nenhum achado entre recipientes efetivamente examinados; categoria, quantidade examinada e quantidade com achados. Não determina automaticamente a espécie, risco, tratamento, dose ou produto.
- Ações de orientação, controle mecânico, tratamento focal factual, encaminhamento ou outra ação são registros do que o responsável realizou, não recomendações.
- Retorno vinculado à inspeção original; reprogramação/cancelamento com motivo, conclusão somente por inspeção realizada e correspondente ao lote/edificação. Repetições usam recibo canônico e revisão; ausência nunca substitui inspeção concluída.

A classificação do imóvel conserva correspondência conceitual com VD: domicílio 01, comércio 02, terreno 03, ponto estratégico 04, escola 05, creche 06, abrigo 07, instituição de longa permanência 08, unidade prisional 09, unidade socioeducativa 10, delegacia 11, religioso 12 e outro 99. Público/a conferir são estados locais a harmonizar antes de exportar. Não há exportação LEDI certificada.

### Monitoramento e análise entomológica
Ponto de monitoramento por ovitrampa referenciado no lote/edificação, código único, referência do local e autorização documentada conferida. O ACE registra a instalação informada, identificação única da amostra e data de coleta definida pela equipe (sem prescrever método físico). Coleta confirmada, não localizada ou inválida, com data factual; não há resultado de laboratório antes de coleta confirmada. Um ciclo em aberto por ponto; desativação exige fechar a pendência.

Jornada separada `saude.vigilancia.entomologia.v1` (recorte inicial de profissionais 221205 e 223415, vínculo e atribuição explícita na unidade). O profissional designado para essa análise recebe amostras coletadas na sua unidade; não recebe as referências sensíveis do local, autorização do imóvel ou prontuário. Registra resultado documental, data, contagem efetiva de ovos ou invalidação motivada. Retificação preserva versões; zero ovos, amostra sem análise e amostra inválida são situações diferentes. Contagem não identifica espécie ou forma de intervenção. O ACE autorizado acompanha o resultado no ponto da própria área.

### Integração e limites
A tabela canônica `public.ace_inspections` e seu registro de operação `census_ace_operations` são reutilizados. Acrescentadas estruturas de histórico de retorno e pontos/ciclos/resultados de monitoramento. FKs preservam identidade cartográfica, temporal, lote, unidade e resultado; RLS ativa. Em alteração do mapa, gravações com versão antiga são recusadas. Pontos e pendências removidos da área não são automaticamente transferidos: a gestão deve conferir e reconciliar; DXF e compartilhamento originais nunca são alterados pelo ACE.

A primeira versão não implementa coleta nominal do responsável familiar, assinatura digital de autorização (referência documental), rotas de campo offline, GeoConass ou Conta-Ovos, protocolos de aplicação de produtos, inventário de insumos, índices entomológicos oficiais, LIRAa amostral completo, notificações SINAN ou vigilância epidemiológica/sanitária completa. O tipo de atividade "levantamento" permite registrar fatos, não gera índice oficial. Sem transmissão a sistemas oficiais. A equipe deve homologar com dados fictícios.

## Referências
- [Ministério da Saúde — Vigilância e controle do vetor](https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/a/aedes-aegypti/vigilancia-entomologica).
- [Nota Técnica 3/2025 — monitoramento entomológico com ovitrampas](https://www.gov.br/saude/pt-br/assuntos/saude-de-a-a-z/a/arboviroses/notas-tecnicas/nota-tecnica-no-3-2025-cgarb-dedt-svsa-ms).
- [SESA-PR — monitoramento de arboviroses, 30/04/2026](https://www.saude.pr.gov.br/Noticia/Combate-Parana-monitora-arboviroses-com-sistema-eficiente-e-de-baixo-custo).
- [Ficha Visita Domiciliar e Territorial e-SUS APS v5.3](https://sisaps.saude.gov.br/sistemas/esusaps/assets/files/ficha_v_domiciliar_terr_v5_3-6f9eb908baa643c25dfc4453b8cb052a.pdf).
As referências orientam a coleta factual e a separação entre campo e análise. Não equivalem a homologação oficial dos campos ou a instruções operacionais de controle vetorial.
