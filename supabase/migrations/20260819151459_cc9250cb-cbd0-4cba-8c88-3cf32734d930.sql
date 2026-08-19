REVOKE ALL ON FUNCTION public.consume_beacon(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_beacon(uuid, text) TO service_role;