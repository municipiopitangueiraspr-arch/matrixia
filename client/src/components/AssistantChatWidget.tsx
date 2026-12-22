import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, MessageCircle, Minimize2, Send, Sparkles, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import "./AssistantChatWidget.css";

type Message = { id: number; role: "assistant" | "user"; text: string };
type AssistantResponse = { answer?: string; error?: string };

const initialMessages: Message[] = [
  {
    id: 1,
    role: "assistant",
    text: "Olá! Sou o assistente do MatrixIA. Faça uma pergunta sobre os dados da plataforma; neste ambiente de testes, as consultas são somente para leitura.",
  },
];

const suggestions = [
  "Quantas famílias ainda preciso visitar este mês?",
  "O que posso acompanhar no MatrixIA?",
];

async function responseError(error: unknown): Promise<string> {
  const context = (error as { context?: unknown } | null)?.context;
  if (context instanceof Response) {
    const payload = await context.clone().json().catch(() => null) as AssistantResponse | null;
    if (payload?.error) return payload.error;
    if (context.status === 401) return "Entre novamente no MatrixIA para continuar.";
  }
  return error instanceof Error ? error.message : "Não foi possível consultar o assistente agora.";
}

export default function AssistantChatWidget() {
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [loading, setLoading] = useState(false);
  const nextId = useRef(2);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && !minimized) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, open, minimized, loading]);

  const sendMessage = async (text: string) => {
    const question = text.trim();
    if (!question || loading) return;

    const history = messages.slice(-10).map(({ role, text: messageText }) => ({ role, text: messageText }));
    setMessages((current) => [...current, { id: nextId.current++, role: "user", text: question }]);
    setDraft("");
    setLoading(true);

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) throw new Error("Entre novamente no MatrixIA para usar o assistente.");

      const { data, error } = await supabase.functions.invoke<AssistantResponse>("matrixia-assistant", {
        body: { question, history },
      });
      if (error) throw new Error(await responseError(error));
      if (data?.error) throw new Error(data.error);
      if (typeof data?.answer !== "string" || !data.answer.trim()) {
        throw new Error("O assistente não retornou uma resposta. Tente novamente.");
      }
      setMessages((current) => [...current, { id: nextId.current++, role: "assistant", text: data.answer!.trim() }]);
    } catch (error) {
      const message = await responseError(error);
      setMessages((current) => [...current, { id: nextId.current++, role: "assistant", text: message }]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void sendMessage(draft);
  };

  return (
    <div className="matrixia-assistant" aria-live="polite">
      {open && !minimized && (
        <section className="matrixia-chat-panel" aria-label="Chat do assistente MatrixIA" aria-busy={loading}>
          <header className="matrixia-chat-header">
            <div className="matrixia-chat-brand-icon"><Bot size={21} strokeWidth={1.9} /></div>
            <div className="matrixia-chat-heading">
              <strong>Assistente MatrixIA</strong>
              <span>Qwen 3 8B · somente leitura</span>
            </div>
            <button className="matrixia-chat-icon-button" type="button" onClick={() => setMinimized(true)} aria-label="Minimizar conversa"><Minimize2 size={17} /></button>
            <button className="matrixia-chat-icon-button" type="button" onClick={() => setOpen(false)} aria-label="Fechar conversa"><X size={19} /></button>
          </header>

          <div className="matrixia-chat-notice"><Sparkles size={14} /> Ambiente de testes · consultas não gravam dados.</div>

          <div className="matrixia-chat-messages" role="log" aria-label="Mensagens da conversa">
            <div className="matrixia-chat-day">HOJE</div>
            {messages.map((message) => (
              <div className={`matrixia-chat-row matrixia-chat-row--${message.role}`} key={message.id}>
                {message.role === "assistant" && <span className="matrixia-chat-avatar"><Bot size={16} /></span>}
                <p className="matrixia-chat-bubble">{message.text}</p>
              </div>
            ))}
            {loading && (
              <div className="matrixia-chat-row matrixia-chat-row--assistant" role="status">
                <span className="matrixia-chat-avatar"><Bot size={16} /></span>
                <p className="matrixia-chat-bubble">Consultando os dados em modo somente leitura…</p>
              </div>
            )}
            {messages.length === 1 && (
              <div className="matrixia-chat-suggestions">
                <span>Experimente perguntar</span>
                {suggestions.map((suggestion) => (
                  <button type="button" key={suggestion} onClick={() => void sendMessage(suggestion)} disabled={loading}>{suggestion}</button>
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form className="matrixia-chat-compose" onSubmit={handleSubmit}>
            <label className="matrixia-chat-input-wrap">
              <span className="sr-only">Escreva sua mensagem</span>
              <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Escreva sua pergunta..." disabled={loading} maxLength={2000} />
            </label>
            <button type="submit" className="matrixia-chat-send" disabled={!draft.trim() || loading} aria-label="Enviar mensagem"><Send size={17} /></button>
          </form>
          <div className="matrixia-chat-footnote">Consultas somente leitura · MatrixIA</div>
        </section>
      )}

      {open && minimized && (
        <button className="matrixia-chat-minimized" type="button" onClick={() => setMinimized(false)}>
          <span className="matrixia-chat-brand-icon"><Bot size={19} /></span><span>Assistente MatrixIA</span><MessageCircle size={16} />
        </button>
      )}

      {!open && (
        <button className="matrixia-assistant-launcher" type="button" onClick={() => { setOpen(true); setMinimized(false); }} aria-label="Abrir assistente MatrixIA">
          <span className="matrixia-assistant-launcher-icon" aria-hidden="true"><Bot size={22} strokeWidth={1.8} /></span>
          <span className="matrixia-assistant-launcher-label">Assistente</span>
        </button>
      )}
    </div>
  );
}
