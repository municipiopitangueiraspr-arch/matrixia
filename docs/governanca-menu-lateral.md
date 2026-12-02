# Menu lateral da Governança

A tela de Governança usa o mesmo padrão de navegação lateral da Biblioteca Municipal, sem alterar contratos do Supabase, RPCs, RLS ou as regras de autorização por atribuições organizacionais.

## Comportamento

- No desktop, o menu começa recolhido com aproximadamente 68px e mantém os ícones visíveis.
- Ao passar o mouse ou mover o foco para dentro do menu, ele se expande para aproximadamente 258px e revela o nome da seção, os grupos e os rótulos das áreas.
- O estado ativo é comunicado por cor, borda, realce lateral e `aria-current="page"`.
- Cada item possui `title`, `aria-label` e foco visível; badges continuam indicando convites pendentes e itens que precisam de revisão.
- No mobile, a lateral vira uma barra horizontal rolável, com os rótulos visíveis e sem provocar rolagem horizontal no conteúdo principal.
- A preferência `prefers-reduced-motion` desativa as transições do menu.

## Áreas preservadas

O menu mantém as nove áreas existentes, organizadas em quatro grupos: Visão geral; Pessoas e permissões; Estrutura da plataforma; Comunicação e controle. As chaves das abas e os callbacks continuam compatíveis com `GovernanceModule`.

## Integração visual

`governance-app-header` e `governance-operations-body` fazem o cabeçalho, a lateral e o conteúdo parecerem uma peça contínua. O conteúdo principal permanece fluido (`min-width: 0`) para que tabelas e painéis usem seus próprios contêineres de rolagem.


## Correção de rolagem do menu fechado

Em desktop, o menu recolhido agora usa posicionamento fixo na viewport e o corpo reserva seus 68px, evitando que a rolagem do conteúdo esconda o primeiro ícone. O menu fechado não possui rolagem interna. Ao expandir por hover ou foco, ele pode ocupar a altura completa da viewport e sua navegação passa a ter rolagem própria caso a quantidade de opções ultrapasse o espaço disponível. O comportamento mobile permanece como barra horizontal rolável.
