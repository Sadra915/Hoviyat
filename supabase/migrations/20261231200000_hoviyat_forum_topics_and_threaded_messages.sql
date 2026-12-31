-- HOVIYAT Forum Topics and threaded group messages.
-- Applied to the connected HOVIYAT Supabase project on 2026-12-31.
-- Additive only: existing group messages are retained and forum groups are backfilled to General.

CREATE TABLE IF NOT EXISTS public.hoviyat_forum_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  title text NOT NULL,
  icon_color integer NOT NULL DEFAULT 0,
  icon_emoji_id text,
  root_message_uuid uuid REFERENCES public.group_messages(id) ON DELETE SET NULL,
  top_message_uuid uuid REFERENCES public.group_messages(id) ON DELETE SET NULL,
  is_general boolean NOT NULL DEFAULT false,
  closed boolean NOT NULL DEFAULT false,
  hidden boolean NOT NULL DEFAULT false,
  pinned boolean NOT NULL DEFAULT false,
  creator_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hoviyat_forum_topic_title_length
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 128)
);

CREATE UNIQUE INDEX IF NOT EXISTS hoviyat_forum_topics_one_general_per_group
  ON public.hoviyat_forum_topics(group_id) WHERE is_general;
CREATE UNIQUE INDEX IF NOT EXISTS hoviyat_forum_topics_root_message_unique
  ON public.hoviyat_forum_topics(root_message_uuid) WHERE root_message_uuid IS NOT NULL;
CREATE INDEX IF NOT EXISTS hoviyat_forum_topics_group_order_idx
  ON public.hoviyat_forum_topics(group_id,pinned DESC,last_message_at DESC,created_at DESC);
CREATE INDEX IF NOT EXISTS hoviyat_forum_topics_group_open_idx
  ON public.hoviyat_forum_topics(group_id,closed,hidden);

ALTER TABLE public.group_messages
  ADD COLUMN IF NOT EXISTS topic_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname='group_messages_topic_id_fkey'
      AND conrelid='public.group_messages'::regclass
  ) THEN
    ALTER TABLE public.group_messages
      ADD CONSTRAINT group_messages_topic_id_fkey
      FOREIGN KEY (topic_id) REFERENCES public.hoviyat_forum_topics(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS group_messages_group_topic_created_idx
  ON public.group_messages(group_id,topic_id,created_at DESC,id DESC);

CREATE TABLE IF NOT EXISTS public.hoviyat_forum_topic_reads (
  topic_id uuid NOT NULL REFERENCES public.hoviyat_forum_topics(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  unread_mark boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(topic_id,user_id)
);
CREATE INDEX IF NOT EXISTS hoviyat_forum_topic_reads_user_idx
  ON public.hoviyat_forum_topic_reads(user_id,topic_id);

ALTER TABLE public.hoviyat_forum_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hoviyat_forum_topic_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hoviyat_forum_topics FROM anon,authenticated;
REVOKE ALL ON TABLE public.hoviyat_forum_topic_reads FROM anon,authenticated;
GRANT SELECT ON TABLE public.hoviyat_forum_topics TO authenticated;
GRANT SELECT ON TABLE public.hoviyat_forum_topic_reads TO authenticated;

DROP POLICY IF EXISTS hoviyat_forum_topics_member_read ON public.hoviyat_forum_topics;
CREATE POLICY hoviyat_forum_topics_member_read
  ON public.hoviyat_forum_topics FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.groups g
    WHERE g.id=group_id
      AND auth.uid()=ANY(coalesce(g.members,'{}'::uuid[]))
      AND NOT coalesce(g.is_blocked,false)
  ));

DROP POLICY IF EXISTS hoviyat_forum_topic_reads_self_read ON public.hoviyat_forum_topic_reads;
CREATE POLICY hoviyat_forum_topic_reads_self_read
  ON public.hoviyat_forum_topic_reads FOR SELECT TO authenticated
  USING (user_id=auth.uid());

CREATE OR REPLACE FUNCTION public.hoviyat_ensure_forum_general_topic()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_topic uuid;
BEGIN
  IF NOT coalesce(NEW.is_forum,false) THEN RETURN NEW; END IF;

  INSERT INTO public.hoviyat_forum_topics(group_id,title,is_general,creator_id)
  VALUES(NEW.id,'عمومی',true,NEW.owner_id)
  ON CONFLICT (group_id) WHERE is_general DO NOTHING;

  SELECT t.id INTO v_topic
  FROM public.hoviyat_forum_topics t
  WHERE t.group_id=NEW.id AND t.is_general
  LIMIT 1;

  IF v_topic IS NULL THEN RAISE EXCEPTION 'HOVIYAT_FORUM_GENERAL_TOPIC_CREATE_FAILED'; END IF;

  UPDATE public.group_messages m
  SET topic_id=v_topic
  WHERE m.group_id=NEW.id AND m.topic_id IS NULL;

  INSERT INTO public.hoviyat_forum_topic_reads(topic_id,user_id,last_read_at)
  SELECT v_topic,member_id,now()
  FROM unnest(coalesce(NEW.members,'{}'::uuid[])) AS member_id
  ON CONFLICT(topic_id,user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_hoviyat_forum_group_general ON public.groups;
CREATE TRIGGER trg_hoviyat_forum_group_general
AFTER INSERT OR UPDATE OF is_forum ON public.groups
FOR EACH ROW EXECUTE FUNCTION public.hoviyat_ensure_forum_general_topic();

CREATE OR REPLACE FUNCTION public.hoviyat_sync_forum_topic_member_reads()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF NOT coalesce(NEW.is_forum,false) THEN RETURN NEW; END IF;

  INSERT INTO public.hoviyat_forum_topic_reads(topic_id,user_id,last_read_at)
  SELECT t.id,member_id,now()
  FROM public.hoviyat_forum_topics t
  CROSS JOIN unnest(coalesce(NEW.members,'{}'::uuid[])) AS member_id
  WHERE t.group_id=NEW.id
  ON CONFLICT(topic_id,user_id) DO NOTHING;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_hoviyat_forum_member_reads ON public.groups;
CREATE TRIGGER trg_hoviyat_forum_member_reads
AFTER UPDATE OF members ON public.groups
FOR EACH ROW EXECUTE FUNCTION public.hoviyat_sync_forum_topic_member_reads();

CREATE OR REPLACE FUNCTION public.hoviyat_assign_forum_message_topic()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_is_forum boolean;
  v_topic_id uuid;
  v_requested text;
  v_owner uuid;
  v_admins uuid[];
BEGIN
  SELECT g.is_forum,g.owner_id,g.admins
  INTO v_is_forum,v_owner,v_admins
  FROM public.groups g
  WHERE g.id=NEW.group_id;

  IF NOT coalesce(v_is_forum,false) THEN
    IF NEW.topic_id IS NOT NULL THEN
      RAISE EXCEPTION 'HOVIYAT_TOPIC_ON_NON_FORUM_GROUP';
    END IF;
    RETURN NEW;
  END IF;

  v_requested := nullif(current_setting('app.hoviyat_forum_topic_id',true),'');
  IF v_requested IS NOT NULL THEN
    BEGIN
      v_topic_id := v_requested::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'HOVIYAT_INVALID_FORUM_TOPIC_ID' USING ERRCODE='22023';
    END;
  ELSE
    v_topic_id := NEW.topic_id;
  END IF;

  IF v_topic_id IS NULL THEN
    SELECT t.id INTO v_topic_id
    FROM public.hoviyat_forum_topics t
    WHERE t.group_id=NEW.group_id AND t.is_general
    LIMIT 1;
  END IF;

  IF v_topic_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.hoviyat_forum_topics t
    WHERE t.id=v_topic_id AND t.group_id=NEW.group_id
  ) THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_TOPIC_NOT_FOUND' USING ERRCODE='22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.hoviyat_forum_topics t
    WHERE t.id=v_topic_id AND t.closed
  ) AND NOT (
    auth.uid()=v_owner OR auth.uid()=ANY(coalesce(v_admins,'{}'::uuid[]))
  ) THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_TOPIC_CLOSED' USING ERRCODE='42501';
  END IF;

  IF NEW.reply_to IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.group_messages parent
    WHERE parent.id=NEW.reply_to
      AND parent.group_id=NEW.group_id
      AND parent.topic_id=v_topic_id
  ) THEN
    RAISE EXCEPTION 'HOVIYAT_REPLY_TOPIC_MISMATCH' USING ERRCODE='22023';
  END IF;

  NEW.topic_id := v_topic_id;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_hoviyat_forum_message_topic ON public.group_messages;
CREATE TRIGGER trg_hoviyat_forum_message_topic
BEFORE INSERT ON public.group_messages
FOR EACH ROW EXECUTE FUNCTION public.hoviyat_assign_forum_message_topic();

CREATE OR REPLACE FUNCTION public.hoviyat_update_forum_topic_top_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF NEW.topic_id IS NOT NULL THEN
    UPDATE public.hoviyat_forum_topics
    SET top_message_uuid=NEW.id,last_message_at=NEW.created_at,updated_at=now()
    WHERE id=NEW.topic_id AND group_id=NEW.group_id;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_hoviyat_forum_topic_top_message ON public.group_messages;
CREATE TRIGGER trg_hoviyat_forum_topic_top_message
AFTER INSERT ON public.group_messages
FOR EACH ROW EXECUTE FUNCTION public.hoviyat_update_forum_topic_top_message();

CREATE OR REPLACE FUNCTION public.hoviyat_enable_forum(p_group_id uuid,p_enabled boolean DEFAULT true)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_uid uuid:=auth.uid();
  v_group public.groups;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  SELECT * INTO v_group FROM public.groups WHERE id=p_group_id FOR UPDATE;
  IF NOT FOUND OR v_group.is_blocked THEN RAISE EXCEPTION 'GROUP_NOT_FOUND'; END IF;
  IF NOT (v_uid=v_group.owner_id OR v_uid=ANY(coalesce(v_group.admins,'{}'::uuid[]))) THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_MANAGE_TOPICS_REQUIRED' USING ERRCODE='42501';
  END IF;
  UPDATE public.groups SET is_forum=coalesce(p_enabled,false) WHERE id=p_group_id;
  RETURN coalesce(p_enabled,false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.hoviyat_resolve_forum_topic(p_group_id uuid,p_topic_id bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_uid uuid:=auth.uid();
  v_peer bigint;
  v_topic uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.groups g
    WHERE g.id=p_group_id AND g.is_forum
      AND v_uid=ANY(coalesce(g.members,'{}'::uuid[]))
      AND NOT coalesce(g.is_blocked,false)
  ) THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_ACCESS_DENIED' USING ERRCODE='42501';
  END IF;

  IF p_topic_id=1 THEN
    SELECT t.id INTO v_topic FROM public.hoviyat_forum_topics t
    WHERE t.group_id=p_group_id AND t.is_general LIMIT 1;
  ELSE
    SELECT m.peer_id INTO v_peer
    FROM public.hoviyat_peer_identity_map m
    WHERE m.entity_type='group' AND m.entity_uuid=p_group_id;
    IF v_peer IS NULL THEN
      SELECT r.peer_id INTO v_peer
      FROM public.resolve_hoviyat_peer_ids('group',ARRAY[p_group_id]) r;
    END IF;
    SELECT t.id INTO v_topic
    FROM public.hoviyat_forum_topics t
    JOIN public.hoviyat_message_identity_map m
      ON m.message_uuid=t.root_message_uuid
     AND m.peer_id=-v_peer
     AND m.message_id=p_topic_id
    WHERE t.group_id=p_group_id AND NOT t.is_general
    LIMIT 1;
  END IF;

  IF v_topic IS NULL THEN RAISE EXCEPTION 'HOVIYAT_FORUM_TOPIC_NOT_FOUND' USING ERRCODE='P0002'; END IF;
  RETURN v_topic;
END;
$function$;

CREATE OR REPLACE FUNCTION public.hoviyat_get_forum_topics(p_group_id uuid,p_limit integer DEFAULT 100)
RETURNS TABLE(
  topic_uuid uuid,topic_id bigint,title text,icon_color integer,icon_emoji_id text,
  top_message bigint,unread_count integer,date integer,closed boolean,hidden boolean,
  pinned boolean,is_general boolean,unread_mark boolean
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_uid uuid:=auth.uid();
  v_peer bigint;
  v_topic record;
  v_native_id bigint;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.groups g
    WHERE g.id=p_group_id AND g.is_forum
      AND v_uid=ANY(coalesce(g.members,'{}'::uuid[]))
      AND NOT coalesce(g.is_blocked,false)
  ) THEN RAISE EXCEPTION 'HOVIYAT_FORUM_ACCESS_DENIED' USING ERRCODE='42501'; END IF;

  SELECT m.peer_id INTO v_peer
  FROM public.hoviyat_peer_identity_map m
  WHERE m.entity_type='group' AND m.entity_uuid=p_group_id;
  IF v_peer IS NULL THEN
    SELECT r.peer_id INTO v_peer
    FROM public.resolve_hoviyat_peer_ids('group',ARRAY[p_group_id]) r;
  END IF;

  FOR v_topic IN
    SELECT t.* FROM public.hoviyat_forum_topics t
    WHERE t.group_id=p_group_id
    ORDER BY t.pinned DESC,t.last_message_at DESC,t.created_at DESC
    LIMIT greatest(1,least(coalesce(p_limit,100),500))
  LOOP
    IF v_topic.root_message_uuid IS NULL THEN
      v_native_id:=1;
    ELSE
      PERFORM 1 FROM public.resolve_hoviyat_message_ids(-v_peer,ARRAY[v_topic.root_message_uuid]);
      SELECT m.message_id INTO v_native_id
      FROM public.hoviyat_message_identity_map m
      WHERE m.message_uuid=v_topic.root_message_uuid AND m.peer_id=-v_peer;
      v_native_id:=coalesce(v_native_id,1);
    END IF;

    IF v_topic.top_message_uuid IS NOT NULL THEN
      PERFORM 1 FROM public.resolve_hoviyat_message_ids(-v_peer,ARRAY[v_topic.top_message_uuid]);
    END IF;

    RETURN QUERY
    SELECT
      v_topic.id,
      v_native_id,
      v_topic.title,
      v_topic.icon_color,
      v_topic.icon_emoji_id,
      coalesce(top_map.message_id,0),
      (
        SELECT count(*)::integer FROM public.group_messages gm
        LEFT JOIN public.hoviyat_forum_topic_reads r
          ON r.topic_id=v_topic.id AND r.user_id=v_uid
        WHERE gm.topic_id=v_topic.id
          AND gm.sender_id<>v_uid
          AND gm.deleted_at IS NULL
          AND (gm.expires_at IS NULL OR gm.expires_at>now())
          AND gm.created_at>coalesce(r.last_read_at,(
            SELECT g.created_at FROM public.groups g WHERE g.id=p_group_id
          ))
      ),
      extract(epoch FROM v_topic.created_at)::integer,
      v_topic.closed,
      v_topic.hidden,
      v_topic.pinned,
      v_topic.is_general,
      coalesce(read_row.unread_mark,false)
    FROM (SELECT 1) anchor
    LEFT JOIN public.hoviyat_message_identity_map top_map
      ON top_map.message_uuid=v_topic.top_message_uuid AND top_map.peer_id=-v_peer
    LEFT JOIN public.hoviyat_forum_topic_reads read_row
      ON read_row.topic_id=v_topic.id AND read_row.user_id=v_uid;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.hoviyat_get_forum_topic_history(
  p_group_id uuid,p_topic_id bigint,p_limit integer DEFAULT 50,p_before timestamptz DEFAULT NULL
)
RETURNS SETOF public.group_messages
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_topic uuid;
  v_uid uuid:=auth.uid();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  v_topic:=public.hoviyat_resolve_forum_topic(p_group_id,p_topic_id);
  RETURN QUERY
  SELECT q.* FROM (
    SELECT gm.*
    FROM public.group_messages gm
    WHERE gm.group_id=p_group_id
      AND gm.topic_id=v_topic
      AND gm.deleted_at IS NULL
      AND (gm.expires_at IS NULL OR gm.expires_at>now())
      AND (p_before IS NULL OR gm.created_at<p_before)
    ORDER BY gm.created_at DESC,gm.id DESC
    LIMIT greatest(1,least(coalesce(p_limit,50),200))
  ) q
  ORDER BY q.created_at ASC,q.id ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.hoviyat_mark_forum_topic_read(
  p_group_id uuid,p_topic_id bigint,p_unread boolean DEFAULT false
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_uid uuid:=auth.uid();
  v_topic uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  v_topic:=public.hoviyat_resolve_forum_topic(p_group_id,p_topic_id);
  INSERT INTO public.hoviyat_forum_topic_reads(topic_id,user_id,last_read_at,unread_mark,updated_at)
  VALUES(v_topic,v_uid,now(),coalesce(p_unread,false),now())
  ON CONFLICT(topic_id,user_id) DO UPDATE
    SET last_read_at=CASE WHEN coalesce(p_unread,false)
      THEN public.hoviyat_forum_topic_reads.last_read_at ELSE now() END,
        unread_mark=coalesce(p_unread,false),
        updated_at=now();
END;
$function$;

CREATE OR REPLACE FUNCTION public.hoviyat_create_forum_topic(
  p_group_id uuid,p_title text,p_icon_color integer DEFAULT 0,p_icon_emoji_id text DEFAULT NULL
)
RETURNS TABLE(topic_uuid uuid,topic_id bigint,root_message_uuid uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_uid uuid:=auth.uid();
  v_group public.groups;
  v_topic uuid;
  v_message public.group_messages;
  v_peer bigint;
  v_native bigint;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  IF p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_INVALID_TITLE' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_group FROM public.groups WHERE id=p_group_id FOR UPDATE;
  IF NOT FOUND OR NOT v_group.is_forum OR v_group.is_blocked THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_NOT_ENABLED';
  END IF;
  IF NOT (v_uid=v_group.owner_id OR v_uid=ANY(coalesce(v_group.admins,'{}'::uuid[]))) THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_MANAGE_TOPICS_REQUIRED' USING ERRCODE='42501';
  END IF;

  INSERT INTO public.hoviyat_forum_topics(group_id,title,icon_color,icon_emoji_id,creator_id)
  VALUES(p_group_id,btrim(p_title),coalesce(p_icon_color,0),p_icon_emoji_id,v_uid)
  RETURNING id INTO v_topic;

  -- Attach the service root message to the newly created topic, not General.
  PERFORM set_config('app.hoviyat_forum_topic_id',v_topic::text,true);
  v_message:=public.send_group_message(
    p_group_id,'text','موضوع ایجاد شد: '||btrim(p_title),NULL,NULL,'[]'::jsonb,NULL
  );

  SELECT m.peer_id INTO v_peer
  FROM public.hoviyat_peer_identity_map m
  WHERE m.entity_type='group' AND m.entity_uuid=p_group_id;
  IF v_peer IS NULL THEN
    SELECT r.peer_id INTO v_peer
    FROM public.resolve_hoviyat_peer_ids('group',ARRAY[p_group_id]) r;
  END IF;

  PERFORM 1 FROM public.resolve_hoviyat_message_ids(-v_peer,ARRAY[v_message.id]);
  SELECT m.message_id INTO v_native
  FROM public.hoviyat_message_identity_map m
  WHERE m.message_uuid=v_message.id AND m.peer_id=-v_peer;

  UPDATE public.hoviyat_forum_topics
  SET root_message_uuid=v_message.id,top_message_uuid=v_message.id,updated_at=now()
  WHERE id=v_topic;

  RETURN QUERY SELECT v_topic,coalesce(v_native,1),v_message.id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.hoviyat_update_forum_topic(
  p_group_id uuid,p_topic_id bigint,p_title text DEFAULT NULL,p_icon_color integer DEFAULT NULL,
  p_icon_emoji_id text DEFAULT NULL,p_closed boolean DEFAULT NULL,p_hidden boolean DEFAULT NULL,
  p_pinned boolean DEFAULT NULL
)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_uid uuid:=auth.uid();
  v_topic uuid;
  v_group public.groups;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  v_topic:=public.hoviyat_resolve_forum_topic(p_group_id,p_topic_id);
  SELECT * INTO v_group FROM public.groups WHERE id=p_group_id;
  IF NOT (v_uid=v_group.owner_id OR v_uid=ANY(coalesce(v_group.admins,'{}'::uuid[]))) THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_MANAGE_TOPICS_REQUIRED' USING ERRCODE='42501';
  END IF;
  IF p_title IS NOT NULL AND char_length(btrim(p_title)) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_INVALID_TITLE' USING ERRCODE='22023';
  END IF;

  UPDATE public.hoviyat_forum_topics
  SET title=coalesce(btrim(p_title),title),
      icon_color=coalesce(p_icon_color,icon_color),
      icon_emoji_id=CASE WHEN p_icon_emoji_id IS NULL THEN icon_emoji_id ELSE p_icon_emoji_id END,
      closed=coalesce(p_closed,closed),
      hidden=coalesce(p_hidden,hidden),
      pinned=coalesce(p_pinned,pinned),
      updated_at=now()
  WHERE id=v_topic AND group_id=p_group_id;
  RETURN FOUND;
END;
$function$;

CREATE OR REPLACE FUNCTION public.hoviyat_delete_forum_topic(p_group_id uuid,p_topic_id bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_uid uuid:=auth.uid();
  v_topic uuid;
  v_group public.groups;
  v_general boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  v_topic:=public.hoviyat_resolve_forum_topic(p_group_id,p_topic_id);
  SELECT * INTO v_group FROM public.groups WHERE id=p_group_id;
  IF NOT (v_uid=v_group.owner_id OR v_uid=ANY(coalesce(v_group.admins,'{}'::uuid[]))) THEN
    RAISE EXCEPTION 'HOVIYAT_FORUM_MANAGE_TOPICS_REQUIRED' USING ERRCODE='42501';
  END IF;
  SELECT is_general INTO v_general FROM public.hoviyat_forum_topics WHERE id=v_topic;
  IF coalesce(v_general,false) THEN RAISE EXCEPTION 'HOVIYAT_FORUM_GENERAL_TOPIC_CANNOT_BE_DELETED'; END IF;
  DELETE FROM public.hoviyat_forum_topics WHERE id=v_topic;
  RETURN FOUND;
END;
$function$;

-- Preserve original send_group_message's moderation, membership, restriction and rate checks.
-- The 8-argument overload selects a topic, then delegates to the original 7-argument function.
CREATE OR REPLACE FUNCTION public.send_group_message(
  p_group_id uuid,p_type text,p_body text,p_media_url text,p_duration numeric,
  p_waveform jsonb,p_reply_to uuid,p_topic_id uuid
)
RETURNS public.group_messages
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_uid uuid:=auth.uid();
  v_topic public.hoviyat_forum_topics;
  v_group public.groups;
  v_message public.group_messages;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE='28000'; END IF;
  SELECT * INTO v_group FROM public.groups WHERE id=p_group_id;
  IF NOT FOUND OR v_group.is_blocked THEN RAISE EXCEPTION 'GROUP_NOT_FOUND'; END IF;

  IF coalesce(v_group.is_forum,false) THEN
    IF p_topic_id IS NULL THEN
      SELECT * INTO v_topic FROM public.hoviyat_forum_topics
      WHERE group_id=p_group_id AND is_general LIMIT 1;
    ELSE
      SELECT * INTO v_topic FROM public.hoviyat_forum_topics
      WHERE id=p_topic_id AND group_id=p_group_id;
    END IF;
    IF v_topic.id IS NULL THEN RAISE EXCEPTION 'HOVIYAT_FORUM_TOPIC_NOT_FOUND'; END IF;
    IF v_topic.closed AND NOT (v_uid=v_group.owner_id OR v_uid=ANY(coalesce(v_group.admins,'{}'::uuid[]))) THEN
      RAISE EXCEPTION 'HOVIYAT_FORUM_TOPIC_CLOSED' USING ERRCODE='42501';
    END IF;
    IF p_reply_to IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.group_messages gm
      WHERE gm.id=p_reply_to AND gm.group_id=p_group_id AND gm.topic_id=v_topic.id
    ) THEN RAISE EXCEPTION 'HOVIYAT_REPLY_TOPIC_MISMATCH' USING ERRCODE='22023'; END IF;
    PERFORM set_config('app.hoviyat_forum_topic_id',v_topic.id::text,true);
  ELSIF p_topic_id IS NOT NULL THEN
    RAISE EXCEPTION 'HOVIYAT_TOPIC_ON_NON_FORUM_GROUP' USING ERRCODE='22023';
  END IF;

  v_message:=public.send_group_message(
    p_group_id,p_type,p_body,p_media_url,p_duration,coalesce(p_waveform,'[]'::jsonb),p_reply_to
  );
  RETURN v_message;
END;
$function$;

INSERT INTO public.hoviyat_forum_topics(group_id,title,is_general,creator_id)
SELECT g.id,'عمومی',true,g.owner_id
FROM public.groups g
WHERE g.is_forum
ON CONFLICT (group_id) WHERE is_general DO NOTHING;

UPDATE public.group_messages gm
SET topic_id=t.id
FROM public.groups g
JOIN public.hoviyat_forum_topics t ON t.group_id=g.id AND t.is_general
WHERE gm.group_id=g.id AND g.is_forum AND gm.topic_id IS NULL;

INSERT INTO public.hoviyat_forum_topic_reads(topic_id,user_id,last_read_at)
SELECT t.id,member_id,now()
FROM public.hoviyat_forum_topics t
JOIN public.groups g ON g.id=t.group_id
CROSS JOIN LATERAL unnest(coalesce(g.members,'{}'::uuid[])) AS member_id
ON CONFLICT(topic_id,user_id) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname='supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='hoviyat_forum_topics'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.hoviyat_forum_topics;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='hoviyat_forum_topic_reads'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.hoviyat_forum_topic_reads;
    END IF;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.hoviyat_enable_forum(uuid,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.hoviyat_resolve_forum_topic(uuid,bigint) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.hoviyat_get_forum_topics(uuid,integer) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.hoviyat_get_forum_topic_history(uuid,bigint,integer,timestamptz) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.hoviyat_mark_forum_topic_read(uuid,bigint,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.hoviyat_create_forum_topic(uuid,text,integer,text) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.hoviyat_update_forum_topic(uuid,bigint,text,integer,text,boolean,boolean,boolean) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.hoviyat_delete_forum_topic(uuid,bigint) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.send_group_message(uuid,text,text,text,numeric,jsonb,uuid,uuid) FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.hoviyat_assign_forum_message_topic() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hoviyat_ensure_forum_general_topic() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hoviyat_sync_forum_topic_member_reads() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.hoviyat_update_forum_topic_top_message() FROM PUBLIC,anon,authenticated;

GRANT EXECUTE ON FUNCTION public.hoviyat_enable_forum(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoviyat_resolve_forum_topic(uuid,bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoviyat_get_forum_topics(uuid,integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoviyat_get_forum_topic_history(uuid,bigint,integer,timestamptz) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoviyat_mark_forum_topic_read(uuid,bigint,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoviyat_create_forum_topic(uuid,text,integer,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoviyat_update_forum_topic(uuid,bigint,text,integer,text,boolean,boolean,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.hoviyat_delete_forum_topic(uuid,bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_group_message(uuid,text,text,text,numeric,jsonb,uuid,uuid) TO authenticated;
