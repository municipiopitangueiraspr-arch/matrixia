# Saúde S03.2 — Cadastros da minha microárea
Incremento da Prefeitura Única. A finalidade é transformar o cadastro administrativo S02 em trabalho territorial do ACS, preservando person_master, territory_households, families e os vínculos com vigência. Não adota novo cadastro de cidadão.

## Competência
- Jornada G03 própria `saude.acs.cadastros` v1, rótulo **ACS: cadastros da microárea**. O administrador prepara, publica e disponibiliza à unidade da Saúde; o secretário atribui e confirma ao ACS. A jornada anterior de visitas não concede esta nova competência.
- O backend exige a mesma origem funcional, identificação profissional, CBO 515105, unidade/equipe/microárea vigente e atribuição G03 válida. Revogação encerra a competência, inclusive quando o cliente conhece identificadores anteriomente exibidos.
- O mapa vigente e as duas camadas compartilhadas são pré-requisitos; apenas lotes presentes na microárea. A edificação precisa ser validada no mapa, inteiramente contida no lote e não associada a outro lote ou com cobertura ambígua. Contornos duvidosos ficam fora desta rodada, sem alterar DXF.

## Jornada operacional
1. **Classificar lote** — residencial, misto, comercial, terreno vazio, público, outro, a conferir. Não se altera para não residencial se já existe moradia cadastrada. Vínculo de classificação anterior fica histórico.
2. **Cadastrar/atualizar domicílio** — edificação canônica, identificação da moradia, endereço e campos habitacionais/saneamento da S02; revision e motivo de alteração. Sem inventar número, CEP ou características.
3. **Cadastrar família** — cria atomicamente responsável e família, com residência atual no domicílio. **Incluir novo integrante** — valida documento/identidade, cria pessoa e vínculo na mesma transação. Sem CPF/CNS, identidade permanece pendente; CPF/CNS têm dígitos validados e conflitos são remetidos à gestão sem retornar dados de outra área.
4. **Atualizar cidadão**, **transferir integrante**, **mudar residência**, **revisar responsável/parentescos** e **registrar saída**. Apenas destinos atuais da microárea autorizada, histórico preservado, saída não apaga a pessoa. A troca de CPF/CNS continua sendo responsabilidade da gestão. Alteração de identidade não pode resultar em cadastro duplicado.
5. **Solicitar revisão** — a Secretaria recebe a solicitação privada, revisa pelo cadastro administrativo existente e pode devolver com orientação ou concluir após comprovar a identidade e o vínculo regularizado. O ACS acompanha o resultado enquanto tem competência. Não há junção ou transferência automática entre áreas.

## Experiência
Mapa e lista de lotes, fichas de domicílio e família recolhíveis, edição guiada contextual. Na gravação incerta, verificar recibo ou encerrar intenção antes de nova tentativa. Nenhum dado pessoal é armazenado de forma persistente no cliente. Cadastro não equivale à validação de documentos por órgão externo, certificação ou exportação SUS.

## Limites desta rodada
Não incorpora ainda a coleta clínica/socioassistencial completa das fichas oficiais, acompanhamento de condições, barreiras, demanda clínica, busca ativa integrada, confirmação de óbito, operação offline ou ACE. A gestão resolve transferências entre microáreas via cadastros existentes e revisão, não unificação de identidade automática. Homologação remota autenticada pela equipe ainda necessária.
