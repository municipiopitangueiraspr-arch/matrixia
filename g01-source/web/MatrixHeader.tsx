import { useId, useRef, useState } from "react";
import { Bell, ChevronDown, LogOut, Settings2 } from "lucide-react";

// Same mark and header geometry as the original MatrixIA Espaço MIA.
function MatrixLogo() {
  const brand = useId();
  return (
    <span className="mia-logo" aria-label="MatrixIA">
      <svg viewBox="0 0 90 60" aria-hidden="true">
        <defs>
          <linearGradient id={brand}>
            <stop stopColor="#4311d1" />
            <stop offset=".52" stopColor="#386ee4" />
            <stop offset="1" stopColor="#38e0c1" />
          </linearGradient>
        </defs>
        <path
          fill={`url(#${brand})`}
          d="M2 43L14 11Q21 -4 33 8L46 24L60 7Q73 -5 79 12L89 43Q92 60 77 57Q73 56 64 41L55 52Q46 62 36 52L24 40L17 53Q-2 65 2 43Z"
        />
        <path
          fill="#133b97"
          opacity=".35"
          d="M46 24L33 40L24 30L24 40L36 52Q46 62 55 52L64 41Z"
        />
      </svg>
      Matrix<span>IA</span>
    </span>
  );
}

export function MatrixHeader({
  name,
  photo,
  personal,
  context,
  home,
  manage,
  exit,
  busy = false,
  preview = false,
}: {
  name?: string;
  photo?: string;
  personal?: () => void;
  context?: import("react").ReactNode;
  home?: () => void;
  manage?: () => void;
  exit?: () => void;
  busy?: boolean;
  preview?: boolean;
}) {
  const [open, toggle] = useState(false);
  const account = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const initials =
    name
      ?.trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join("") || "U";
  const close = () => {
    toggle(false);
    account.current?.focus();
  };
  return (
    <header className="mia-space-header">
      {home ? (
        <button
          type="button"
          className="mia-brand-button"
          aria-label="Voltar ao Espaço MIA"
          disabled={busy}
          onClick={() => {
            toggle(false);
            home();
          }}
        >
          <MatrixLogo />
        </button>
      ) : (
        <div className="mia-brand-button">
          <MatrixLogo />
        </div>
      )}
      <div
        className="mia-space-tools"
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) close();
        }}
      >
        {name && (
          <>
            <button
              type="button"
              className="mia-icon-button"
              aria-label="Comunicados institucionais"
              title="Comunicados institucionais ainda não disponíveis nesta etapa"
              disabled
            >
              <Bell size={21} />
            </button>
            {context}
            {personal && (
              <button
                type="button"
                className="mia-icon-button"
                aria-label="Configurações"
                disabled={busy}
                onClick={() => toggle(!open)}
              >
                <Settings2 size={21} />
              </button>
            )}
            {!personal && manage && (
              <button
                type="button"
                className="mia-icon-button"
                aria-label="Administração"
                title="Administração"
                disabled={busy}
                onClick={() => {
                  toggle(false);
                  manage();
                }}
              >
                <Settings2 size={21} />
              </button>
            )}
            <div
              className="mia-account-wrap"
              onKeyDown={(e) => {
                if (e.key === "Escape" && open) {
                  e.stopPropagation();
                  close();
                }
              }}
            >
              <button
                ref={account}
                type="button"
                className="mia-account-button"
                aria-label="Minha conta"
                aria-expanded={open}
                aria-controls={menuId}
                disabled={busy}
                onClick={() => toggle(!open)}
              >
                <span>
                  {photo ? (
                    <img className="mini" src={photo} alt="" />
                  ) : (
                    initials
                  )}
                </span>
                <ChevronDown size={15} aria-hidden="true" />
              </button>
              {open && (
                <div className="mia-account-menu" id={menuId}>
                  <strong>{name}</strong>
                  {personal && (
                    <button
                      className="choice"
                      disabled={busy}
                      onClick={() => {
                        toggle(false);
                        personal();
                      }}
                    >
                      Meu perfil
                    </button>
                  )}
                  {personal && manage && (
                    <button
                      className="choice"
                      disabled={busy}
                      onClick={() => {
                        toggle(false);
                        manage();
                      }}
                    >
                      Governança
                    </button>
                  )}
                  {exit && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        toggle(false);
                        exit();
                      }}
                    >
                      <LogOut size={17} />
                      {preview ? "Voltar ao login" : "Sair da conta"}
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
        {!name && exit && (
          <button type="button" disabled={busy} onClick={exit}>
            <LogOut size={17} />
            Sair
          </button>
        )}
      </div>
    </header>
  );
}
