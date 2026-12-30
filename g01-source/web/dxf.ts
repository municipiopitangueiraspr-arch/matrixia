// DXF textual de planta 2D. Não reprojeta nem transforma pontos em cadastros.
export type Feature = { kind: string; xy: number[]; closed: boolean };
export function parseDxf(bytes: Uint8Array) {
  if (!bytes.length || bytes.length > 10 * 1024 * 1024)
    throw Error("Use um DXF textual de até 10 MiB.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  if (text.includes("\0")) throw Error("DXF binário não suportado.");
  const lines = text.split(/\r\n|\n|\r/),
    layers = new Map<string, Feature[]>(),
    skipped = new Map<string, number>();
  let section = false,
    seen = false,
    end = false,
    type = "",
    attrs: [number, string][] = [],
    points = 0;
  const skip = () => skipped.set(type, (skipped.get(type) || 0) + 1);
  function flush() {
    if (!type) return;
    const field = (k: number) => attrs.find(([a]) => a === k)?.[1];
    const label = field(8) || "0";
    if (label.length > 160 || (!layers.has(label) && layers.size >= 160))
      throw Error("Há camadas demais ou nomes muito longos.");
    if (!layers.has(label)) layers.set(label, []);
    if (
      !["LWPOLYLINE", "LINE", "POINT", "MTEXT", "INSERT", "TEXT"].includes(
        type,
      ) ||
      field(67) === "1" ||
      attrs.some(([k, v]) => k === 42 && Number(v) !== 0) ||
      Number(field(230) ?? 1) !== 1 ||
      [210, 220].some((k) => Number(field(k) ?? 0) !== 0)
    ) {
      skip();
      return;
    }
    const xy: number[] = [];
    for (const [k, v] of attrs)
      if (k === 10 || k === 20 || (type === "LINE" && (k === 11 || k === 21))) {
        if (
          !v ||
          !Number.isFinite(Number(v)) ||
          (xy.length % 2 === 0) !== (k === 10 || k === 11)
        )
          throw Error("Coordenada inválida.");
        xy.push(Number(v));
      }
    if (
      !xy.length ||
      xy.length % 2 ||
      (type === "LINE" && xy.length !== 4) ||
      (type === "LWPOLYLINE" &&
        (xy.length < 4 || Number(field(90)) !== xy.length / 2))
    )
      throw Error("Geometria incompleta.");
    points += xy.length / 2;
    if (points > 250000) throw Error("O desenho excede o limite desta versão.");
    layers
      .get(label)!
      .push({
        kind: type,
        xy,
        closed: type === "LWPOLYLINE" && !!(Number(field(70)) & 1),
      });
  }
  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = Number(lines[i].trim()),
      v = lines[i + 1].trim();
    if (!Number.isInteger(code)) throw Error("Estrutura DXF inválida.");
    if (code === 0) {
      if (section) flush();
      type = "";
      attrs = [];
      if (v === "EOF") {
        end = true;
        break;
      }
      if (v === "ENDSEC") {
        section = false;
        continue;
      }
      if (v === "SECTION") {
        section =
          lines[i + 2]?.trim() === "2" && lines[i + 3]?.trim() === "ENTITIES";
        seen ||= section;
        continue;
      }
      if (section) type = v;
    } else if (section && type) attrs.push([code, v]);
  }
  if (!seen || !end || section || !points)
    throw Error("Arquivo incompleto ou sem geometria compatível.");
  return { layers, skipped: Object.fromEntries(skipped), points };
}
