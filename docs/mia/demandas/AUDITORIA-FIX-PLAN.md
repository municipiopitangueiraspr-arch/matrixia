# Plano de correções — Auditoria Fase 1 (Codex)

Fonte: /home/ubuntu/upload/MatrixIA-Auditoria-Fase-1.md (commit auditado 90729566, Actions 51851427966 success, 650 testes OK).

## Bloqueador F1.3/T4 — rascunho de outra pessoa
- DemandFlow.tsx:176-186 hidrata serviço/motivo/operação mesmo com initialPerson diferente; choosePerson conserva dependentes; demandDraft.ts tem 1 slot por cofre.
- Correção: chavear rascunho por contexto (userId+municipalityId+personId+contactId+followupId). Validar antes de hidratar/salvar; incompatível → não mostrar nem sobrescrever silenciosamente; oferecer retomada explícita só no contexto permitido; revalidar serviço ativo/revisão; troca de pessoa limpa dependentes + nova operação; reuso do ID só p/ retry do mesmo envio (reconciliar resposta perdida antes de alterar).
- Testes: A→B, visitas diferentes mesma pessoa, troca manual, retomada legítima, revisão alterada, acesso revogado (erro deps), cofre indisponível (save retorna null → aviso), interrupção, descarte, envio repetido, gravação atrasada não restaura descartado. Demonstrar falhando antes/depois.

## F1.3 — Acompanhar solicitação
- onTrack só repassado em DemandRunner; DemandEntryFlow omite; nenhum chamador real fornece.
- Ligar todas as origens ao detalhe do ID em Minhas Solicitações (HealthDemandList com highlight/abertura por ID). Retorno à origem sem perder visita (onClose já preserva; garantir no shell: referrals com foco no ID).

## T1 — avanço por ativação explícita
- Serviço e motivo simples: avançar no clique/Enter/Espaço da opção única; NÃO avançar por foco/setas. Texto livre mantém avanço explícito. Confirmação final obrigatória. Testar voltar/editar pelo resumo.

## F1.4
- Depende de sessão autenticada (bloqueado já registrado). Não criar usuários por SQL direto. Completar correções locais.

## Entrega
- Corrigir, testar (pnpm test/check/build:static), publicar em main, atualizar PROGRESSO.md com SHA/workflow/evidências por requisito + capturas desktop/tablet/celular (emuladas, identificadas). Separar simulado vs autenticado. Parar na Fase 1.

## Estado
- HEAD 9072956, main == origin/main, worktree limpo antes das correções.
- Arquivos: DemandFlow.tsx, demandDraft.ts, HealthDemandPanel.tsx, AcsModuleShell.tsx, DemandFlow.test.tsx, PROGRESSO.md.
