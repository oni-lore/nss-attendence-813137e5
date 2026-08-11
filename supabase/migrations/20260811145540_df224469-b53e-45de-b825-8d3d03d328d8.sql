ALTER TABLE public.sessions ADD COLUMN IF NOT EXISTS beacon TEXT;

UPDATE public.sessions SET beacon = lpad(((abs(hashtext(id::text)) % 100))::text, 2, '0') WHERE beacon IS NULL;

ALTER TABLE public.sessions ALTER COLUMN beacon SET NOT NULL;

ALTER TABLE public.sessions ADD CONSTRAINT sessions_beacon_format CHECK (beacon ~ '^[0-9]{2}$');

CREATE UNIQUE INDEX IF NOT EXISTS sessions_beacon_open_unique ON public.sessions (beacon) WHERE closed_at IS NULL;