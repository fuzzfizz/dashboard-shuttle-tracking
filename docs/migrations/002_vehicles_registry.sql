-- 1. Vehicles Registry Table (for database-managed license plate display names)
CREATE TABLE IF NOT EXISTS public.vehicles (
    vehicle_id VARCHAR(64) PRIMARY KEY,
    license_plate VARCHAR(64) NOT NULL CHECK (char_length(trim(license_plate)) > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Automatic updated_at Trigger
CREATE OR REPLACE FUNCTION public.update_vehicles_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_vehicles_updated_at ON public.vehicles;
CREATE TRIGGER set_vehicles_updated_at
    BEFORE UPDATE ON public.vehicles
    FOR EACH ROW
    EXECUTE FUNCTION public.update_vehicles_updated_at();

-- 3. Row Level Security (RLS)
-- Public dashboard can read; writes are restricted to service_role / Supabase Dashboard admin
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read vehicles" ON public.vehicles;
CREATE POLICY "Public read vehicles"
    ON public.vehicles FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Service manage vehicles" ON public.vehicles;
CREATE POLICY "Service manage vehicles"
    ON public.vehicles FOR ALL
    USING (auth.role() = 'service_role')
    WITH CHECK (auth.role() = 'service_role');
