export type LibraryReportRow = {
  id?: string | number;
  status?: string | null;
  data_retirada?: string | null;
  data_devolucao?: string | null;
  emprestimo_id?: string | number | null;
  exemplar_id?: string | number | null;
  livro_id?: string | number | null;
  codigo?: string | null;
  leitor_id?: string | number | null;
  prazo_devolucao?: string | null;
};

export type LibraryReportInput = {
  loans: LibraryReportRow[];
  loanItems: LibraryReportRow[];
  copies: LibraryReportRow[];
  overdue: LibraryReportRow[];
  periodDays: number;
  status: string;
  now?: Date;
};

function matchesStatus(loan: LibraryReportRow | undefined, status: string): boolean {
  return status === "TODOS" || loan?.status === status;
}

export function getLibraryReportData({
  loans,
  loanItems,
  copies,
  overdue,
  periodDays,
  status,
  now = new Date(),
}: LibraryReportInput) {
  const normalizedPeriod = Number.isFinite(periodDays) && periodDays > 0 ? periodDays : 30;
  const cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() - normalizedPeriod);
  const isInPeriod = (value: unknown) => {
    if (value === null || value === undefined || value === "") return false;
    const timestamp = value instanceof Date ? value : new Date(String(value));
    return !Number.isNaN(timestamp.getTime()) && timestamp >= cutoff;
  };
  const isLoanInPeriod = (loan: LibraryReportRow) =>
    !loan.data_retirada || isInPeriod(loan.data_retirada);

  const loansById = new Map<string, LibraryReportRow>();
  loans.forEach((loan) => {
    if (loan.id !== null && loan.id !== undefined) loansById.set(String(loan.id), loan);
  });

  const filteredLoans = loans.filter((loan) =>
    isLoanInPeriod(loan) && matchesStatus(loan, status)
  );
  const returnedItems = loanItems.filter((item) => {
    if (!item.data_devolucao || !isInPeriod(item.data_devolucao)) return false;
    const loan = item.emprestimo_id === null || item.emprestimo_id === undefined
      ? undefined
      : loansById.get(String(item.emprestimo_id));
    return matchesStatus(loan, status);
  });

  const overdueIds = new Set(overdue.map((loan) => String(loan.id)));
  const delayedLoans = filteredLoans.filter((loan) => overdueIds.has(String(loan.id)));
  const activeLoans = filteredLoans.filter((loan) =>
    ["ABERTO", "PARCIAL", "ATRASADO"].includes(String(loan.status))
  );

  const copiesById = new Map<string, LibraryReportRow>();
  copies.forEach((copy) => {
    if (copy.id !== null && copy.id !== undefined) copiesById.set(String(copy.id), copy);
  });
  const bookCounts = new Map<string, number>();
  const countItemBook = (item: LibraryReportRow) => {
    if (item.exemplar_id === null || item.exemplar_id === undefined) return;
    const copy = copiesById.get(String(item.exemplar_id));
    if (copy?.livro_id === null || copy?.livro_id === undefined) return;
    const bookId = String(copy.livro_id);
    bookCounts.set(bookId, (bookCounts.get(bookId) || 0) + 1);
  };

  // Cada retirada e cada devolução são eventos distintos de circulação.
  returnedItems.forEach(countItemBook);
  const filteredLoanIds = new Set(filteredLoans.map((loan) => String(loan.id)));
  loanItems
    .filter((item) => item.emprestimo_id !== null
      && item.emprestimo_id !== undefined
      && filteredLoanIds.has(String(item.emprestimo_id)))
    .forEach(countItemBook);

  const topBooks = Array.from(bookCounts, ([bookId, count]) => ({ bookId, count }))
    .sort((a, b) => b.count - a.count || a.bookId.localeCompare(b.bookId, "pt-BR", { numeric: true }))
    .slice(0, 5);

  return { filteredLoans, returnedItems, delayedLoans, activeLoans, topBooks };
}

export function buildLibraryCirculationCsv(
  loans: LibraryReportRow[],
  readerName: (readerId: string | number | null | undefined) => string,
): string {
  const rows = [
    ["codigo", "leitor", "retirada", "prazo", "status"],
    ...loans.map((loan) => [
      loan.codigo || loan.id || "",
      readerName(loan.leitor_id),
      loan.data_retirada || "",
      loan.prazo_devolucao || "",
      loan.status || "",
    ]),
  ];
  const csv = rows
    .map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"', '""')}"`).join(","))
    .join("\r\n");
  return `\uFEFF${csv}`;
}
