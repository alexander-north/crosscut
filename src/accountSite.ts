// Previews on workers.dev cannot sign in and point to the site that can.
// Set VITE_ACCOUNT_URL when building your own copy, or leave it empty for no link.
const home = import.meta.env?.VITE_ACCOUNT_URL ?? 'https://crosscut.northstarsoftware.com'

export function accountSite(hostname: string, url: string = home) {
  if (!hostname.endsWith('.workers.dev') || !URL.canParse(url)) return
  const { protocol, href } = new URL(url)
  return protocol === 'https:' ? href.replace(/\/$/, '') : undefined
}
