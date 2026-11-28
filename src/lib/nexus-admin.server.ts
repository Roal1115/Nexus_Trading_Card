// Server-only admin client for the Nexus Supabase project.
// Uses the service role key (NEVER ship to client).
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { tournamentFilePath, tournamentIdOfFile } from "./tournament-file";

// Producción por default; NEXUS_URL (o VITE_NEXUS_URL) apunta a un Branch.
const NEXUS_URL =
  process.env.NEXUS_URL ||
  import.meta.env?.VITE_NEXUS_URL ||
  "https://tbtyxtigbsljyrwyelqr.supabase.co";

// Loggea el error real de Postgres/Supabase en el servidor y lanza un
// mensaje genérico al cliente — los mensajes de PostgREST filtran nombres
// de tablas, columnas y constraints (AUDIT.md 1.6).
export function failDb(error: { message?: string } | null | undefined): never {
  console.error("[db]", error?.message ?? error);
  throw new Error("Error al procesar la solicitud. Intenta de nuevo.");
}

// Contraseña temporal para cuentas creadas por un admin. crypto.getRandomValues
// existe en Workers y Node. 24 chars de un alfabeto de 56 ≈ 139 bits; el sufijo
// fijo garantiza mayúscula, minúscula, dígito y símbolo.
// PostgREST entrega como máximo 1000 filas por consulta y corta sin avisar: pide página por
// página hasta que llegue una incompleta. La consulta debe tener un orden estable (.order("id")).
export async function selectAllPages<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) failDb(error as { message?: string });
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export function generateTempPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  // Rechazo para evitar sesgo de módulo: solo bytes por debajo del mayor múltiplo del alfabeto.
  const limit = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < 24) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < limit && out.length < 24) out += alphabet[b % alphabet.length];
    }
  }
  return `${out}Aa1!`;
}

// Al asignar un organizer a una tienda, desliga a los OTROS organizers de esa
// tienda (una tienda, un organizer). Solo toca role = 'organizer': los jugadores
// comunes, tcg_managers y admins conservan su home_store_id.
export async function clearOtherStoreOrganizers(
  admin: ReturnType<typeof getNexusAdmin>,
  storeId: string,
  keepPlayerId: string,
) {
  return admin
    .from("players")
    .update({ home_store_id: null })
    .eq("home_store_id", storeId)
    .eq("role", "organizer")
    .neq("id", keepPlayerId);
}

// Sin esto el archivo queda en el bucket, con sus datos personales, aunque el torneo ya no exista.
export async function removeTournamentFile(
  admin: ReturnType<typeof getNexusAdmin>,
  tournamentId: string,
  stored: string | null | undefined,
) {
  const path = tournamentFilePath(stored);
  // Solo el archivo de este torneo: csv_url nunca debe poder borrar el de otro.
  if (!path || tournamentIdOfFile(path) !== tournamentId.toLowerCase()) return;
  const { error } = await admin.storage.from("tournament-files").remove([path]);
  if (error) console.error("tournament file cleanup:", path, error.message);
}

export function getNexusAdmin() {
  const key = process.env.NEXUS_SERVICE_ROLE_KEY ?? process.env.GEEKARENA_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "NEXUS_SERVICE_ROLE_KEY / GEEKARENA_SERVICE_ROLE_KEY no está configurada en el server.",
    );
  }
  return createClient<Database>(NEXUS_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
