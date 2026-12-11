-- Existing duplicate episodes must be reviewed by an operator, never silently discarded.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM alerts
        WHERE status IN ('OPEN', 'ACKNOWLEDGED')
        GROUP BY resource_id, alert_type HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Multiple active utilization alert episodes exist; review them before applying V5';
    END IF;
END $$;

CREATE UNIQUE INDEX uq_alerts_active_resource_type
    ON alerts (resource_id, alert_type)
    WHERE status IN ('OPEN', 'ACKNOWLEDGED');
