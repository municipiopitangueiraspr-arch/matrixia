# Espaço MIA — catálogo e interpretação determinística

O catálogo consolida registros distribuídos por domínio. Um registro descreve
uma navegação autorizada; não é autorização, nem ferramenta de execução. Novos
domínios fornecem listas imutáveis de `MiaIntent` e são registrados em
`catalogue.ts`. IDs duplicados são removidos de forma fail-closed. Somente
operacional, parcial e administrativa com todas as capacidades explícitas,
e compatibilidade de conexão, entram na lista disponível.

`resolver.ts` não chama IA, serviços externos, RPCs, armazenamento ou
analytics. Normaliza Unicode, acentos e caixa, compara expressões e tokens,
tolera plural e erros pequenos, classifica relevância e usa somente um ID
recente como desempate limitado. Correspondências inequívocas e navegação
segura podem abrir diretamente. Palavras isoladas ambíguas, confiança
intermediária e ações explicitamente confirmáveis apresentam opções; baixa
confiança ou melhor alvo indisponível gera esclarecimento genérico sem
revelar funcionalidades restritas. Nenhum resultado representa gravação.

Extrai parâmetros transitórios declarados no contrato do destino: número de
pedido, fornecedor, logradouro e número. Alternativas só recebem parâmetros
comuns. O componente consumidor deve descartá-los na saída da atividade e
revalidar as permissões antes de navegar; os RPCs do destino continuam
autorizando as operações. Não guardar texto de consultas no histórico.
Números identificadores pessoais após CPF/CNS e credenciais declaradas
explicitamente são rejeitados, não encaminhados.

`extensions.ts` define a interface de propostas de um eventual provedor
de IA, com cancelamento, tempo-limite, indisponibilidade e retorno
determinístico. Não há provedor instalado. Futuras respostas devem ser
validadas contra a lista atual de IDs e esquema de parâmetros; não executar
texto, SQL ou comandos do modelo. O contrato de automações prevê referência
de evento, gatilho, condição, ação, versão, dependências, autorização,
confirmação explícita, trilha e resultado retornado pelo backend. Não é um
motor de automações; não há agendamento ou execução nesta entrega.
