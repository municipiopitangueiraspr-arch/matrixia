
// DXF textual de planta 2D. Não reprojeta nem transforma pontos em cadastros.
export type Feature = { kind: string; xy: number[]; closed: boolean; ref?:string; text?:string; block?:string };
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
  // Scan pairs incrementally. A full split of the municipal drawing creates
  // hundreds of thousands of transient strings and exhausts Edge memory.
  function* pairs(): Generator<[string,string]> {
    const newline=/\r\n|\n|\r/g;
    let pos=0;
    const line=()=>{if(pos>text.length)return undefined;const e=newline.exec(text);
      const value=e?text.slice(pos,e.index):text.slice(pos);pos=e?newline.lastIndex:text.length+1;return value;};
    while(true){const code=line(),value=line();if(code===undefined||value===undefined)return;yield [code.trim(),value.trim()];}
  }
  const layers = new Map<string, Feature[]>(), skipped = new Map<string, number>();
  const inventory = new Map<string,Record<string,number>>();
  const archival = new Map<string,string[]>();
  // Include declared empty layers in the inventory, without inventing geometry.
  let layerDeclaration=false;
  for(const [code,value] of pairs()){
    if(code==="0"){layerDeclaration=value==="LAYER";continue;}
    if(layerDeclaration&&code==="2"){layerDeclaration=false;const name=value;if(name.length<=160&&layers.size<160){layers.set(name,[]);inventory.set(name,{})}}
  }
  let section = false,
    seen = false,
    end = false,
    type = "",
    attrs: [number, string][] = [],
    points = 0;
  const omissions = new Map<string, number>();

  function skip(label: string) {
    const key = label + " · " + type;
    omissions.set(key, (omissions.get(key) || 0) + 1);
    skipped.set(type, (skipped.get(type) || 0) + 1);
    const original=archival.get(label)??[];original.push(JSON.stringify([type,attrs.filter(([k])=>k!==5&&k!==330)]));archival.set(label,original);
  }
  function flush() {
    if (!type) return;
    const field = (k: number) => attrs.find(([a]) => a === k)?.[1];
    const label = field(8) || "0";
    if (label.length > 160 || (!layers.has(label) && layers.size >= 160))
      throw Error("Há camadas demais ou nomes muito longos.");
    if (!layers.has(label)) layers.set(label, []);
    if(field(67)==="1" || (field(410) && field(410)!=="Model"))return;
    const counts=inventory.get(label)??{};counts[type]=(counts[type]??0)+1;inventory.set(label,counts);
    if (
      !["LWPOLYLINE", "LINE", "POINT", "MTEXT", "INSERT", "TEXT"].includes(
        type,
      ) ||
      field(67) === "1" ||
      (type === "LWPOLYLINE" && attrs.some(([k, v]) => k === 42 && Number(v) !== 0)) ||
      Number(field(230) ?? 1) !== 1 ||
      [210, 220].some((k) => Number(field(k) ?? 0) !== 0)
    ) {
      skip(label);
      return;
    }
    const xy: number[] = [];
    const coordinate = (value: string) => {
      if (!value || !Number.isFinite(Number(value)))
        throw Error("Coordenada inválida.");
      return Number(value);
    };
    if (type === "LWPOLYLINE") {
      // Cada par pertence a um vértice. Preservar a sequência do contorno.
      for (const [k, v] of attrs) {
        if (k !== 10 && k !== 20) continue;
        if (k !== (xy.length % 2 === 0 ? 10 : 20))
          throw Error("Coordenada de vértice incompleta.");
        xy.push(coordinate(v));
      }
      if (xy.length < 4 || xy.length % 2 || Number(field(90)) !== xy.length / 2)
        throw Error("Geometria incompleta.");
    } else {
      // 11/21 é o destino de LINE. Em textos pode indicar alinhamento.
      const required = type === "LINE" ? [10, 20, 11, 21] : [10, 20];
      for (const code of required) {
        const values = attrs.filter(([k]) => k === code);
        if (values.length !== 1)
          throw Error(`Coordenada ${code} ausente ou repetida em ${type}.`);
        xy.push(coordinate(values[0][1]));
      }
    }
    if (type === "LINE" && xy[0] === xy[2] && xy[1] === xy[3])
      throw Error("Linha sem extensão.");
    points += xy.length / 2;
    if (points > 250000) throw Error("O desenho excede o limite desta versão.");
    layers.get(label)!.push({
      kind: type,
      xy,
      closed: type === "LWPOLYLINE" && !!(Number(field(70)) & 1),
      ...(field(5)?{ref:field(5)}:{}),
      ...(["TEXT","MTEXT"].includes(type)?{text:attrs.filter(([k])=>k===1||k===3).map(([,v])=>v).join("").slice(0,4000)}:{}),
      ...(type==="INSERT"?{block:field(2)}:{}),
    });
  }
  let pendingSection=false;
  for (const [raw,v] of pairs()) {
    const code = Number(raw);
    if (!raw || !Number.isInteger(code))
      throw Error("Estrutura DXF inválida.");
    if(pendingSection){pendingSection=false;section=code===2&&v==="ENTITIES";seen ||= section;}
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
        section=false;pendingSection=true;continue;
      }
      if (section) type = v;
    } else if (section && type) attrs.push([code, v]);
  }
  if (!seen || !end || section || !points)
    throw Error("Arquivo incompleto ou sem geometria compatível.");
  return {
    layers,
    issues: [] as string[],
    inventory: Object.fromEntries(inventory),
    archival,
    omissions: Object.fromEntries(omissions),
    skipped: Object.fromEntries(skipped),
    points,
  };
}
