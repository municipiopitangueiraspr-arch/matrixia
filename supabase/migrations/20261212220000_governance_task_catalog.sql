-- Governança por módulos e tarefas: catálogo inicial da Biblioteca.
-- Esta migration cria a estrutura e os helpers de consulta.
-- O enforcement das operações da Biblioteca será ativado em migration posterior.

BEGIN;

INSERT INTO public.municipal_modules (
  id, label, description, icon_name, is_ready, status_label, sort_order
)
VALUES (
  'biblioteca',
  'Gestão da Biblioteca Municipal',
  'Catálogo, leitores, circulação, reservas, inventário e documentos.',
  'Library',
  true,
  'Disponível',
  20
)
ON CONFLICT (id) DO UPDATE
SET label = EXCLUDED.label,
    description = EXCLUDED.description,
    icon_name = EXCLUDED.icon_name,
    is_ready = EXCLUDED.is_ready,
    status_label = EXCLUDED.status_label,
    sort_order = EXCLUDED.sort_order,
    updated_at = now();

CREATE TABLE IF NOT EXISTS public.municipal_module_tasks (
  id text PRIMARY KEY,
  module_id text NOT NULL REFERENCES public.municipal_modules(id) ON UPDATE CASCADE,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  operation text NOT NULL CHECK (operation IN ('read', 'write', 'status', 'sensitive', 'batch', 'export')),
  risk text NOT NULL CHECK (risk IN ('consulta', 'gravacao', 'status', 'sensivel', 'lote', 'saida_dados')),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS municipal_module_tasks_module_active_idx
  ON public.municipal_module_tasks (module_id, is_active, sort_order, id);

CREATE TABLE IF NOT EXISTS public.municipal_assignment_tasks (
  assignment_id uuid NOT NULL REFERENCES public.municipal_user_assignments(id) ON DELETE CASCADE,
  task_id text NOT NULL REFERENCES public.municipal_module_tasks(id) ON UPDATE CASCADE,
  active boolean NOT NULL DEFAULT true,
  valid_from date,
  valid_until date,
  justification text,
  granted_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (assignment_id, task_id),
  CHECK (valid_until IS NULL OR valid_from IS NULL OR valid_until >= valid_from)
);

CREATE INDEX IF NOT EXISTS municipal_assignment_tasks_task_active_idx
  ON public.municipal_assignment_tasks (task_id, active, valid_from, valid_until);

CREATE INDEX IF NOT EXISTS municipal_assignment_tasks_assignment_active_idx
  ON public.municipal_assignment_tasks (assignment_id, active);

INSERT INTO public.municipal_module_tasks
  (id, module_id, label, description, operation, risk, sort_order)
VALUES
  ('biblioteca.livros.consultar', 'biblioteca', 'Consultar e localizar livros', 'Consultar o catálogo de livros da Biblioteca.', 'read', 'consulta', 10),
  ('biblioteca.livros.cadastrar', 'biblioteca', 'Cadastrar livro', 'Criar obra no catálogo.', 'write', 'gravacao', 20),
  ('biblioteca.livros.editar', 'biblioteca', 'Editar dados de livro', 'Alterar dados bibliográficos de uma obra.', 'write', 'gravacao', 30),
  ('biblioteca.livros.alterar_status', 'biblioteca', 'Inativar ou reativar livro', 'Alterar o estado de disponibilidade da obra.', 'status', 'status', 40),
  ('biblioteca.livros.gerir_autores', 'biblioteca', 'Gerir autores do livro', 'Vincular ou remover autores de uma obra.', 'write', 'gravacao', 50),
  ('biblioteca.livros.gerir_categorias', 'biblioteca', 'Gerir categorias do livro', 'Vincular ou remover categorias de uma obra.', 'write', 'gravacao', 60),
  ('biblioteca.autores.gerir', 'biblioteca', 'Gerir autores', 'Cadastrar, editar e alterar o estado de autores.', 'write', 'gravacao', 70),
  ('biblioteca.editoras.gerir', 'biblioteca', 'Gerir editoras', 'Cadastrar, editar e alterar o estado de editoras.', 'write', 'gravacao', 80),
  ('biblioteca.categorias.gerir', 'biblioteca', 'Gerir categorias', 'Cadastrar, editar e alterar o estado de categorias.', 'write', 'gravacao', 90),
  ('biblioteca.exemplares.consultar', 'biblioteca', 'Consultar exemplares', 'Consultar exemplares e sua situação.', 'read', 'consulta', 100),
  ('biblioteca.exemplares.gerir', 'biblioteca', 'Gerir exemplares', 'Cadastrar e editar exemplares.', 'write', 'gravacao', 110),
  ('biblioteca.exemplares.alterar_situacao', 'biblioteca', 'Alterar situação do exemplar', 'Alterar a situação operacional de um exemplar.', 'status', 'status', 120),
  ('biblioteca.localizacao.consultar', 'biblioteca', 'Consultar localização física', 'Consultar estantes e prateleiras.', 'read', 'consulta', 130),
  ('biblioteca.pessoas.buscar', 'biblioteca', 'Buscar pessoa', 'Buscar pessoa para atendimento ou inscrição.', 'read', 'consulta', 140),
  ('pessoas.cadastrar', 'biblioteca', 'Cadastrar pessoa compartilhada', 'Criar pessoa no cadastro compartilhado.', 'write', 'gravacao', 150),
  ('biblioteca.leitores.consultar', 'biblioteca', 'Consultar leitores', 'Consultar leitores e ficha bibliotecária.', 'read', 'consulta', 160),
  ('biblioteca.leitores.cadastrar', 'biblioteca', 'Criar inscrição de leitor', 'Criar inscrição bibliotecária para uma pessoa.', 'write', 'gravacao', 170),
  ('biblioteca.leitores.editar', 'biblioteca', 'Editar inscrição de leitor', 'Alterar dados da inscrição bibliotecária.', 'write', 'gravacao', 180),
  ('biblioteca.leitores.alterar_status', 'biblioteca', 'Alterar status de leitor', 'Ativar ou inativar inscrição.', 'status', 'status', 190),
  ('biblioteca.circulacao.registrar_emprestimo', 'biblioteca', 'Registrar empréstimo', 'Registrar empréstimo de exemplares.', 'sensitive', 'sensivel', 200),
  ('biblioteca.circulacao.devolucao', 'biblioteca', 'Registrar devolução', 'Registrar devolução parcial ou total.', 'sensitive', 'sensivel', 210),
  ('biblioteca.circulacao.renovar', 'biblioteca', 'Renovar empréstimo', 'Renovar empréstimo conforme regras da Biblioteca.', 'sensitive', 'sensivel', 220),
  ('biblioteca.reservas.consultar', 'biblioteca', 'Consultar reservas', 'Consultar fila e situação das reservas.', 'read', 'consulta', 230),
  ('biblioteca.reservas.registrar', 'biblioteca', 'Registrar reserva', 'Registrar reserva de obra.', 'sensitive', 'sensivel', 240),
  ('biblioteca.reservas.liberar', 'biblioteca', 'Liberar reserva', 'Liberar reserva para retirada.', 'status', 'status', 250),
  ('biblioteca.reservas.processar_fila', 'biblioteca', 'Processar fila de reservas', 'Processar reservas elegíveis em lote.', 'batch', 'lote', 260),
  ('biblioteca.reservas.registrar_retirada', 'biblioteca', 'Registrar retirada de reserva', 'Registrar retirada e operação de circulação associada.', 'sensitive', 'sensivel', 270),
  ('biblioteca.reservas.cancelar', 'biblioteca', 'Cancelar reserva', 'Cancelar reserva com motivo.', 'status', 'status', 280),
  ('biblioteca.reservas.expirar', 'biblioteca', 'Expirar reservas', 'Expirar reservas vencidas em lote.', 'batch', 'lote', 290),
  ('biblioteca.bloqueios.consultar', 'biblioteca', 'Consultar bloqueios', 'Consultar bloqueios e histórico.', 'read', 'consulta', 300),
  ('biblioteca.bloqueios.aplicar', 'biblioteca', 'Aplicar bloqueio', 'Aplicar bloqueio individual.', 'sensitive', 'sensivel', 310),
  ('biblioteca.bloqueios.resolver', 'biblioteca', 'Resolver bloqueio', 'Resolver bloqueio com motivo.', 'sensitive', 'sensivel', 320),
  ('biblioteca.inventario.consultar', 'biblioteca', 'Consultar inventário', 'Consultar inventários e divergências.', 'read', 'consulta', 330),
  ('biblioteca.inventario.iniciar', 'biblioteca', 'Iniciar inventário', 'Iniciar inventário com escopo definido.', 'write', 'gravacao', 340),
  ('biblioteca.inventario.registrar_leitura', 'biblioteca', 'Registrar leitura de inventário', 'Registrar leitura física de exemplar.', 'write', 'gravacao', 350),
  ('biblioteca.inventario.concluir', 'biblioteca', 'Concluir inventário', 'Concluir inventário após revisão.', 'sensitive', 'sensivel', 360),
  ('biblioteca.inventario.cancelar', 'biblioteca', 'Cancelar inventário', 'Cancelar inventário com motivo.', 'sensitive', 'sensivel', 370),
  ('biblioteca.relatorios.consultar', 'biblioteca', 'Consultar relatórios', 'Consultar relatórios e indicadores.', 'read', 'consulta', 380),
  ('biblioteca.relatorios.exportar', 'biblioteca', 'Exportar relatório', 'Exportar dados autorizados em CSV.', 'export', 'saida_dados', 390),
  ('biblioteca.configuracoes.consultar', 'biblioteca', 'Consultar configurações', 'Consultar parâmetros da Biblioteca.', 'read', 'consulta', 400),
  ('biblioteca.configuracoes.editar', 'biblioteca', 'Editar configurações', 'Alterar parâmetros e políticas da Biblioteca.', 'sensitive', 'sensivel', 410),
  ('biblioteca.auditoria.consultar', 'biblioteca', 'Consultar auditoria', 'Consultar histórico de operações.', 'read', 'consulta', 420),
  ('biblioteca.notificacoes.consultar', 'biblioteca', 'Consultar notificações', 'Consultar notificações da Biblioteca.', 'read', 'consulta', 430),
  ('biblioteca.notificacoes.marcar_lida', 'biblioteca', 'Marcar notificação como lida', 'Alterar o estado de leitura de uma notificação.', 'write', 'gravacao', 440),
  ('biblioteca.documentos.consultar', 'biblioteca', 'Consultar documentos', 'Listar e abrir anexos autorizados.', 'read', 'consulta', 450),
  ('biblioteca.documentos.anexar', 'biblioteca', 'Anexar documento', 'Enviar e registrar documento vinculado.', 'write', 'gravacao', 460)
ON CONFLICT (id) DO UPDATE
SET label = EXCLUDED.label,
    description = EXCLUDED.description,
    operation = EXCLUDED.operation,
    risk = EXCLUDED.risk,
    sort_order = EXCLUDED.sort_order,
    updated_at = now();

ALTER TABLE public.municipal_module_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.municipal_assignment_tasks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS municipal_module_tasks_authenticated_read ON public.municipal_module_tasks;
CREATE POLICY municipal_module_tasks_authenticated_read
  ON public.municipal_module_tasks FOR SELECT TO authenticated
  USING (is_active OR public.municipal_governance_is_admin());

DROP POLICY IF EXISTS municipal_assignment_tasks_governance ON public.municipal_assignment_tasks;
CREATE POLICY municipal_assignment_tasks_governance
  ON public.municipal_assignment_tasks FOR ALL TO authenticated
  USING (public.municipal_governance_is_admin())
  WITH CHECK (public.municipal_governance_is_admin());

CREATE OR REPLACE FUNCTION public.municipal_governance_list_task_catalog(p_module_id text DEFAULT NULL)
RETURNS TABLE (
  id text,
  module_id text,
  label text,
  description text,
  operation text,
  risk text,
  is_active boolean,
  sort_order integer,
  version integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT t.id, t.module_id, t.label, t.description, t.operation, t.risk,
         t.is_active, t.sort_order, t.version
  FROM public.municipal_module_tasks t
  WHERE (p_module_id IS NULL OR t.module_id = p_module_id)
    AND (t.is_active OR public.municipal_governance_is_admin())
  ORDER BY t.module_id, t.sort_order, t.id
  LIMIT 500;
$$;

CREATE OR REPLACE FUNCTION public.municipal_user_has_task(p_task_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, auth
AS $$
  SELECT auth.uid() IS NOT NULL
    AND (
      public.municipal_governance_is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.municipal_assignment_tasks at
        JOIN public.municipal_user_assignments a ON a.id = at.assignment_id
        JOIN public.usuarios u ON u.id = a.user_id
        JOIN public.municipal_assignment_modules am
          ON am.assignment_id = a.id
        JOIN public.municipal_module_tasks t
          ON t.id = at.task_id
         AND t.module_id = am.module_id
        WHERE u.uuid = auth.uid()
          AND u.ativo IS TRUE
          AND a.active IS TRUE
          AND am.module_id = t.module_id
          AND at.task_id = p_task_id
          AND at.active IS TRUE
          AND t.is_active IS TRUE
          AND current_date BETWEEN COALESCE(at.valid_from, a.valid_from)
                              AND COALESCE(at.valid_until, a.valid_until, current_date)
          AND current_date BETWEEN a.valid_from
                              AND COALESCE(a.valid_until, current_date)
      )
    );
$$;

REVOKE ALL ON FUNCTION public.municipal_governance_list_task_catalog(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_governance_list_task_catalog(text) TO authenticated;
REVOKE ALL ON FUNCTION public.municipal_user_has_task(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.municipal_user_has_task(text) TO authenticated;

COMMIT;
