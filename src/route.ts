export type Route = { page: 'private' | 'public' } | { page: 'project' | 'plan'; id: string }
// A browser Back or Forward that has to wait for unsaved changes. `by` is how
// far it moves through history.
export type Jump = { route: Route; at: number; by: number }

export function parseRoute(hash: string): Route {
  const [, kind, id] = hash.match(/^#(public|project)\/([a-zA-Z0-9-]+)$/) ?? []
  if (id) return { page: kind === 'public' ? 'plan' : 'project', id }
  return { page: hash === '#public' ? 'public' : 'private' }
}
export function routePath(route: Route) {
  if ('id' in route) return (route.page === 'plan' ? '/#public/' : '/#project/') + route.id
  return route.page === 'public' ? '/#public' : '/'
}
export const planLink = (id: string) => location.origin + routePath({ page: 'plan', id })

// An open dialog with entries in it can refuse a Back or Forward.
export const leaving = 'crosscut:leaving'
export const mayLeave = () => window.dispatchEvent(new Event(leaving, { cancelable: true }))
