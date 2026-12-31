-- Automatically subscribe every registered account to the official HOVIYAT channel.
-- Existing channel subscribers are retained; only missing account ids are appended.
-- The channel remains private and accessible to subscribed registered accounts.
-- The internal trigger uses the existing channel guard's service-role automation path.

CREATE OR REPLACE FUNCTION private.hoviyat_auto_subscribe_official_channel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=''
AS $function$
BEGIN
  PERFORM set_config('request.jwt.claim.role','service_role',true);

  UPDATE public.channels c
  SET subscribers=CASE
    WHEN NEW.id=ANY(coalesce(c.subscribers,'{}'::uuid[])) THEN c.subscribers
    ELSE array_append(coalesce(c.subscribers,'{}'::uuid[]),NEW.id)
  END
  WHERE c.id='17a95f6d-c3b7-4fde-9070-460d818514ec'::uuid;

  PERFORM set_config('request.jwt.claim.role','',true);
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claim.role','',true);
  RAISE;
END;
$function$;

REVOKE ALL ON FUNCTION private.hoviyat_auto_subscribe_official_channel() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS trg_hoviyat_official_channel_auto_subscribe ON auth.users;
CREATE TRIGGER trg_hoviyat_official_channel_auto_subscribe
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION private.hoviyat_auto_subscribe_official_channel();

-- Backfill all accounts that existed before this migration.
SELECT set_config('request.jwt.claim.role','service_role',true);
UPDATE public.channels c
SET subscribers=array_cat(
  coalesce(c.subscribers,'{}'::uuid[]),
  ARRAY(
    SELECT u.id
    FROM auth.users u
    WHERE NOT (u.id=ANY(coalesce(c.subscribers,'{}'::uuid[])))
    ORDER BY u.created_at,u.id
  )
)
WHERE c.id='17a95f6d-c3b7-4fde-9070-460d818514ec'::uuid;
SELECT set_config('request.jwt.claim.role','',true);
