/**
 * Replaces Supabase realtime, which Braind's platform does not run (PostgREST has no realtime). A poll fetches the
 * rows that can change, compares them with the last poll and reports the differences in the same shape the
 * realtime channels used ({ eventType, new, old }), so the listeners are unchanged. A row that was in the last poll
 * and is gone now is reported as DELETE: only right when fetchRows returns the whole set being watched.
 *
 * - The first poll only records a baseline (the screens load their own data).
 * - While the tab is hidden nothing is fetched; coming back polls at once.
 * - A failed poll is skipped quietly and retried on the next tick.
 */

export interface PolledChange {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new: Record<string, unknown>;
  old: Record<string, unknown>;
}

interface PollOptions<T extends { id: number }> {
  /** How often to poll while the tab is visible. */
  intervalMs: number;
  /** The rows to watch (all of a small table, or a recent window of a large one). */
  fetchRows: () => Promise<T[]>;
  /** Called with the changes since the last poll (never with an empty list). */
  onChanges: (changes: PolledChange[]) => void;
}

export function pollChanges<T extends { id: number }>({ intervalMs, fetchRows, onChanges }: PollOptions<T>): { unsubscribe: () => void } {
  let seen: Map<number, string> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let stopped = false;

  const poll = async () => {
    if (stopped || running) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    running = true;
    try {
      const rows = await fetchRows();
      const next = new Map<number, string>();
      const changes: PolledChange[] = [];
      for (const row of rows) {
        const json = JSON.stringify(row);
        next.set(row.id, json);
        if (!seen) continue;
        const before = seen.get(row.id);
        if (before === undefined) changes.push({ eventType: 'INSERT', new: row, old: {} });
        else if (before !== json) changes.push({ eventType: 'UPDATE', new: row, old: JSON.parse(before) });
      }
      if (seen) {
        for (const [id, before] of seen) {
          if (!next.has(id)) changes.push({ eventType: 'DELETE', new: {}, old: JSON.parse(before) });
        }
      }
      seen = next;
      if (changes.length && !stopped) onChanges(changes);
    } catch (err) {
      console.warn('[poll] refresh skipped:', err instanceof Error ? err.message : err);
    } finally {
      running = false;
    }
  };

  const loop = () => {
    timer = setTimeout(async () => {
      await poll();
      if (!stopped) loop();
    }, intervalMs);
  };

  const onVisible = () => {
    if (!document.hidden) void poll();
  };

  void poll();
  loop();
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);

  return {
    unsubscribe: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    },
  };
}
