-- 1. Latest Telemetry Table (strictly 1 row per vehicle, updated every 5 seconds)
CREATE TABLE IF NOT EXISTS public.vehicle_latest_telemetry (
    vehicle_id VARCHAR(64) PRIMARY KEY,
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    speed NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
    heading NUMERIC(6, 2) NOT NULL DEFAULT 0.00,
    gps_fix BOOLEAN NOT NULL DEFAULT TRUE,
    satellites INT,
    movement VARCHAR(24),
    recorded_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatic updated_at Trigger
CREATE OR REPLACE FUNCTION public.update_vehicle_latest_telemetry_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_vehicle_latest_telemetry_updated_at ON public.vehicle_latest_telemetry;
CREATE TRIGGER set_vehicle_latest_telemetry_updated_at
    BEFORE UPDATE ON public.vehicle_latest_telemetry
    FOR EACH ROW
    EXECUTE FUNCTION public.update_vehicle_latest_telemetry_updated_at();

-- Row Level Security (RLS)
ALTER TABLE public.vehicle_latest_telemetry ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read vehicle_latest_telemetry" ON public.vehicle_latest_telemetry;
CREATE POLICY "Public read vehicle_latest_telemetry"
    ON public.vehicle_latest_telemetry FOR SELECT
    USING (true);

DROP POLICY IF EXISTS "Service write vehicle_latest_telemetry" ON public.vehicle_latest_telemetry;
CREATE POLICY "Service write vehicle_latest_telemetry"
    ON public.vehicle_latest_telemetry FOR ALL
    USING (auth.role() = 'service_role' OR auth.role() = 'authenticated')
    WITH CHECK (auth.role() = 'service_role' OR auth.role() = 'authenticated');

-- 2. Enhance daily_vehicle_metrics with hourly distance map and 4-decimal precision
ALTER TABLE public.daily_vehicle_metrics
    ADD COLUMN IF NOT EXISTS hourly_distance_km JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.daily_vehicle_metrics
    ALTER COLUMN total_distance_km TYPE NUMERIC(10, 4);

-- 3. Remove legacy high-volume telemetry_logs table
DROP TABLE IF EXISTS public.telemetry_logs;
