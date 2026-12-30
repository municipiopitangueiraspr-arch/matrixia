import { useState, useEffect } from "react";
import { client } from "./api";
import { Camera, ChevronLeft } from "lucide-react";
import "./profile.css";
type Scope = {
  id: string;
  role: string;
  sec: string;
  section: string;
  department: string;
  dept: string;
  unit: string;
  journeys: string[];
  configured: boolean;
};
export type Profile = {
  name: string;
  preferred: string;
  job: string;
  phone: string;
  photo: string;
  contexts: Scope[];
};
export const keyOf = (c: Scope) => c.id + ":" + c.dept;
const roles: Record<string, string> = {
  admin: "Administrador",
  prefeito: "Prefeito",
  secretario: "Secretário",
  servidor: "Servidor",
  operacional: "Operacional",
};
export const caption = (c: Scope) =>
  [c.department || c.section, c.unit, roles[c.role]]
    .filter(Boolean)
    .join(" · ");
export async function profile(
  target: string | null = null,
  edit: object | null = null,
): Promise<Profile> {
  if (!client) throw Error("Serviço indisponível.");
  const { data, error } = await client.rpc("mia_profile_g01", {
    p_target: target,
    p_edit: edit,
  });
  if (error || !data)
    throw Error("Não foi possível consultar ou salvar o perfil.");
  return data;
}
async function portrait(file: File) {
  if (
    file.size > 5 * 1024 * 1024 ||
    !["image/png", "image/jpeg", "image/webp"].includes(file.type)
  )
    throw Error();
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas"),
    side = Math.min(img.width, img.height);
  canvas.width = canvas.height = 200;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, 200, 200);
  ctx.drawImage(
    img,
    (img.width - side) / 2,
    (img.height - side) / 2,
    side,
    side,
    0,
    0,
    200,
    200,
  );
  img.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}
export function Identity({
  p,
  back,
  saved,
  changed,
}: {
  changed: () => void;
  p: Profile;
  back: () => void;
  saved: (p: Profile) => void;
}) {
  const [photo, setPhoto] = useState(p.photo),
    [status, note] = useState(""),
    [pending, wait] = useState(false);
  return (
    <section className="identity">
      <button disabled={pending} onClick={back}>
        <ChevronLeft />
        Espaço MIA
      </button>
      <h1>Meu perfil</h1>
      <div className="identity-grid">
        <form
          className="card"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            wait(true);
            note("");
            try {
              saved(
                await profile(null, {
                  preferred: f.get("preferred"),
                  phone: f.get("phone"),
                  photo,
                }),
              );
              note("Perfil atualizado.");
            } catch {
              note(
                "Não foi possível salvar. Confira o telefone e tente novamente.",
              );
            } finally {
              wait(false);
            }
          }}
        >
          <fieldset disabled={pending}>
            <div className="portrait">
              {photo ? <img src={photo} alt="Foto de perfil" /> : p.name[0]}
            </div>
            <h2>{p.name}</h2>
            <p>{p.job || "Cargo ainda não informado"}</p>
            <label className="take">
              <Camera size={18} />
              Trocar foto
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  wait(true);
                  note("");
                  try {
                    setPhoto(await portrait(file));
                  } catch {
                    note("Escolha uma imagem JPG, PNG ou WebP de até 5 MB.");
                  } finally {
                    wait(false);
                  }
                }}
              />
            </label>
            {photo && (
              <button type="button" onClick={() => setPhoto("")}>
                Remover foto
              </button>
            )}
            <label>
              Como prefere ser chamado?
              <input
                name="preferred"
                maxLength={80}
                defaultValue={p.preferred || ""}
                placeholder={p.name.split(" ")[0]}
              />
            </label>
            <label>
              Telefone
              <input
                type="tel"
                name="phone"
                maxLength={24}
                defaultValue={p.phone || ""}
                placeholder="(43) 99999-0000"
              />
            </label>
            <button className="primary">Salvar alterações</button>
            <p role="status">{status}</p>
          </fieldset>
        </form>
        <aside className="card">
          <h2>Minhas jornadas</h2>
          <p>Seus vínculos e atividades são definidos pela administração.</p>
          {p.contexts.map((c) => (
            <article key={keyOf(c)}>
              <small>{c.section || "Prefeitura"}</small>
              <h3>{caption(c)}</h3>
              {c.journeys.map((j) => (
                <p key={j}>{j}</p>
              ))}
              {!c.journeys.length && <p>Nenhuma jornada atribuída.</p>}
            </article>
          ))}
          <details>
            <summary>Alterar senha</summary>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  f = new FormData(form);
                if (f.get("next") !== f.get("repeat")) {
                  note("A confirmação da senha está diferente.");
                  return;
                }
                wait(true);
                try {
                  const result = await client?.auth.updateUser({
                    current_password: String(f.get("current")),
                    password: String(f.get("next")),
                  });
                  if (!result || result.error) throw Error();
                  form.reset();
                  changed();
                } catch {
                  note(
                    "Não foi possível trocar a senha. Confira a senha atual e a nova.",
                  );
                } finally {
                  wait(false);
                }
              }}
            >
              <label>
                Senha atual
                <input
                  required
                  type="password"
                  name="current"
                  autoComplete="current-password"
                />
              </label>
              <label>
                Nova senha · mínimo de 12 caracteres
                <input
                  required
                  minLength={12}
                  maxLength={128}
                  type="password"
                  name="next"
                  autoComplete="new-password"
                />
              </label>
              <label>
                Confirme a senha
                <input
                  required
                  type="password"
                  name="repeat"
                  autoComplete="new-password"
                />
              </label>
              <button disabled={pending}>Confirmar troca</button>
            </form>
          </details>
        </aside>
      </div>
    </section>
  );
}
export function Assignments({
  id,
  depts,
}: {
  id: string;
  depts: { sec: string; code: string; name: string }[];
}) {
  const [p, set] = useState<Profile>(),
    [msg, note] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    let live = true;
    profile(id)
      .then((x) => {
        if (live) set(x);
      })
      .catch(() => {
        if (live) note("Perfil indisponível.");
      });
    return () => {
      live = false;
    };
  }, [id]);
  async function save(edit: object) {
    wait(true);
    note("");
    try {
      set(await profile(id, edit));
      note("Alteração salva.");
    } catch {
      note("Não foi possível salvar. Confira o vínculo.");
    } finally {
      wait(false);
    }
  }
  return (
    <details className="assign">
      <summary>Cargo, departamentos e jornadas</summary>
      {p && (
        <fieldset disabled={busy}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save({ job: new FormData(e.currentTarget).get("job") });
            }}
          >
            <label>
              Cargo principal
              <input name="job" maxLength={100} defaultValue={p.job || ""} />
            </label>
            <button>Salvar cargo</button>
          </form>
          <p>
            As jornadas registram atividades atribuídas. O acesso aos módulos
            depende das permissões do sistema.
          </p>
          {p.contexts.map((c) => (
            <div key={keyOf(c)}>
              <h3>{caption(c)}</h3>
              <form
                key={JSON.stringify(c.journeys)}
                onSubmit={(e) => {
                  e.preventDefault();
                  void save({
                    placement: c.id,
                    dept: c.dept,
                    journeys: String(
                      new FormData(e.currentTarget).get("tasks"),
                    ).split("\n"),
                  });
                }}
              >
                <label>
                  Jornadas, uma por linha
                  <textarea
                    name="tasks"
                    rows={3}
                    defaultValue={c.journeys.join("\n")}
                  />
                </label>
                <button>Salvar jornadas</button>
              </form>
              {c.configured && c.dept && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm("Retirar este departamento e suas jornadas?"))
                      void save({
                        placement: c.id,
                        dept: c.dept,
                        remove: "yes",
                      });
                  }}
                >
                  Retirar departamento
                </button>
              )}
            </div>
          ))}
          {p.contexts
            .filter(
              (c, i, a) => c.sec && a.findIndex((v) => v.id === c.id) === i,
            )
            .map((c) => {
              const options = depts.filter(
                (d) =>
                  d.sec === c.sec &&
                  !p.contexts.some(
                    (v) =>
                      v.id === c.id &&
                      (v.dept === d.code || v.department === d.name),
                  ),
              );
              return options.length ? (
                <form
                  key={c.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void save({
                      placement: c.id,
                      dept: new FormData(e.currentTarget).get("dep"),
                      journeys: [],
                    });
                  }}
                >
                  <label>
                    {c.section}
                    <select name="dep" required>
                      <option value="">Escolha o departamento</option>
                      {options.map((d) => (
                        <option key={d.code} value={d.code}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button>Adicionar departamento</button>
                </form>
              ) : null;
            })}
        </fieldset>
      )}
      <p role="status">{msg}</p>
    </details>
  );
}
