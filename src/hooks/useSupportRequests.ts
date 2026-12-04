import { useCallback, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { SupportRequest } from '../lib/raiseRequest'
import { fetchIsAdmin, fetchSupportRequests, subscribeToSupportRequests } from '../lib/supportRequestsApi'

const KEY = ['support_requests']

/** Whether the signed-in person may see every request and close them (public.is_admin()). */
export function useIsAdmin() {
  return useQuery<boolean>({ queryKey: ['is_admin'], queryFn: fetchIsAdmin, staleTime: 1000 * 60 * 10 })
}

/**
 * Every ticket raised with "Raise a request" that the caller may read, kept
 * live: a change by another admin shows without a reload (Realtime on
 * support_requests). `patch` applies a change on screen before Realtime
 * confirms it (null: deleted).
 */
export function useSupportRequests(enabled = true) {
  const queryClient = useQueryClient()
  const query = useQuery<SupportRequest[]>({ queryKey: KEY, queryFn: fetchSupportRequests, enabled })

  useEffect(() => {
    if (!enabled) return
    return subscribeToSupportRequests(change => {
      queryClient.setQueryData<SupportRequest[]>(KEY, prev => {
        const items = prev ?? []
        if (change.type === 'delete') return items.filter(r => r.id !== change.id)
        return [change.row, ...items.filter(r => r.id !== change.row.id)].sort((a, b) =>
          b.created_at.localeCompare(a.created_at),
        )
      })
    })
  }, [enabled, queryClient])

  const patch = useCallback(
    (id: number, change: Partial<SupportRequest> | null) => {
      queryClient.setQueryData<SupportRequest[]>(KEY, prev =>
        change ? (prev ?? []).map(r => (r.id === id ? { ...r, ...change } : r)) : (prev ?? []).filter(r => r.id !== id),
      )
    },
    [queryClient],
  )

  return { ...query, patch }
}
