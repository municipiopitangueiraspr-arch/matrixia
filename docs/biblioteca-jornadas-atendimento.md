# Jornadas de atendimento conversacional — Biblioteca Municipal

## Objetivo

O balcão da Biblioteca deixou de ser uma coleção de telas de cadastro. Cada tarefa do atendimento é uma **jornada de trabalho**: o sistema conduz o servidor passo a passo, faz uma pergunta por vez, mostra o resultado da conferência em linguagem de conversa e só grava no banco quando o atendente confirma. A referência de implementação é `client/src/components/LibraryServiceDesk.tsx`, com as regras em `client/src/lib/libraryJourney.ts` e o acesso às RPCs em `client/src/lib/libraryService.ts`.

A aba **Balcão** é a porta de entrada do módulo. Ela mostra a "Situação do dia" (empréstimos abertos, devoluções previstas para hoje, atrasados, reservas aguardando retirada) e os cartões de jornada: iniciar empréstimo, registrar devolução, renovar empréstimo e reservar um livro, além de atalhos para criar inscrição e abrir bloqueios. O mesmo console também pode ser aberto já contextualizado a partir da ficha do leitor (aba Leitores), da lista de empréstimos e do painel de reservas, com o leitor pré-selecionado.

## Anatomia de uma jornada

Toda jornada tem quatro elementos: o **console** (a conversa), os **passos** (a trilha Leitor → Livro → Prazo → Confirmação), a **ficha lateral** (resumo do que já foi coletado) e o **recibo** ao final. O console é uma lista de mensagens com quatro tipos:

| Tipo     | Quando aparece                                                  | Como é renderizado                                     |
| -------- | --------------------------------------------------------------- | ------------------------------------------------------ |
| `agent`  | Fala do sistema: saudação, pergunta da vez, conferência         | Balão à esquerda com o avatar da IA                    |
| `user`   | Resposta do atendente ("Leitor: Maria…", "Livro: Dom Casmurro") | Balão à direita, com o nome de quem atendeu            |
| `result` | Resultado de uma busca (pessoas, livros) ou ficha do leitor     | Cartão clicável dentro da conversa                     |
| `issue`  | Restrição encontrada                                            | Cartão de alerta com título, detalhe, solução e atalho |

A conversa nunca mostra um formulário inteiro. Quando falta um dado, o console faz **uma pergunta** e oferece sugestões clicáveis (pessoas encontradas, livros com disponibilidade, prazos sugeridos pela configuração). Quando a resposta já existe, o atendente pode digitar de novo para corrigir qualquer etapa — por exemplo, trocar o livro depois de ver o prazo.

## Regras de circulação traduzidas em conversa

Ao trazer o leitor, o sistema não espera a confirmação para descobrir o problema: `analyzeReader` aplica as mesmas regras da RPC `bib_registrar_emprestimo` e devolve uma lista de restrições com tom, explicação, solução e atalho. A ordem é deliberada — primeiro o que impede de vez, depois o que o próprio balcão resolve na hora.

| Restrição            | Mensagem ao atendente                                     | Atalho na tela                                         |
| -------------------- | --------------------------------------------------------- | ------------------------------------------------------ |
| Inscrição inativa    | "A inscrição deste leitor está inativa"                   | Reativar inscrição (`bib_alterar_status_leitor`)       |
| Bloqueio ativo       | "O leitor está com um bloqueio ativo" + motivo registrado | Resolver bloqueio com motivo (`bib_resolver_bloqueio`) |
| Empréstimo em atraso | "N empréstimos em atraso"                                 | Registrar devolução inline, sem sair da jornada        |
| Limite atingido      | "Limite de N exemplares atingido"                         | Devolver um exemplar e continuar                       |

Os atalhos são resolvidos **dentro da conversa**: a devolução inline mostra os exemplares pendentes, registra `bib_registrar_devolucao`, confirma o resultado e refaz a conferência do leitor automaticamente. Quando o atraso zera, o próprio console anuncia que o caminho está liberado e retoma a pergunta do livro. Só o que exige outra pessoa (por exemplo, liberar permissão em Governança) leva para outra tela, e nesse caso a mensagem diz exatamente para onde ir.

Se a RPC recusar mesmo assim (o banco mudou entre a conferência e a confirmação), `friendlyError` traduz a mensagem técnica em um cartão com título, detalhe, solução e ação. As regras conhecidas cobrem permissão, bloqueio, atraso, limite, inscrição inativa, exemplar indisponível, reserva de outro leitor, empréstimo encerrado, itens pendentes, limite de renovações, empréstimo vencido, leitor não encontrado e queda de conexão; qualquer outra mensagem cai num texto genérico que pede para revisar os dados e acionar o suporte com o horário do atendimento.

A busca de acervo (`searchBooks`) também é conversa: o resultado mostra autores, exemplares disponíveis e quantos estão emprestados, e marca os títulos reservados para outro leitor antes de o atendente escolher. Títulos sem exemplar livre continuam visíveis, com o caminho para registrar uma reserva em nome do leitor.

## Gravação e confirmação

Nada é gravado antes da confirmação. O último passo resume leitor, livro(s), prazo e data prevista de devolução, e o botão "Confirmar empréstimo" chama `bib_registrar_emprestimo` com os exemplares escolhidos e os dias ajustados à configuração da Biblioteca (prazo padrão 14, máximo 30). O recibo mostra o código do empréstimo, o prazo, a quantidade de itens e a opção de iniciar um novo atendimento. O prazo sugerido vem de `bib_configuracoes` e é sempre limitado ao máximo configurado; o mesmo vale para renovações e para o limite de exemplares por leitor.

A jornada de **renovação** reaproveita a mesma mecânica: escolhe o empréstimo, confere o vencimento e as renovações já usadas, oferece o novo prazo e, se o empréstimo estiver vencido ou no limite de renovações, explica o motivo e troca o caminho para a devolução. A jornada de **devolução** permite filtrar por leitor, devolver todos os itens ou apenas alguns, e mostra o que ainda fica pendente.

### Jornada de reserva

A jornada de **reserva** identifica o leitor, confere sua inscrição e seus bloqueios, pesquisa a obra e mostra a situação da fila antes de pedir a confirmação. Ela aceita uma obra sem exemplar disponível e informa que a reserva será atendida quando houver devolução. Se já existir uma reserva ativa do mesmo leitor para a obra, a conversa impede a duplicidade e mostra o caminho para consultar ou cancelar a reserva existente. Uma obra com exemplar disponível também fica identificada na conversa para que o atendente possa orientar o empréstimo imediato.

Depois da confirmação, `registrarReserva` chama a RPC `bib_registrar_reserva` com o livro, o leitor e as observações opcionais. O recibo informa a obra, o leitor e a orientação de aguardar a disponibilidade. A gravação só acontece no último passo, depois que o atendente confirma os dados.

O painel de reservas completa o ciclo operacional. **Liberar próximas reservas** encontra a primeira solicitação da fila quando há exemplar disponível e muda o status para `AGUARDANDO_RETIRADA`, com prazo de retirada. **Registrar retirada** abre uma conversa que escolhe o exemplar e chama `bib_retirar_reserva`; a RPC cria o empréstimo, encerra a reserva como `RETIRADA` e registra a auditoria na mesma transação. **Expirar vencidas** encerra reservas que não foram retiradas até a data limite. O cancelamento exige motivo e usa `bib_cancelar_reserva`. Cada ação atualiza a fila e deixa o próximo leitor apto a ser atendido.

A fila agora também é automática no banco: quando uma devolução muda `data_devolucao` de nula para preenchida, um trigger libera somente a primeira reserva ativa da obra, registra auditoria e cria uma notificação persistida para a equipe. Cancelamentos, expirações e retiradas têm o mesmo tratamento. A rotina diária `bib_reservas_rotina_diaria`, agendada no `pg_cron`, expira reservas vencidas, envia um lembrete no dia anterior e reavalia obras com fila; locks transacionais evitam duplicidade em execuções concorrentes.

## Como criar uma jornada em outra secretaria

O padrão é reutilizável sem dependências da Biblioteca: a regra de negócio fica em um módulo puro (sem React e sem Supabase), o acesso ao banco fica atrás de uma interface injetável e o componente só desenha a conversa. Para uma nova jornada:

1. Escreva a máquina de estados e as mensagens em um `lib/<secretaria>Journey.ts` puro, com funções que recebem dados já carregados e devolvem decisões, textos e atalhos. É o que permite testar todas as restrições sem banco.
2. Declare uma interface `<Secretaria>Service` com uma implementação Supabase que só chama RPCs e lança `<Secretaria>ServiceError` com a mensagem original, para que o tradutor de erros tenha o que interpretar.
3. Monte o console com os quatro tipos de mensagem, uma pergunta por passo, trilha de progresso e ficha lateral. O CSS compartilhado usa o prefixo `library-` em `client/src/index.css` e pode ser promovido a `journey-` quando a segunda secretaria entrar.
4. Cubra o módulo puro com testes de todas as restrições e o componente com um teste de fluxo completo usando um serviço simulado (veja `LibraryServiceDesk.test.tsx`).

## Testes e prévia

`libraryJourney.test.ts` cobre limites, prazos, datas, busca de acervo, as quatro restrições, os atalhos, a detecção de reserva duplicada e a tradução de cada erro conhecido. `LibraryServiceDesk.test.tsx` percorre a conversa completa de empréstimo, o atraso com devolução inline, a criação de reserva, a retirada vinculada a empréstimo e a abertura já contextualizada com um leitor. A rota `/preview-atendimento` (`client/src/pages/JourneyPreview.tsx`) só existe em desenvolvimento e usa um serviço simulado, para revisar a conversa sem login e sem gravar no banco.
