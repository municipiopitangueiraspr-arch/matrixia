const normalize = (value: unknown) => String(value ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("pt-BR")
  .trim();

export function getInventoryPage<T>(
  rows: T[],
  search: unknown,
  page: number,
  textForRow: (row: T) => string,
  pageSize = 25,
) {
  const query = normalize(search);
  const filtered = rows.filter((row) => normalize(textForRow(row)).includes(query));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.max(1, Math.min(page, pageCount));
  return {
    query,
    currentPage,
    total: filtered.length,
    rows: filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize),
  };
}

export function getInventoryProgress(items: { lido_em?: unknown }[]) {
  const total = items.length;
  const reviewed = items.filter((item) => Boolean(item.lido_em)).length;
  return {
    total,
    reviewed,
    pending: total - reviewed,
    percent: total ? Math.round(reviewed / total * 100) : 0,
  };
}
