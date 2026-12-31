import { useEffect, useMemo, useRef, useState } from "react";
import type { Feature } from "./dxf";
export type Sheet = { label: string; features: Feature[]; color: string };
export function layout(sheets: Sheet[]) {
  let x = Infinity,
    y = Infinity,
    X = -Infinity,
    Y = -Infinity;
  for (const l of sheets)
    for (const f of l.features)
      for (let i = 0; i < f.xy.length; i += 2) {
        const a = f.xy[i],
          b = f.xy[i + 1];
        x = Math.min(x, a);
        y = Math.min(y, b);
        X = Math.max(X, a);
        Y = Math.max(Y, b);
      }
  if (!Number.isFinite(X - x + Y - y)) throw Error("Extensão inválida");
  const scale = Math.min(920 / Math.max(1, X - x), 620 / Math.max(1, Y - y));
  const shape = sheets.flatMap((l) =>
    l.features.map((f, index) => {
      const xy = f.xy.map((v, i) =>
        i % 2
          ? 340 + ((Y - y) / 2 - (v - y)) * scale
          : 500 + (v - x - (X - x) / 2) * scale,
      );
      return { f, xy, index, label: l.label, color: l.color };
    }),
  );
  return shape;
}
export function MapDrawing({ sheets,onPick }: { sheets: Sheet[]; onPick?:(label:string,feature:Feature&{source?:string;valid?:boolean})=>void }) {
  const objects = useMemo(() => layout(sheets), [sheets]);
  const [view, set] = useState({ x: 0, y: 0, z: 1 }),
    [picked, pick] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const points = useRef(new Map<number, { x: number; y: number }>()),
    moved = useRef(false);
  const reset = () => {
    set({ x: 0, y: 0, z: 1 });
    pick(null);
  };
  useEffect(() => {
    reset();
    points.current.clear();
  }, [objects]);
  function zoom(f: number, x = 500, y = 340, dx = 0, dy = 0) {
    set((old) => {
      const z = Math.min(150, Math.max(0.5, old.z * f));
      return {
        z,
        x: x + dx - ((x - old.x) * z) / old.z,
        y: y + dy - ((y - old.y) * z) / old.z,
      };
    });
  }
  const point = (e: { clientX: number; clientY: number }) =>
    new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
  function move(e: React.PointerEvent<SVGSVGElement>) {
    const prev = points.current.get(e.pointerId);
    if (!prev) return;
    const p = point(e),
      peer = [...points.current].find(([id]) => id !== e.pointerId)?.[1];
    if (Math.hypot(p.x - prev.x, p.y - prev.y) < 1) return;
    moved.current = true;
    if (peer) {
      const distance = (a: typeof prev) =>
        Math.max(1, Math.hypot(peer.x - a!.x, peer.y - a!.y));
      zoom(distance(p) / distance(prev), peer.x, peer.y);
    } else zoom(1, prev.x, prev.y, p.x - prev.x, p.y - prev.y);
    points.current.set(e.pointerId, p);
  }
  const chosen = picked == null ? null : objects[picked];
  const drawing = useMemo(
    () =>
      objects.map(({ f, xy, color }, i) => {
        const attrs = {
          key: i,
          stroke: (f as Feature&{valid?:boolean}).valid===false?"#9b5e26":color,
          strokeWidth: 1.7,
          vectorEffect: "non-scaling-stroke",
          onClick: () => {
            if (!moved.current) {pick(i);onPick?.(objects[i].label,objects[i].f);}
          },
        };
        return xy.length === 2 ? (
          <circle
            {...attrs}
            key={i}
            cx={xy[0]}
            cy={xy[1]}
            r={2.5}
            fill={color}
          />
        ) : (
          <path
            {...attrs}
            key={i}
            d={"M" + xy.join(" ") + (f.closed ? "Z" : "")}
            fill={f.closed ? color : "none"}
            fillOpacity={0.09}
          />
        );
      }),
    [objects,onPick],
  );
  return (
    <section className="m01-view">
      <div className="m01-tools">
        <button type="button" aria-label="Aproximar" onClick={() => zoom(1.5)}>
          ＋
        </button>
        <button
          type="button"
          aria-label="Afastar"
          onClick={() => zoom(1 / 1.5)}
        >
          −
        </button>
        <button type="button" onClick={reset}>
          Enquadrar tudo
        </button>
        <small>{Math.round(view.z * 100)}%</small>
      </div>
      <svg
        ref={svg}
        tabIndex={0}
        aria-label="Planta local. Use setas para mover e mais ou menos para ampliar."
        viewBox="0 0 1000 680"
        onKeyDown={(e) => {
          const keys: Record<string, number[]> = {
            ArrowLeft: [50, 0],
            ArrowRight: [-50, 0],
            ArrowDown: [0, -50],
            ArrowUp: [0, 50],
          };
          const a = keys[e.key];
          if (a) {
            e.preventDefault();
            zoom(1, 0, 0, a[0], a[1]);
          } else if (["+", "=", "-"].includes(e.key))
            zoom(e.key === "-" ? 0.75 : 1.33);
        }}
        onPointerDown={(e) => {
          if (!points.current.size) moved.current = false;
          points.current.set(e.pointerId, point(e));
          (e.target as Element).setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={(e) => points.current.delete(e.pointerId)}
        onPointerCancel={(e) => points.current.delete(e.pointerId)}
        onWheel={(e) => {
          if (e.ctrlKey) return;
          const p = point(e);
          zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, p.x, p.y);
        }}
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.z})`}>
          {drawing}
          {chosen && (
            <circle
              cx={chosen.xy[0]}
              cy={chosen.xy[1]}
              r={6 / view.z}
              stroke="#101331"
              fill="#ffcf46"
              pointerEvents="none"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </g>
      </svg>
      <label>
        Consultar elemento pelo número (1–{objects.length})
        <input
          type="number"
          min="1"
          max={objects.length}
          value={picked === null ? "" : picked + 1}
          onChange={(e) => {
            const i = e.currentTarget.valueAsNumber;
            if(Number.isInteger(i)&&i>0&&i<=objects.length){pick(i-1);onPick?.(objects[i-1].label,objects[i-1].f);}else pick(null);
          }}
        />
      </label>
      {chosen && (
        <p role="status">
          {chosen.label} · elemento local {chosen.index + 1} · {chosen.f.kind} ·{" "}
          {chosen.f.closed
            ? "contorno fechado"
            : chosen.xy.length === 2
              ? "ponto de referência"
              : "traçado"}{" "}
          · {chosen.xy.length / 2} ponto(s). {chosen.f.text??chosen.f.block??""} X {chosen.f.xy[0]} · Y{" "}
          {chosen.f.xy[1]}
        </p>
      )}
    </section>
  );
}
