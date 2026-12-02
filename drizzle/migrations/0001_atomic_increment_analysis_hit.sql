-- Atomically increments hit_count and refreshes last_used_at for a cached analysis.
CREATE OR REPLACE FUNCTION public.increment_analysis_hit(target_id UUID)
RETURNS INTEGER
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.analyses
  SET
    hit_count = COALESCE(hit_count, 0) + 1,
    last_used_at = now()
  WHERE id = target_id
  RETURNING hit_count;
$$;

REVOKE ALL ON FUNCTION public.increment_analysis_hit(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_analysis_hit(UUID) TO service_role;
