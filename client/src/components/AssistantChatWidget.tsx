import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, MessageCircle, Minimize2, Send, Sparkles, X } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import "./AssistantChatWidget.css";

type Message = { id: number; role: "assistant" | "user"; text: string };

const initialMessages: Message[] = [
  {
    id: 1,
    role: "assistant",
    text: "Olá! Sou o assistente do MatrixIA. Este é um protótipo visual — em breve poderei ajudar você a explorar informações da plataforma.",
  },
];

const suggestions = [
  "Quantas famílias ainda preciso visitar?",
  "O que posso acompanhar no MatrixIA?",
];

function demoReply(question: string) {
  const normalized = question.toLocaleLowerCase("pt-BR");
  if (normalized.includes("família") || normalized.includes("visita")) {
    return "Essa pergunta poderá ser respondida quando o assistente estiver conectado aos dados. Por enquanto, esta conversa é apenas demonstrativa e não consulta informações reais.";
  }
  return "Boa pergunta! Nesta etapa estou apenas simulando a conversa. Ainda não estou conectado à inteligência artificial nem aos dados do MatrixIA.";
}

export default function AssistantChatWidget() {
  const [user, setUser] = useState<User | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [draft, setDraft] = useState("");
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const nextId = useRef(2);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setUser(data.session?.user ?? null);
      setSessionReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        setOpen(false);
        setMessages(initialMessages);
        nextId.current = 2;
      }
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (open && !minimized) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, open, minimized]);

  if (!sessionReady || !user) return null;

  const sendMessage = (text: string) => {
    const question = text.trim();
    if (!question) return;
    setMessages((current) => [
      ...current,
      { id: nextId.current++, role: "user", text: question },
      { id: nextId.current++, role: "assistant", text: demoReply(question) },
    ]);
    setDraft("");
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    sendMessage(draft);
  };

  return (
    <div className="matrixia-assistant" aria-live="polite">
      {open && !minimized && (
        <section className="matrixia-chat-panel" aria-label="Chat demonstrativo do MatrixIA">
          <header className="matrixia-chat-header">
            <div className="matrixia-chat-brand-icon"><Bot size={21} strokeWidth={1.9} /></div>
            <div className="matrixia-chat-heading">
              <strong>Assistente MatrixIA</strong>
              <span><i /> Protótipo visual</span>
            </div>
            <button className="matrixia-chat-icon-button" type="button" onClick={() => setMinimized(true)} aria-label="Minimizar conversa"><Minimize2 size={17} /></button>
            <button className="matrixia-chat-icon-button" type="button" onClick={() => setOpen(false)} aria-label="Fechar conversa"><X size={19} /></button>
          </header>

          <div className="matrixia-chat-notice"><Sparkles size={14} /> Demonstração: sem conexão com IA ou dados reais.</div>

          <div className="matrixia-chat-messages" role="log" aria-label="Mensagens da conversa">
            <div className="matrixia-chat-day">HOJE</div>
            {messages.map((message) => (
              <div className={`matrixia-chat-row matrixia-chat-row--${message.role}`} key={message.id}>
                {message.role === "assistant" && <span className="matrixia-chat-avatar"><Bot size={16} /></span>}
                <p className="matrixia-chat-bubble">{message.text}</p>
              </div>
            ))}
            {messages.length === 1 && (
              <div className="matrixia-chat-suggestions">
                <span>Experimente perguntar</span>
                {suggestions.map((suggestion) => (
                  <button type="button" key={suggestion} onClick={() => sendMessage(suggestion)}>{suggestion}</button>
                ))}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <form className="matrixia-chat-compose" onSubmit={handleSubmit}>
            <label className="matrixia-chat-input-wrap">
              <span className="sr-only">Escreva sua mensagem</span>
              <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Escreva sua pergunta..." />
            </label>
            <button type="submit" className="matrixia-chat-send" disabled={!draft.trim()} aria-label="Enviar mensagem"><Send size={17} /></button>
          </form>
          <div className="matrixia-chat-footnote">Respostas ilustrativas · MatrixIA</div>
        </section>
      )}

      {open && minimized && (
        <button className="matrixia-chat-minimized" type="button" onClick={() => setMinimized(false)}>
          <span className="matrixia-chat-brand-icon"><Bot size={19} /></span><span>Assistente MatrixIA</span><MessageCircle size={16} />
        </button>
      )}

      {!open && (
        <button className="matrixia-assistant-launcher" type="button" onClick={() => { setOpen(true); setMinimized(false); }} aria-label="Abrir assistente MatrixIA">
          <Bot size={27} strokeWidth={1.8} />
          <span className="matrixia-assistant-launcher-label">Assistente</span>
          <span className="matrixia-assistant-launcher-dot" />
        </button>
      )}
    </div>
  );
}
