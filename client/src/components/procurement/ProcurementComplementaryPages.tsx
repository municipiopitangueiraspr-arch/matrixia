import { BookOpen, ChevronDown, Search } from "lucide-react";
import { useState } from "react";

const faq = [
  {
    q: "Como cadastrar uma ata?",
    a: "Use Cadastrar Ata, preencha os campos obrigatórios e inclua os itens. O Supabase valida município, papel, totais e auditoria em uma única RPC.",
  },
  {
    q: "Como importar uma ata existente?",
    a: "Abra o detalhe, preserve o arquivo original no bucket privado e crie uma revisão. Valide pendências antes de publicar; a publicação compara snapshots e exige confirmação.",
  },
  {
    q: "Como corrigir um saldo?",
    a: "Use Gestão de Saldos e Consumo. O ajuste exige justificativa e chama gestao_atas_ajustar_saldo; não há alteração local ou update direto.",
  },
  {
    q: "Como um pedido vira consumo?",
    a: "O pedido é criado em rascunho, seus itens geram reserva e, após aprovação, a RPC transacional registra consumo conforme as regras do município.",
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
          <p>Respostas curtas para os fluxos de cadastro, saldos, pedidos, aprovação e auditoria.</p>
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
      </div>
    </div>
  );
}
