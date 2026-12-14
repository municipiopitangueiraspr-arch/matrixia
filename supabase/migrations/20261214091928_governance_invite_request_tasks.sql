CREATE TABLE public.municipal_user_invite_request_tasks (
  request_id uuid NOT NULL,
  task_id text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT municipal_user_invite_request_tasks_pkey PRIMARY KEY (request_id, task_id),
  CONSTRAINT municipal_user_invite_request_tasks_request_id_fkey
    FOREIGN KEY (request_id)
    REFERENCES public.municipal_user_invite_requests(id)
    ON DELETE CASCADE,
  CONSTRAINT municipal_user_invite_request_tasks_task_id_fkey
    FOREIGN KEY (task_id)
    REFERENCES public.municipal_module_tasks(id)
    ON UPDATE CASCADE
    ON DELETE RESTRICT
);

CREATE INDEX municipal_user_invite_request_tasks_task_idx
  ON public.municipal_user_invite_request_tasks (task_id, active);

ALTER TABLE public.municipal_user_invite_request_tasks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.municipal_user_invite_request_tasks FROM PUBLIC, anon, authenticated;
