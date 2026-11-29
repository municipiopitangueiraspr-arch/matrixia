type Props = { error: string; notice: string; onDismiss: () => void };

export function CentralAlerts({ error, notice, onDismiss }: Props) {
  if (!error && !notice) return null;
  return <div className={`proc-alert ${notice && !error ? "proc-alert--success" : ""}`} role={error ? "alert" : "status"}><span>{notice || error}</span><button type="button" onClick={onDismiss}>Fechar</button></div>;
}
