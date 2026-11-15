-- Task P3-06c: usage can only go up (security item 8). Applied once by db/migrate.js.
-- bluff_app keeps UPDATE on usage for the API's adding upsert, so a bug in an app path could otherwise
-- lower its own seconds or move the row to another period. This trigger refuses that for every role. It
-- is an ordinary function (not SECURITY DEFINER), owned by the schema owner. A future refund or reset path
-- would be a new decision.
CREATE FUNCTION usage_only_grows() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.period_start IS DISTINCT FROM OLD.period_start THEN
    RAISE EXCEPTION 'usage rows cannot move: user_id and period_start are fixed' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.seconds < OLD.seconds THEN
    RAISE EXCEPTION 'usage can only go up' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER usage_only_grows BEFORE UPDATE ON usage
  FOR EACH ROW EXECUTE FUNCTION usage_only_grows();
