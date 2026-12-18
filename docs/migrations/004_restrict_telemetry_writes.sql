BEGIN;

REVOKE ALL PRIVILEGES ON TABLE
    public.vehicles, public.vehicle_latest_telemetry, public.daily_vehicle_metrics
    FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE
    public.vehicles, public.vehicle_latest_telemetry, public.daily_vehicle_metrics
    TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON TABLE
    public.vehicles, public.vehicle_latest_telemetry, public.daily_vehicle_metrics
    TO service_role;

DROP POLICY IF EXISTS "Service write vehicle_latest_telemetry" ON public.vehicle_latest_telemetry;
CREATE POLICY "Service write vehicle_latest_telemetry"
    ON public.vehicle_latest_telemetry FOR ALL TO service_role
    USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service write daily_vehicle_metrics" ON public.daily_vehicle_metrics;
CREATE POLICY "Service write daily_vehicle_metrics"
    ON public.daily_vehicle_metrics FOR ALL TO service_role
    USING (true) WITH CHECK (true);

COMMIT;
