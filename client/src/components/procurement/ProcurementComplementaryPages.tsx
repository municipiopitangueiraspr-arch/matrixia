import { BookOpen, ChevronDown, Search } from "lucide-react";
import { useState } from "react";

const faq = [
  {
    q: "Como acesso a Central?",
    a: "Entre na Matrixia, abra Administração e Finanças e selecione Gestão de Saldos, Pedidos e Entregas. A navegação entre os workspaces ocorre dentro da Central.",
  },
  {
    q: "Ver um menu ou botão significa que tenho permissão para usá-lo?",
    a: "Não. O menu não filtra todas as opções por papel. A autorização efetiva depende da sessão, do município e das regras do backend.",
  },
  {
    q: "Como consulto uma ata e seus saldos?",
    a: "Em Consulta de Atas, pesquise e filtre a lista, depois abra a ata para ver itens, saldos, consumo, pedidos, documentos e histórico. A tela Saldos e consumo consulta a fonte canônica do backend; consulta não altera saldo.",
  },
  {
    q: "Como corrijo ou reconcilio um saldo?",
    a: "Use as ações de reconciliação ou ajuste nas telas Saúde das Atas/Saldos e consumo. O ajuste pede valor não negativo e justificativa de pelo menos 10 caracteres.",
  },
  {
    q: "O que acontece ao confirmar o carrinho?",
    a: "A Central cria um ou mais pedidos em rascunho, agrupados por ata, em uma operação transacional. Isso não envia o pedido para aprovação nem cria reserva. O envio é uma etapa separada em Solicitações.",
  },
  {
    q: "A aprovação do pedido já registra consumo?",
    a: "Não. A aprovação valida saldo e cria uma reserva ativa. O consumo é conciliado depois do recebimento, por uma ação própria; não confunda reserva com baixa de saldo ou consumo.",
  },
  {
    q: "Qual a diferença entre devolver um pedido e estorná-lo?",
    a: "Devolver é um retorno administrativo para ajuste do pedido. Estorno é um fluxo separado. A documentação técnica diz que um estorno aprovado pode recompor o saldo da ata em condições próprias; não há base para afirmar efeitos em estoque físico ou contabilidade.",
  },
  {
    q: "Como registro um recebimento ou uma divergência?",
    a: "O registro da entrega, da entrada e das divergências pertence ao módulo do almoxarifado. Na Central de Compras, consulte os lançamentos em Recebimentos; esta tela não registra entrada nem altera estoque.",
  },
  {
    q: "Como resolvo uma ocorrência e encerro o pedido?",
    a: "Na fila de Pendências, registre tipo, descrição e severidade; para resolver, informe uma resolução com pelo menos 5 caracteres. O encerramento exige recebimento e consumo integral e ausência de ocorrência bloqueante aberta.",
  },
  {
    q: "Como envio o documento original para uma importação de ata?",
    a: "Em Cadastrar Ata, selecione ou salve primeiro a ata existente. Na seção Importações e revisões, use Importar documento. A ação cria uma revisão para conferência humana.",
  },
  {
    q: "Quais arquivos são aceitos?",
    a: "São aceitos PDF, Word, Excel, PNG e JPEG, com tamanho de 1 byte até 25 MiB. O arquivo original permanece associado à revisão da ata.",
  },
  {
    q: "A revisão de uma importação publica a ata automaticamente?",
    a: "Não. Confira o documento original, corrija pendências, valide a revisão, analise conflitos e confirme a publicação. A publicação só é solicitada depois da confirmação e atualiza a ata vinculada e itens existentes.",
  },
  {
    q: "Como exporto um relatório e o arquivo fica auditado?",
    a: "Escolha Relatórios, aplique os filtros disponíveis e use CSV ou PDF. A Central registra em auditoria_exportacoes os metadados da exportação, como tipo, formato, período, filtros permitidos, quantidade, correlação e request_id; não armazena o arquivo, as linhas nem os valores. Se o registro inicial falhar, o download é bloqueado. Se a finalização falhar, a tentativa pode permanecer INICIADA para reconciliação.",
  },
  {
    q: "Como interpretar EM_ANALISE e um estado de pedido não reconhecido?",
    a: "A Central usa estado_fluxo como estado canônico. Para EM_ANALISE, mantém status=PEDIDO_REALIZADO e status_aprovacao=AGUARDANDO_APROVACAO; não se grava EM_ANALISE em status_aprovacao. Se aparecer um valor desconhecido, não altere dados manualmente: solicite revisão técnica.",
  },
  {
    q: "O que faço se uma ação falhar ou a resposta demorar?",
    a: "Atualize os dados e confira o estado atual antes de repetir uma ação de negócio. Registre workspace, ação, estado, horário aproximado e mensagem apresentada; não conclua que a operação falhou só porque houve timeout.",
  },
];

export function ProcurementFaqPage() {
  const [open, setOpen] = useState(0);
  const [query, setQuery] = useState("");
  const list = faq.filter((item) => !query || `${item.q} ${item.a}`.toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));

  return (
    <div className="proc-page">
      <div className="proc-page-heading">
        <div>
          <span className="section-kicker">Manual operacional</span>
          <h1>FAQ e orientações</h1>
          <p>Orientações para uso da Central.</p>
        </div>
        <BookOpen size={28} color="#2d7c7a" />
      </div>
      <label className="proc-search proc-faq-search">
        <Search size={16} />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar orientação" />
      </label>
      <div className="proc-faq-list">
        {list.map((item, index) => (
          <article key={item.q} className={open === index ? "is-open" : ""}>
            <button type="button" onClick={() => setOpen(open === index ? -1 : index)}>
              <strong>{item.q}</strong>
              <ChevronDown size={17} />
            </button>
            {open === index && <p>{item.a}</p>}
          </article>
        ))}
        {!list.length && <p className="proc-empty">Nenhuma orientação encontrada. Tente outros termos.</p>}
      </div>
    </div>
  );
}
