import type {MiaChatRequest,MiaChatStatus,MiaSearchEditor} from "./MiaConversation";
import { useState, useEffect, useRef } from "react";
import { Desk, type Destination, type DeskAction } from "./Desk";
import { privateJourneyApi } from "./api";
type Unit = {
  assignment_id: string;
  unit_name: string;
  section_name: string;
  resource_id: string;
  destination: string;
  code: string;
  version: number;
};
type Detail = Unit & { department: string; as_of: string };
function valid(x: Unit) {
  return (
    x?.code === "governanca.unidade" &&
    x.version === 1 &&
    [
      x.assignment_id,
      x.unit_name,
      x.section_name,
      x.resource_id,
      x.destination,
    ].every((v) => typeof v === "string" && v.trim())
  );
}
import type {DeskAttention,StatusTone} from "./StatusVisual";
export function UnitDesk({
  actor,
  actions,
  open,
  name,
  warning,attention,warningTone,chat,chatStatus,searchEditor,
}: {
  actor: string;
  actions: DeskAction[];
  open: (id: Destination) => void;
  name: string;
  warning?: string;
  attention?:DeskAttention[];
  warningTone?:StatusTone;
  chat?:MiaChatRequest;
  chatStatus?:MiaChatStatus;searchEditor?:MiaSearchEditor;
}) {
  const [rows, setRows] = useState<Unit[]>([]),
    [selected, select] = useState<Unit | null>(null),
    [detail, show] = useState<Detail | null>(null),
    [error, fail] = useState(""),
    [loading, load] = useState(true),
    [revision, refresh] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    let alive = true,
      serial = 0;
    async function update() {
      const turn = ++serial;
      if (document.hidden) {
        show(null);
        setRows([]);
        return;
      }
      try {
        const data = await privateJourneyApi(
          selected ? "unit_info" : "desk",
          selected ? { assignment_id: selected.assignment_id } : {},
          actor,
        );
        if (!alive || turn !== serial) return;
        if (selected) {
          if (
            !valid(data) ||
            data.assignment_id !== selected.assignment_id ||
            data.resource_id !== selected.resource_id ||
            data.destination !== selected.destination ||
            !data.department ||
            !Number.isFinite(Date.parse(data.as_of))
          )
            throw Error();
          show(data);
        } else {
          if (!Array.isArray(data.actions) || data.state !== "ready")
            throw Error();
          setRows(data.actions.filter(valid));
        }
        fail("");
      } catch (e) {
        if (!alive || turn !== serial) return;
        setRows([]);
        show(null);
        fail(
          (e as { status?: number }).status === 403
            ? "Esta atividade não está disponível para você."
            : "Não foi possível conferir suas jornadas agora.",
        );
      } finally {
        if (alive && turn === serial) load(false);
      }
    }
    const check = () => {
      void update();
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [selected, actor, revision]);
  useEffect(() => {
    if (selected) heading.current?.focus();
  }, [selected]);
  function change(row: Unit | null) {
    show(null);
    setRows([]);
    fail("");
    load(true);
    select(row);
  }
  const items: DeskAction[] = rows.map((x) => ({
    id: `g03:unit:${x.assignment_id}`,
    label: "Consultar minha unidade de atuação",
    description: x.section_name + " · " + x.unit_name,
    keywords: "lotação destino unidade secretaria",
    icon: "org",
    journey: true,
  }));
  const retry = error && (
    <div role="status" className="card">
      {error}{" "}
      <button
        type="button"
        onClick={() => {
          load(true);
          fail("");
          refresh((n) => n + 1);
        }}
      >
        Conferir novamente
      </button>
    </div>
  );
  if (!selected)
    return (
      <>
        <Desk
          name={name}
          actor={actor}
          actions={[...actions, ...items]}
          warning={warning}
          attention={attention}
          warningTone={warningTone}
          chat={chat}
          chatStatus={chatStatus} searchEditor={searchEditor}
          emptyMessage={
            loading
              ? "Conferindo suas jornadas…"
              : error
                ? "Consulta indisponível."
                : undefined
          }
          open={(id) => {
            if (!id.startsWith("g03:unit:")) return open(id);
            const match = rows.find(
              (r) => "g03:unit:" + r.assignment_id === id,
            );
            if (match) change(match);
          }}
        />
        {retry}
      </>
    );
  return (
    <section className="governance-space">
      <button className="quiet-back" onClick={() => change(null)}>
        Voltar ao Espaço MIA
      </button>
      <h1 tabIndex={-1} ref={heading}>
        Minha unidade de atuação
      </h1>
      {loading && <p role="status">Conferindo seu acesso…</p>}
      {retry}
      {detail && (
        <article className="card">
          <p>{detail.section_name}</p>
          <h2>{detail.unit_name}</h2>
          <p>Código do departamento · {detail.department}</p>
          <small>
            Conferido em{" "}
            {new Date(detail.as_of).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
            })}{" "}
            · horário municipal
          </small>
        </article>
      )}
    </section>
  );
}
