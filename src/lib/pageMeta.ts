import type { TabId } from './types'

// One lookup for every page's title. The header shows it, and "Raise a request"
// uses it to name the page a ticket came from. The dashboard has no router:
// a page is a tab (?tab=…), plus a section on Settings (?section=requests).

export type SettingsSection = 'account' | 'requests'

export const TAB_IDS: TabId[] = ['dashboard', 'leads', 'conversations', 'contacts', 'knowledge', 'conflict-cover', 'settings']

export const TAB_TITLES: Record<TabId, string> = {
  dashboard: 'Dashboard',
  leads: 'Leads Pipeline',
  conversations: 'Conversations',
  contacts: 'Contacts',
  knowledge: 'Knowledge Gaps',
  'conflict-cover': 'Conflict Cover',
  settings: 'Settings',
}

export interface PageRef {
  tab: TabId
  section: SettingsSection
}

/** The path and title "Raise a request" sends for a page, e.g. { path: '/?tab=leads', title: 'Leads Pipeline' }. */
export function pageFor({ tab, section }: PageRef): { path: string; title: string } {
  if (tab === 'settings' && section === 'requests') {
    return { path: '/?tab=settings&section=requests', title: 'Settings › Requests' }
  }
  return { path: tab === 'dashboard' ? '/' : `/?tab=${tab}`, title: TAB_TITLES[tab] }
}

/**
 * The page a link or a saved page_path points at. Ignores trailing slashes
 * (Amplify can serve the app as "/index.html/" or with extra slashes on reload)
 * and anything it doesn't know, which opens the Dashboard.
 */
export function pageFromSearch(search: string): PageRef {
  const q = new URLSearchParams(search.includes('?') ? search.slice(search.indexOf('?')) : search)
  const t = (q.get('tab') ?? '').replace(/\/+$/, '') as TabId
  const tab = TAB_IDS.includes(t) ? t : 'dashboard'
  const section = tab === 'settings' && (q.get('section') ?? '').replace(/\/+$/, '') === 'requests' ? 'requests' : 'account'
  return { tab, section }
}
