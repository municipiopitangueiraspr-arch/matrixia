# Plano R2 — Auditoria Fase 1 rodada 2 (Codex)

Fonte: /home/ubuntu/upload/MatrixIA-Auditoria-Fase-1-R2.md (baixado do Drive folder 1yKVLzw8ow55F1qhgLckovHQRzJ73XDUw, arquivo 1JxsfMqzi-y6_i52E5mqXecuwXKtkCtCy).
Commit auditado: 870b0b34037772de73f456e9c8818a3814260f81. Workflows 51852845878 e 51853125075 success. 661 testes/114 arquivos. Erro original (outra pessoa pré-selecionada) NÃO se repetiu. Manter avanço por escolha explícita e ligação de acompanhamento. Não alterar laboratório MIA. Não avançar Fase 2.

## Cenário 1 — Contexto municipal assíncrono
- HealthDemandPanel monta DemandFlow quando userId chega, antes de health_acs_field_context concluir. DemandFlow lê rascunho só na montagem (useEffect []). Quando município chega depois, rascunho legítimo fica incompatível.
- Reprodução do auditor: draft p-joao/mun-1; render municipalityId:null; render municipalityId:'mun-1'; expect 'Rascunho retomado' FALHOU.
- Correção: aguardar contexto válido antes de ler/gravar; tratar falha e troca de sessão sem sobrescrever; retomada explícita testada (oferta+aceite) se adotada. Cobrir os dois componentes de entrada (DemandRunner e DemandEntryFlow) com RPC atrasada, falha e mudança de município.

## Cenário 2 — Busca manual sem seleção prévia
- draftMock.draft=baseDraft() (outra-pessoa, svc-odonto rev2, 'Dor ou desconforto na boca', step2); searchPeople=[]; render initialPerson:null; expect NÃO conter motivo FALHOU (mostrou pessoa+motivo sem confirmar acesso atual).
- Auditor: não comprovou alcançabilidade real nem exposição real; identificar chamadores. Exigir seleção/validação atual da pessoa antes de exibir conteúdo. Se caminho obsoleto, remover retomada insegura mantendo pesquisa autorizada. Testar revogação, ausência de rede e acesso válido.

## Cenário 3 — F1.4
- Continua sem demonstração autenticada. Com perfis autorizados+dados sintéticos: criar, recarregar, mesmo protocolo origem/caixa/histórico, microárea indevida, segundo serviço, evidência anonimizada. Sem sessão: manter pendente, concluir correções independentes. Entregar testes antes/depois, SHA, workflow, estado por ID, separando simulação de homologação. Parar para revisão.

## Estado atual do código (lido em 2026-12-25)
- DemandFlow.tsx: hidratação useEffect [] linhas 209-263; branch manual (sem initialPerson, sem familyCandidates) restaura pessoa/serviço/motivo se resto do contexto coincide (linhas 230-239). persist grava mesmo com municipalityId null (linhas 285-312), sem gate de contexto.
- HealthDemandPanel.tsx: DemandRunner (12-17) e DemandEntryFlow (18-24) montam DemandFlow assim que userId chega, com municipalityId ainda null; RPC health_acs_field_context em seguida, catch silencioso.
- demandDraft.ts (rodada 1): contexto completo + geração anti-corrida; readDemandDraft(userId,municipalityId) valida lease; saveDemandDraft retorna null se cofre indisponível.
- Testes: DemandFlow.test.tsx (10), DemandFlow.audit-repro.test.tsx (11, mock com draftMatchesContext inline).

## Correção planejada
1. DemandFlow: novo prop opcional contextReady?: boolean (default: municipalityId!=null quando não informado?). Melhor: gate interno — enquanto municipalityId==null, NÃO lê/grava rascunho e mostra 'Confirmando contexto…'; hidratação roda quando municipalityId muda de null→valor (efeito dependente), uma única vez por contexto (ref chave userId+municipalityId+contact+followup+personKey). Troca de município no meio: reset seguro sem sobrescrever (descarta estado em memória, reavalia rascunho do novo contexto). Falha de contexto nos painéis: estado de erro visível, não monta fluxo sem município.
2. HealthDemandPanel: DemandRunner/DemandEntryFlow aguardam resolução de health_acs_field_context (sucesso com municipality_id, ou falha explícita) antes de montar DemandFlow; falha → mensagem + Voltar, sem montar fluxo. userId ausente → 'Confirmando seu acesso…'.
3. Busca manual: remover restauração automática de pessoa/serviço/motivo sem initialPerson/candidates. Rascunho existente nesse caminho vira oferta explícita SEM exibir conteúdo: aviso genérico 'há rascunho salvo; escolha a pessoa na busca autorizada para retomá-lo' — e só restaura após seleção atual via busca/candidatos (choosePerson valida: se id == draft.personId e resto do contexto coincide, restaura serviço/motivo/operação; senão limpa). Revogação: searchPeople erro/vazio → nada exibido. Offline: caminho já bloqueia.
4. Testes R2 novos (antes/depois): contexto tardio retoma; contexto tardio com rascunho de outro município não exibe; falha de contexto não monta/grava; troca de município limpa sem sobrescrever; manual sem acesso (search []) não exibe motivo/pessoa; manual com acesso válido + seleção restaura; manual com seleção de outra pessoa não restaura; offline não exibe. Painéis: testar via DemandFlow props contextReady/municipalityId tardio (componente) + lógica dos painéis por inspeção/teste de hook se viável.
5. pnpm test/check/build:static; commit main; acompanhar workflow; atualizar PROGRESSO.md (SHA, workflow, antes/depois, F1.4 pendente separado). Parar na Fase 1.
