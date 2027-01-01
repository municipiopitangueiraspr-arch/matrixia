# Padrão de feedback de transações — MatrixIA (31/12/2026)
- Usar `TransactionNotice` compartilhado após **confirmação real** do backend, ou quando a operação falhar.
- Sucesso: janela discreta fora do fluxo do conteúdo, sem botão OK, desaparece após 4,5 s; leitor de tela recebe status.
- Falha: linguagem humana, motivo comprovado (não inferir falha de gravação se a confirmação é incerta), instrução prática e Cancelar/Tentar novamente. Cancelar fecha a mensagem, não descarta dados. Tentar novamente volta ao formulário ou executa callback explicitamente seguro. Nunca enviar uma nova mutação automaticamente após resposta incerta: conferir recibo e reaproveitar intenção idempotente.
- Validação de campos, indicador de carregamento, recortes de acesso e instruções de recuperação permanecem no contexto do formulário. Não apresentar o estado de consulta como sucesso de gravação.
- Confirmar ações sensíveis por componentes acessíveis da interface, não pela janela nativa do navegador.
- Novas jornadas e módulos aderem ao mesmo componente, tom e convenção. Não criar variantes de toast inline por módulo.
- Avisos devem ficar acima do painel modal nativo, inclusive em celular. O teste em Chromium confirma que o elemento está na camada superior e os botões de erro recebem interação, mesmo com o modal aberto.
