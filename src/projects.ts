import { rememberCuts } from './stock'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Design, Unit } from './model'
import { example, resolve } from './design'
import { downloadDesign } from './exportDesign'
import { record, same, type Step } from './history'
import { draftKey, draftStore, forgetDrafts, keepDrafts, type Account, type Draft, type Store } from './drafts'
import { mayLeave, parseRoute, routePath, type Jump, type Route } from './route'

export type Document = {
  id: string
  title: string
  revision: number
  updatedAt: string
  design: Design
  public?: boolean
  mine?: boolean
  hearts?: number
  hearted?: boolean
}
export type Revision = { revision: number; title: string; updatedAt: string }
type Page = { projects: Document[]; more: boolean }
export type Recovery = Draft & { key: string }
const libraryKey = 'crosscut.library.1'
const endpoint = '/api/projects'
function message(error: unknown) {
  if (error instanceof DOMException && ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'].includes(error.name))
    return 'This browser’s storage is full. Export this design as JSON, then delete projects you no longer need.'
  return error instanceof Error ? error.message : 'Could not save the project.'
}
const stale = 'This project changed in another tab. Return to Projects to recover your draft.'
const fresh = (design: Design): Document => ({
  id: '',
  title: design.title,
  updatedAt: new Date().toISOString(),
  revision: 0,
  design,
})
function read<T>(storage: Store, key: string): T | null {
  return JSON.parse(storage.getItem(key) ?? 'null')
}
function localDocs(): Document[] {
  return read<Document[]>(localStorage, libraryKey) ?? []
}

// Keep earlier local work accessible without moving it into an account.
function recovery(owner: Account | null): Recovery[] {
  const store = draftStore(owner),
    prefix = draftKey(owner)
  const pending: Recovery[] = []
  // Each editor journals to its own key. Saving, closing or copying an editor
  // cannot clear another tab's work, even for the very same project.
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)!
    if (!key.startsWith(prefix + '.draft.')) continue
    const item = read<Draft>(store, key)
    if (item) pending.push({ ...item, key })
  }
  const key = prefix + '.imported'
  if (store.getItem(key)) return pending
  if (owner) {
    const old = read<{ owner: string; doc: Document; design: Design }>(sessionStorage, 'crosscut.session.1')
    if (old?.owner === owner.id && (!old.doc.id || !same(old.design, old.doc.design)))
      pending.push({ key, design: old.design, base: old.doc })
  } else {
    const guest = read<Draft>(store, 'crosscut.guest.2')
    const design = guest?.design ?? read<Design>(store, 'crosscut.local.1')
    if (design && (!guest?.base?.id || !same(guest.base.design, design)) && !same(design, example()))
      pending.push({ key, design, base: guest?.base })
  }
  return pending
}

class ServiceError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}
async function api<T>(path: string, owner: Account | null, method = 'GET', data?: unknown): Promise<T> {
  const headers = new Headers()
  if (data) headers.set('Content-Type', 'application/json')
  if (owner) headers.set('X-Crosscut-Owner', owner.id)
  const response = await fetch(path, {
    method,
    headers,
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  })
  // Cloudflare can return an HTML block page. Never retry a throttled write.
  if (response.status === 429) throw new ServiceError('Too many requests. Wait a minute and try again.', 429)
  if (!response.ok && !response.headers.get('Content-Type')?.includes('application/json'))
    throw new ServiceError('Project service unavailable. Try again later.', response.status)
  const result = (await response.json()) as T & { error?: string }
  if (!response.ok) throw new ServiceError(result.error || 'Project service unavailable.', response.status)
  return result
}

function changeLibrary<T>(action: (all: Document[]) => T) {
  const change = () => action(localDocs())
  return navigator.locks ? navigator.locks.request(libraryKey, change) : Promise.resolve(change())
}
async function load(id: string, owner: Account | null) {
  const item = owner
    ? await api<Document>(endpoint + '/' + encodeURIComponent(id), owner)
    : localDocs().find((p) => p.id === id)
  if (!item) throw Error('Project unavailable. Refresh your projects and try again.')
  return item
}
async function persist(owner: Account | null, design: Design, base?: Document): Promise<Document> {
  if (!design.title.trim()) throw Error('Enter a project name.')
  if (owner) {
    if (!base) return api<Document>(endpoint, owner, 'POST', { design })
    try {
      return await api<Document>(endpoint + '/' + encodeURIComponent(base.id), owner, 'PUT', {
        design,
        revision: base.revision,
      })
    } catch (error) {
      if (!(error instanceof ServiceError) || error.status !== 409) throw error
      // A response may have been lost after the database committed the save.
      const current = await load(base.id, owner)
      if (same(current.design, design)) return current
      throw new ServiceError(stale, 409)
    }
  }
  return changeLibrary((all) => {
    if (base && all.find((p) => p.id === base.id)?.revision !== base.revision)
      throw new ServiceError(stale, 409)
    const next = {
      ...fresh(design),
      id: base?.id ?? crypto.randomUUID(),
      revision: (base?.revision ?? 0) + 1,
    }
    localStorage.setItem(libraryKey, JSON.stringify([next, ...all.filter((p) => p.id !== next.id)]))
    return next
  })
}

export function useProjects() {
  const [doc, setDoc] = useState(() => fresh(example()))
  const [design, setDesign] = useState(doc.design)
  const [account, setAccount] = useState<Account | null>(null)
  const [signIn, setSignIn] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, lock] = useState(false)
  const [error, report] = useState('')
  const [guestPlan, setGuestPlan] = useState<Document | null>(null)
  function clearGuest() {
    sessionStorage.removeItem('crosscut.publishGuest')
    setGuestPlan(null)
  }
  const [gallery, setGallery] = useState(false)
  const [leaving, leave] = useState<'' | 'home' | 'login' | 'logout' | Jump>('')
  const [home, setHome] = useState(true)
  const [projects, list] = useState<Document[]>([])
  const [more, setMore] = useState(false)
  const [drafts, setDrafts] = useState<Recovery[]>([])
  // How many other drafts a requested sign-out would delete.
  const [losing, setLosing] = useState(0)
  const journalId = useRef(crypto.randomUUID())
  const [history, setHistory] = useState<Design[]>([]),
    [future, setFuture] = useState<Design[]>([])
  const step = useRef<Step>(null)
  // A reader's unit for someone else's plan. It never touches the plan.
  const [viewUnit, setViewUnit] = useState<Unit | null>(null)
  const place = useRef<number>(window.history.state?.n ?? 0)
  const [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState('')
  const [needsLogin, setNeedsLogin] = useState(false)
  const active = useRef({ doc, design })
  const flight = useRef<Promise<boolean> | null>(null)
  const locked = useRef(false)
  const dirty = !same(design, doc.design)

  // Number the entries, so an interrupted Back can return to where it started.
  function visit(route: Route, replace = false) {
    const path = routePath(route)
    if (location.pathname + location.search + location.hash === path) replace = true
    if (!replace) place.current++
    window.history[replace ? 'replaceState' : 'pushState']({ n: place.current }, '', path)
  }

  async function page(owner: Account | null, offset = 0, isPublic = false) {
    const result = isPublic
      ? await api<Page>('/api/public?offset=' + offset, owner)
      : owner
        ? await api<Page>(endpoint + '?drawings=1&offset=' + offset, owner)
        : { projects: localDocs(), more: false }
    setGallery(isPublic)
    list((previous) =>
      offset
        ? [...previous, ...result.projects.filter((item) => !previous.some((p) => p.id === item.id))]
        : result.projects,
    )
    setMore(result.more)
  }

  function enter(stored: Document, replace = false) {
    const next = resolve(stored.design)
    // Every editor gets a new journal, including after leaving a conflicted draft.
    journalId.current = crypto.randomUUID()
    active.current = { doc: stored, design: next }
    setDoc(stored)
    setDesign(next)
    setHistory([])
    setFuture([])
    step.current = null
    setViewUnit(null)
    setSaveError('')
    setHome(false)
    setNeedsLogin(false)
    setGallery(!!stored.public)
    visit({ page: stored.public ? 'plan' : 'project', id: stored.id }, replace)
  }

  useEffect(() => {
    async function start() {
      window.history.replaceState({ ...window.history.state, n: place.current }, '')
      let owner: Account | null = null
      try {
        const session = await api<{ user: Account | null; signIn: boolean }>('/api/session', null)
        owner = session.user
        setAccount(owner)
        setSignIn(session.signIn)
      } catch {
        report('Could not reach your account. Showing projects on this device.')
      }
      if (new URLSearchParams(location.search).get('auth') === 'error') {
        report('Sign-in did not finish. Check your account and try again.')
        visit({ page: 'private' }, true)
      }
      const guestIntent = read<{ id: string; revision: number }>(sessionStorage, 'crosscut.publishGuest')
      if (guestIntent && owner) {
        const local = localDocs().find((d) => d.id === guestIntent.id && d.revision === guestIntent.revision)
        if (local) setGuestPlan(local)
        else clearGuest()
      } else if (guestIntent) clearGuest()
      if (owner)
        try {
          keepDrafts(owner)
        } catch {
          report('Unsaved changes may not survive closing this tab. Save your work before you leave.')
        }
      const pending = recovery(owner)
      setDrafts(pending)
      const route = parseRoute(location.hash)
      // Offer the draft first when the open project has one.
      if (route.page === 'project' && pending.some((item) => item.base?.id === route.id)) {
        visit({ page: 'private' }, true)
        await page(owner)
      } else await show(route, owner)
    }
    start()
      .catch((e) => report(message(e)))
      .finally(() => setReady(true))
  }, [])

  // Show the route already in the address bar.
  async function show(route: Route, owner: Account | null) {
    if ('id' in route) {
      const isPlan = route.page === 'plan'
      try {
        const path = '/api/public/' + encodeURIComponent(route.id)
        enter(isPlan ? await api<Document>(path, owner) : await load(route.id, owner), true)
        return
      } catch {
        report(
          isPlan
            ? 'This public project is no longer available.'
            : 'Could not reopen that project. Choose one below.',
        )
      }
      route = { page: isPlan ? 'public' : 'private' }
    }
    setHome(true)
    list([])
    setMore(false)
    visit(route, true)
    setDrafts(recovery(owner))
    await page(owner, 0, route.page === 'public')
  }

  const unsaved = () =>
    !home && (!same(active.current.design, active.current.doc.design) || !!flight.current)
  useEffect(() => {
    function moved() {
      const { state } = window.history
      const at: number = state?.n ?? place.current + 1
      // A typed address has no number yet. Our own return lands on `place`.
      if (state?.n === undefined) window.history.replaceState({ ...state, n: at }, '')
      const by = at - place.current
      if (!by) return
      const route = parseRoute(location.hash)
      // Finish the field being edited, as clicking away from it would.
      const field = document.activeElement
      if (!home && field instanceof HTMLInputElement && !field.closest('[role="dialog"]'))
        flushSync(() => field.blur())
      if (locked.current || !ready || !mayLeave()) {
        window.history.go(-by)
      } else if (unsaved()) {
        window.history.go(-by)
        leave({ route, at, by })
      } else {
        place.current = at
        void run(() => show(route, account))
      }
    }
    window.addEventListener('popstate', moved)
    return () => window.removeEventListener('popstate', moved)
  })
  useEffect(() => {
    document.title = home ? 'Crosscut · Woodworking plans' : design.title + ' · Crosscut'
  }, [home, design.title])

  // Journal locally without publishing a saved revision. Explicitly preserve a recovered draft
  // until the user makes a copy. A saved project is never silently overwritten.
  function journal() {
    const { doc, design } = active.current
    try {
      const storage = draftStore(account),
        key = draftKey(account) + '.draft.' + journalId.current
      if (same(design, doc.design) && !flight.current) storage.removeItem(key)
      else storage.setItem(key, JSON.stringify({ base: doc, design }))
      if (storage !== sessionStorage) sessionStorage.removeItem(key)
    } catch {
      report('Draft recovery is unavailable. Keep this tab open until saving finishes.')
    }
  }

  // One writer per editor. Never replace a newer edit with an older response.
  // A save requested during an in-flight save joins that writer.
  function flush(): Promise<boolean> {
    if (active.current.doc.public) return Promise.resolve(true)
    if (flight.current) return flight.current
    if (same(active.current.design, active.current.doc.design)) return Promise.resolve(true)
    setSaving(true)
    setSaveError('')
    setNeedsLogin(false)
    async function write() {
      let failures = 0
      const { doc: base, design: next } = active.current
      while (true) {
        try {
          const stored = await persist(account, next, base)
          active.current.doc = { ...stored, design: next }
          setDoc(active.current.doc)
          journal()
          return true
        } catch (e) {
          if (!account || (e instanceof ServiceError && e.status < 500) || ++failures > 2) {
            setNeedsLogin(e instanceof ServiceError && [401, 403].includes(e.status))
            setSaveError(message(e))
            return false
          }
          await new Promise((resolve) => setTimeout(resolve, failures * 750))
        }
      }
    }
    flight.current = write().finally(() => {
      flight.current = null
      journal()
      setSaving(false)
    })
    return flight.current
  }

  useEffect(() => {
    if (home || (!dirty && !saving)) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [home, dirty, saving])

  function edit(next: Design) {
    active.current.design = next
    setDesign(next)
    report('')
    setSaveError('')
    journal()
  }
  // Nudges pass a key so a held arrow undoes in one step.
  function commit(next: Design, nudge = '') {
    if (locked.current || active.current.doc.public) return
    try {
      const valid = rememberCuts(resolve(next))
      if (same(valid, active.current.design)) return
      const change = record(history, active.current.design, valid, step.current, nudge)
      step.current = change.step
      setHistory(change.history)
      setFuture([])
      edit(valid)
    } catch (e) {
      report(message(e))
    }
  }
  function undo() {
    if (history.length && !locked.current) {
      step.current = null
      setFuture([design, ...future])
      setHistory(history.slice(0, -1))
      edit(history.at(-1)!)
    }
  }
  function redo() {
    if (future.length && !locked.current) {
      step.current = null
      setHistory([...history, design])
      setFuture(future.slice(1))
      edit(future[0])
    }
  }

  async function run(action: () => Promise<void>) {
    if (locked.current) return false
    locked.current = true
    lock(true)
    report('')
    try {
      await action()
      return true
    } catch (e) {
      report(message(e))
      return false
    } finally {
      locked.current = false
      lock(false)
    }
  }
  const browse = (offset = 0, isPublic = gallery) =>
    run(async () => {
      setDrafts(recovery(account))
      await page(account, offset, isPublic)
      visit({ page: isPublic ? 'public' : 'private' })
    })
  const open = (id: string) =>
    run(async () =>
      enter(gallery ? await api<Document>('/api/public/' + id, account) : await load(id, account)),
    )
  const create = (next: Design) => run(async () => enter(await persist(account, resolve(next))))
  const visibility = (item: Document, isPublic: boolean) =>
    run(async () => {
      if (!account) throw Error('Sign in before publishing.')
      if (item === guestPlan) {
        item = await persist(account, item.design)
        clearGuest()
        list((rows) => [item, ...rows])
      }
      await api(endpoint + '/' + encodeURIComponent(item.id) + '/visibility', account, 'PUT', {
        revision: item.revision,
        public: isPublic,
      })
      list([])
      setMore(false)
      setGallery(isPublic)
      setHome(true)
      visit({ page: isPublic ? 'public' : 'private' })
      await page(account, 0, isPublic)
    })
  const heart = (item: Document) =>
    run(async () => {
      if (!account) throw Error('Sign in to heart public projects.')
      const status = await api<{ hearts: number; hearted: boolean }>(
        endpoint + '/' + encodeURIComponent(item.id) + '/heart',
        account,
        'PUT',
        { hearted: !item.hearted },
      )
      list((rows) => rows.map((row) => (row.id === item.id ? { ...row, ...status } : row)))
      if (!home) setDoc((old) => ({ ...old, ...status }))
    })
  // Navigation never saves implicitly. Keep a single snapshot per Save,
  // including when edits are made while a request is still in flight.
  function navigate(target: typeof leaving, choice?: 'save' | 'discard') {
    if (!choice && unsaved()) {
      leave(target)
      return
    }
    return run(async () => {
      if (choice === 'save' && !(await flush())) {
        leave('')
        return
      }
      if (choice === 'discard')
        draftStore(account).removeItem(draftKey(account) + '.draft.' + journalId.current)
      leave('')
      if (target === 'login') {
        window.location.assign('/auth/login')
        return
      }
      if (target === 'logout') {
        await api('/auth/logout', account, 'POST')
        if (account) forgetDrafts(account)
        window.location.replace('/')
        return
      }
      if (typeof target === 'object') {
        // Repeat the Back or Forward that was held for this answer.
        const arrived = new Promise((done) => {
          window.addEventListener('popstate', done, { once: true })
          setTimeout(done, 1000)
        })
        place.current = target.at
        window.history.go(target.by)
        await arrived
        await show(target.route, account)
        return
      }
      visit({ page: gallery ? 'public' : 'private' })
      await show({ page: gallery ? 'public' : 'private' }, account)
    })
  }
  const toHome = () => navigate('home')
  const rename = (item: Document, title: string) =>
    run(async () => {
      const changed = await persist(account, { ...item.design, title: title.trim() }, item)
      list((all) => [changed, ...all.filter((p) => p.id !== item.id)])
    })
  const remove = (item: Document) =>
    run(async () => {
      if (account)
        await api(endpoint + '/' + encodeURIComponent(item.id), account, 'DELETE', {
          revision: item.revision,
        })
      else
        await changeLibrary((all) => {
          if (all.find((p) => p.id === item.id)?.revision !== item.revision)
            throw Error('This project changed. Refresh before deleting.')
          localStorage.setItem(libraryKey, JSON.stringify(all.filter((p) => p.id !== item.id)))
        })
      list((all) => all.filter((p) => p.id !== item.id))
    })
  const revisions = (id: string, before?: number) =>
    api<{ revisions: Revision[]; more: boolean }>(
      endpoint + '/' + encodeURIComponent(id) + '/revisions' + (before ? '?before=' + before : ''),
      account,
    )
  const revision = (id: string, number: number) =>
    api<Document>(endpoint + '/' + encodeURIComponent(id) + '/revisions/' + number, account)
  // An ordinary save of an earlier design. It fails if the project has moved on.
  const restore = (base: Document, earlier: Design) =>
    run(async () => {
      if (unsaved()) throw Error('Save or undo your changes before restoring a revision.')
      const stored = await persist(account, resolve(earlier), base).catch((e: Error) => {
        throw e.message === stale ? Error('This project changed in another tab. Reopen it, then restore.') : e
      })
      if (home) list((all) => [stored, ...all.filter((p) => p.id !== stored.id)])
      else enter(stored)
    })
  function setUnit(unit: Unit) {
    if (doc.public) setViewUnit(unit)
    else commit({ ...design, unit })
  }
  const shown = useMemo(
    () => (doc.public && viewUnit ? { ...design, unit: viewUnit } : design),
    [doc.public, design, viewUnit],
  )
  const exportJSON = () => downloadDesign(active.current.design)
  const recover = (draft: Recovery) =>
    run(async () => {
      const next = resolve({ ...draft.design, title: draft.design.title.slice(0, 148) + ' (recovered)' })
      const stored = await persist(account, next)
      const store = draftStore(account)
      if (draft.key.endsWith('.imported')) store.setItem(draft.key, '1')
      else {
        const latest = read<Draft>(store, draft.key)
        if (latest && same(latest.design, draft.design)) store.removeItem(draft.key)
      }
      setDrafts(recovery(account))
      enter(stored)
    })
  const discard = (draft: Recovery) =>
    run(async () => {
      const store = draftStore(account)
      if (draft.key.endsWith('.imported')) store.setItem(draft.key, '1')
      else {
        const latest = read<Draft>(store, draft.key)
        if (latest && !same(latest.design, draft.design)) {
          setDrafts(recovery(account))
          throw Error('This draft changed in another tab. Review it again before discarding.')
        }
        store.removeItem(draft.key)
      }
      setDrafts(recovery(account))
    })
  function logout() {
    let others = 0
    try {
      const current = draftKey(account) + '.draft.' + journalId.current
      others = recovery(account).filter((draft) => home || draft.key !== current).length
    } catch {
      /* storage may be disabled */
    }
    if (others) setLosing(others)
    else void navigate('logout')
  }
  const staySignedIn = () => setLosing(0)
  function signOutAnyway() {
    setLosing(0)
    void navigate('logout')
  }
  function reauthenticate() {
    // Re-enter through the account chooser only after the current draft is
    // safely in this browser. Recovery remains scoped to the original owner.
    journal()
    try {
      const pending = read<Draft>(draftStore(account), draftKey(account) + '.draft.' + journalId.current)
      if (pending && same(pending.design, active.current.design)) {
        window.location.assign('/auth/login?prompt=login')
        return
      }
    } catch {
      /* storage may be disabled */
    }
    report('Draft recovery is unavailable. Keep your editor open and sign in from another tab, then retry.')
  }
  const login = () => navigate('login')
  return {
    guestPlan,
    clearGuest,
    gallery,
    heart,
    visibility,
    leaving,
    leave,
    navigate,
    design: shown,
    setUnit,
    revisions,
    revision,
    restore,
    commit,
    open,
    browse,
    projects,
    account,
    doc,
    dirty,
    signIn,
    logout,
    losing,
    staySignedIn,
    signOutAnyway,
    busy,
    ready,
    error,
    report,
    home,
    toHome,
    create,
    exportJSON,
    rename,
    remove,
    more,
    drafts,
    recover,
    discard,
    saving,
    saveError,
    flush,
    login,
    needsLogin,
    reauthenticate,
    canUndo: !!history.length,
    canRedo: !!future.length,
    undo,
    redo,
  }
}
export type Projects = ReturnType<typeof useProjects>
