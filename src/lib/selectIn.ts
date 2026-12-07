import type { PostgrestError } from '@supabase/supabase-js'

/**
 * Run an `.in(column, values)` query in batches.
 *
 * The data API (insurance-for-group.api.braind.io) sits behind an AWS load balancer whose firewall refuses
 * query strings over about 2 KB with a 403 (414 above ~16 KB). Supabase allowed much longer URLs, so a
 * single `.in()` with a few hundred ids used to work and now fails. This splits the ids so each request's
 * list stays well under that limit, runs a few batches at a time and joins the rows.
 *
 *   const rows = await selectIn(ids, chunk => supabase.from('sessions').select('session_id, lead_id').in('session_id', chunk))
 */
const MAX_LIST_CHARS = 1200 // URL-encoded size of one batch's id list; the rest of the URL stays far below 800
const PARALLEL = 4

type Result<T> = { data: T[] | null; error: PostgrestError | null }

export function chunkForIn(values: string[], maxChars = MAX_LIST_CHARS): string[][] {
  const chunks: string[][] = []
  let current: string[] = []
  let size = 0
  for (const v of values) {
    const len = encodeURIComponent(`"${v}"`).length + 3 // quoted value + encoded comma
    if (current.length > 0 && size + len > maxChars) {
      chunks.push(current)
      current = []
      size = 0
    }
    current.push(v)
    size += len
  }
  if (current.length > 0) chunks.push(current)
  return chunks
}

export async function selectIn<T>(values: string[], run: (chunk: string[]) => PromiseLike<Result<T>>): Promise<T[]> {
  const chunks = chunkForIn(Array.from(new Set(values)))
  const rows: T[] = []
  for (let i = 0; i < chunks.length; i += PARALLEL) {
    const results = await Promise.all(chunks.slice(i, i + PARALLEL).map(c => run(c)))
    for (const r of results) {
      if (r.error) throw r.error
      if (r.data) rows.push(...r.data)
    }
  }
  return rows
}
