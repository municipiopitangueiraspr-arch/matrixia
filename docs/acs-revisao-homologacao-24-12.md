# Revisão corretiva após homologação independente (24/12)

O agente homologador confirmou patch 02 aplicado localmente, 473 testes Vitest, os 26 scripts PGlite, Python, TypeScript/build e smoke Chromium com RPCs simuladas (10/10). Bloqueou publicação por defeitos e gates de histórico, recuperação, banco real e E2E. Nenhum commit, migration ou publicação remota segundo seu relatório. O Dot também não fez alterações remotas.

## Correções locais

- Diretório de pessoas: abertura individual pelo ID de pessoa, contato, complemento, demanda, acompanhamentos e busca ativa. O servidor retorna os IDs exatos do vínculo familiar e integrante; a atualização abre a jornada PESSOA com esses IDs. A família só aparece se o usuário escolher explicitamente abrir sua família (filtrada pela família vinculada), não automaticamente o domicílio inteiro. Se vínculo ou IDs indisponíveis, a tela não tenta uma consulta indefinida nem inicia gravação. Diretório de famílias abre apenas a família selecionada e domicílio usa lote/edificação.
- Fusão legada: bloquear os dois IDs em ordem determinística dentro do contexto municipal, rejeitar pessoa de origem já duplicada sob lock e manter o snapshot/versão únicos. Um retry após sucesso/timeout ambiguamente recebido não produz nova fusão. O cliente recebe erro explícito e deve atualizar/confirmar estado, não repetir fusão. Não altera a proibição de fusão de pessoas com dependências ACS.
- Mensagem e-SUS: somente após confirmação bem-sucedida da RPC, informa “Complemento salvo no servidor da MatrixIA. Não enviado ao e-SUS.” Não equivale à geração de ficha oficial.
- Segurança: RPCs legadas substituídas pela Fase 10C têm referências explícitas e search_path restrito a pg_catalog. A projeção de importação legada exige explícito município canônico ativo e coerente com o contexto tenant; sem mapeamento, falha fechada. A fixture agora exercita segundo tenant, contexto ambíguo, configuração de search_path e repetição da fusão. Necessário validar a instalação real completa e a compatibilidade do Censo legado; não assumir que configuração sintética equivale aos helpers municipais.

As migrations 10A e 10C foram corrigidas em rascunho local, ainda inéditas conforme consulta de histórico. Se qualquer uma tiver sido executada em outro ambiente, não substitua/reaplique; crie correção incremental revisada. O pacote revisado contém as mesmas fases e inclui o prompt consolidado. Não sobrepor checkout staged da revisão anterior: preservar cópia/diff local e aplicar apenas a variante 02 revisada em clone/revisão limpa da main conferida. Não combinar os patches.

## Proveniência

O SHA 0f046d71d44440292a3466619f70fe0cc9c0bcf8 era o commit **sintético local** que empacotava a árvore a0f8981 + 12 blobs adicionados na main real 0b43f671e4490a59c2a7b2cafbdaca119784cd56. Não representava uma revisão GitHub; o nome da evidência anterior era impreciso. O pacote revisado identifica base real e snapshot de verificação separadamente.

## Limites

Os achados de integração, histórico remoto, backup/restore e ambiente-alvo permanecem gates, não aprovados por testes locais. Inventário atualizado é evidência de metadata, não prova de equivalência semântica de SQL, schema e efeitos. O smoke externo anterior usava RPCs simuladas e antecede esta revisão; repetir na revisão atual, além de E2E autenticado, acessibilidade e tablet. Não aplicar migrations ou publicar enquanto bloqueado.
