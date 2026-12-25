import {
  createContext,
  useCallback,
  useLayoutEffect,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ModuleLoading } from "../components/ModuleLoading";
import { Mia } from "./Mia";
import "./transition.css";

export const NoticeReady = createContext<(() => void) | undefined>(undefined);

function ScreenMounted({ notify }: { notify: () => void }) {
  useLayoutEffect(() => {
    notify();
  }, [notify]);
  return null;
}
type Props = {
  destination?: "pending" | "hall" | "screen";
  started: number | null;
  authenticated: boolean;
  done: () => void;
  children: ReactNode;
};

// Measure from the click, not from the end of the network request.
export function LoginTransition({
  destination = "hall",
  started,
  authenticated,
  done,
  children,
}: Props) {
  const [readyFor, setReadyFor] = useState<{started: number; destination: "hall" | "screen"} | null>(null);
  const overlay = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const wasActive = useRef(false);
  const [slowFor, setSlowFor] = useState<number | null>(null);
  const active = started !== null;
  const ready =
    active &&
    authenticated &&
    destination !== "pending" &&
    readyFor?.started === started &&
    readyFor.destination === destination;
  const markReady = useCallback(() => {
    if (started !== null && authenticated && destination !== "pending") {
      setReadyFor({started, destination});
    }
  }, [started, authenticated, destination]);
  // Reset readiness on logout or a new permission check. An obsolete Hall
  // callback must never unlock a different destination or a later login.
  useLayoutEffect(() => {
    if (!active || !authenticated || destination === "pending") setReadyFor(null);
  }, [active, authenticated, destination, started]);
  useLayoutEffect(() => {
    if (active && !wasActive.current) {
      overlay.current?.focus({preventScroll: true});
    } else if (!active && wasActive.current) {
      const target = content.current?.querySelector<HTMLElement>(".mia-box input") ??
        content.current?.querySelector<HTMLElement>(".dashboard-main, main, [role=alert]");
      if (target) {
        if (target.tabIndex < 0 && !target.hasAttribute("tabindex")) target.tabIndex = -1;
        target.focus({preventScroll: true});
      }
    }
    wasActive.current = active;
  }, [active]);
  useEffect(() => {
    if (started === null || ready) return;
    const slow = window.setTimeout(
      () => setSlowFor(started),
      Math.max(0, 12000 - (performance.now() - started))
    );
    return () => window.clearTimeout(slow);
  }, [started, ready]);
  useEffect(() => {
    if (!ready || started === null) return;
    const timer = window.setTimeout(
      done,
      Math.max(0, 2400 - (performance.now() - started))
    );
    return () => window.clearTimeout(timer);
  }, [started, ready, done]);

  return (
    <>
      <div
        ref={content}
        className={active ? "mia-preparing-content" : undefined}
        style={active ? undefined : { display: "contents" }}
        inert={active}
        aria-hidden={active || undefined}
      >
        <NoticeReady.Provider
          value={
            active && authenticated && destination === "hall"
              ? markReady
              : undefined
          }
        >
          <Suspense fallback={<ModuleLoading />}>
            {children}
            {active && authenticated && destination === "screen" && (
              <ScreenMounted notify={markReady} />
            )}
          </Suspense>
        </NoticeReady.Provider>
      </div>
      {active && (
        <section
          ref={overlay}
          tabIndex={-1}
          className="mia-wait"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <Mia />
          <div className="mia-wait-copy">
            <h1>
              {authenticated
                ? "Preparando seu ambiente…"
                : "Verificando seu acesso…"}
            </h1>
            <div className="mia-trail" aria-hidden="true" />
            {slowFor === started && !ready && (
              <div>
                <p>A conexão está demorando um pouco.</p>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => window.location.reload()}
                >
                  Recarregar página
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
