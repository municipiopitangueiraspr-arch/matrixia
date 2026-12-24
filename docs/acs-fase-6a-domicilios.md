# Fase 6A — Domicílio canônico compartilhado

A fase 6 é interna e ainda não representa a conclusão do Grupo 2.
A migration `20261224030532_acs_cadastro_domiciliar_canonico.sql` acrescenta
identidade de edificação e escopo institucional/territorial ao cadastro
compartilhado `public.census_households`. Mantêm-se UUIDs e campos de endereço
e moradia preexistentes. Não há novo cadastro de domicílios paralelo.

## Regras

- Linhas antigas continuam a exigir o lote de mapa legado. Linhas canônicas
  usam lote permanente municipal + edificação permanente + referência
  de unidade e município mapeado. Não inventar lote legado para resolver
  um FK. O vínculo inicial é único por edificação/referência de unidade
  ativa; múltiplas unidades por edificação são representáveis.
- Nenhum registro legado é convertido, removido ou movido nesta migration.
  Havendo domicílio legado ativo já associado ao mesmo lote estável ou
  ao mapa legado revisado correspondente, bloquear nova criação até
  revisão. Registros sem vínculo físico ainda precisam de reconciliação
  explícita, não inferir associação pelo endereço.
- Novo cadastro e atualização usam sessão ACS, atribuição vigente,
  município, microárea, edificação residencial elegível, versão
  cartográfica para iniciar, versão domiciliar para atualizar e
  idempotência de operação. A confirmação grava o domicílio e encerra a
  jornada na mesma transação. Após efetivação, respostas do rascunho são
  apagadas e o resultado pode ser confirmado novamente sem duplicar.
- O rascunho R2 pergunta referência de moradia, logradouro, número,
  complemento, bairro/localidade, CEP opcional, tipo, condição de
  ocupação, material, água/tratamento, esgoto, sanitário, energia, resíduos
  e moradores declarados. As categorias internas foram confrontadas
  com `census_attribute_catalog` somente leitura: não converter “FOSSA”
  antiga em tipo específico. R1 não é confirmável. R2 é **interno**, sem
  promessa de exportação oficial. Coleta desconhecida permanece explícita.
- Políticas antigas continuam valendo para **linhas legadas de não ACS**.
  Domicílios canônicos e ACS não usam CRUD direto; RPCs próprias. A
  função antiga que exige mapa legado continua acionada somente para
  linhas legadas. As funções de preparo e validação de atributos
  preexistentes continuam executando. A trilha legada preserva o histórico
  velho; antes/depois de domicílio canônico fica na auditoria privada.
- No mapa, edificação residencial abre lista de domicílios autorizados:
  cadastrar outro ou atualizar existente. Na atualização, entrevista
  pré-populada pelo servidor, revisão explícita e confirmação; sem
  confirmação, rascunho permanece rascunho. Sem internet, esconder a
  lista de domicílios e não persistir dados pessoais no navegador.

## Escopo futuro do Grupo 2

6B: famílias e membros com `pessoas` como mestre, reusar
`census_families` e `census_family_members`; ausência de CPF/CNS, revisão
de identidade, responsável, entrada/saída, transferências, confirmação
de óbito. Projetar progresso real de etapas 1/2, e consulta pelo gestor
com escopo. A política de acesso ao Censo legado, views, funções definer
e operações multi-perfil ainda precisa ser abrangida na revisão final.
O módulo antigo de Censo pode não exibir novas linhas sem lote legado;
adaptar as consultas ao identificador permanente, não introduzir
linhas duplicadas nem reabrir ACL de dados pessoais.

## Testes

`cd scripts/territorio-fase1 && npm run test:acs-domicilios`
executa 20 verificações sintéticas: R2, confirmação e retentativa,
duas unidades, duplicidade, alteração otimista, ACL, isolamento,
auditoria e gate legado. Fixture reproduz contratos mínimos, não
a instância municipal completa. Teste pgTAP de metadados fornecido,
sujeito a homologação independente na versão municipal. Nenhuma
alteração remota, nenhum envio de pacote parcial.
