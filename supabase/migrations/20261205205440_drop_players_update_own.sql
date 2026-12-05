-- Sin UPDATE para authenticated esta política no hacía nada, pero dejaba abierto
-- role/home_store_id si alguien regresaba el grant. El servidor escribe con service_role.
drop policy if exists players_update_own on public.players;
