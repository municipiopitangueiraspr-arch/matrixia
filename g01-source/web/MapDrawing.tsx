import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Feature } from "./dxf";
export type MapFeature=Feature&{source?:string;valid?:boolean};
export type Sheet = { label: string; features: MapFeature[]; color: string };
export type MapFocus={label:string;source?:string;index:number;nonce:number};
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
export function MapDrawing({ sheets,onPick,workspace=false,focus,tones,onlyPending=false,areaTones }: {
 sheets: Sheet[]; onPick?:(label:string,feature:MapFeature,index:number)=>void;workspace?:boolean;
 focus?:MapFocus|null;tones?:ReadonlyMap<string,"pending"|"assigned"|"neutral">;onlyPending?:boolean;areaTones?:ReadonlyMap<string,string>;
}) {
  const objects = useMemo(() => layout(sheets), [sheets]);
  // A server refresh can return a new array with exactly the same map.
  // Preserve navigation while the layer order and normalized geometry remain stable.
  const viewKey = useMemo(() => objects.map(o=>[o.label,o.f.source??o.index,o.xy.length,o.xy[0],o.xy[1],o.xy.at(-2),o.xy.at(-1)].join(":")).join("|"), [objects]);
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
  }, [viewKey]);
  // Focus the selected element from the search without changing native coordinates.
  useEffect(()=>{
    if(!focus)return;
    const i=objects.findIndex(o=>o.label===focus.label&&(focus.source?o.f.source===focus.source:o.index===focus.index));
    if(i<0)return;
    const o=objects[i];pick(i);
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;for(let j=0;j<o.xy.length;j+=2){left=Math.min(left,o.xy[j]);right=Math.max(right,o.xy[j]);top=Math.min(top,o.xy[j+1]);bottom=Math.max(bottom,o.xy[j+1]);}
    const z=Math.min(60,Math.max(1,Math.min(680/Math.max(1,right-left),450/Math.max(1,bottom-top))));
    set({x:500-(left+right)/2*z,y:340-(top+bottom)/2*z,z});
  },[focus,viewKey]);
  useEffect(()=>{pick(null)},[onlyPending]);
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
  useEffect(()=>{
    const element=svg.current;if(!element)return;
    const wheel=(event:WheelEvent)=>{
      if(event.ctrlKey)return;
      event.preventDefault();
      const p=point(event);
      zoom(event.deltaY<0?1.2:1/1.2,p.x,p.y);
    };
    element.addEventListener("wheel",wheel,{passive:false});
    return()=>element.removeEventListener("wheel",wheel);
  },[]);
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
      objects.map(({ f, xy, color,label,index }, i) => {
        const tone=label==="Lotes_Urbanos"&&f.source?tones?.get(f.source):undefined;
        if(onlyPending&&label==="Lotes_Urbanos"&&tone!=="pending")return null;
        const display=tone==="pending"?"#c67815":tone==="assigned"?(f.source?areaTones?.get(f.source):undefined)??"#28805f":tone==="neutral"?"#7e8999":color;
        const attrs = {
          key: i,
          stroke: f.valid===false?"#bc2e3d":display,
          strokeDasharray:f.valid===false?"4 2":tone==="pending"?"3 2":undefined,
          strokeWidth: 1.7,
          vectorEffect: "non-scaling-stroke",
          onClick: () => {
            if (!moved.current) {pick(i);onPick?.(label,f,index);}
          },
        };
        return xy.length === 2 ? (
          <circle
            {...attrs}
            key={i}
            cx={xy[0]}
            cy={xy[1]}
            r={2.5}
            className="matrix-map-point"
            fill={display}
          />
        ) : (
          <path
            {...attrs}
            key={i}
            d={"M" + xy.join(" ") + (f.closed ? "Z" : "")}
            fill={f.closed ? display : "none"}
            fillOpacity={tone==="pending"?0.32:tone==="assigned"?0.23:0.09}
          />
        );
      }),
    [objects,onPick,tones,onlyPending,areaTones],
  );
  return (
    <section className={"m01-view"+(workspace?" m03-drawing":"")}>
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
      >
        <g transform={`translate(${view.x} ${view.y}) scale(${view.z})`} style={{"--map-zoom":view.z} as CSSProperties}>
          {drawing}
          {chosen && chosen.xy.length>2 && (
            <path d={"M"+chosen.xy.join(" ")+(chosen.f.closed?"Z":"")} stroke="#253f9a" strokeWidth={3} vectorEffect="non-scaling-stroke" fill={chosen.f.closed?"#ffe09a":"none"} fillOpacity={0.23} pointerEvents="none"/>
          )}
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
      {!workspace&&<label>
        Consultar elemento pelo número (1–{objects.length})
        <input
          type="number"
          min="1"
          max={objects.length}
          value={picked === null ? "" : picked + 1}
          onChange={(e) => {
            const i = e.currentTarget.valueAsNumber;
            if(Number.isInteger(i)&&i>0&&i<=objects.length){pick(i-1);onPick?.(objects[i-1].label,objects[i-1].f,objects[i-1].index);}else pick(null);
          }}
        />
      </label>}
      {!workspace&&chosen && (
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
