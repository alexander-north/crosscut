import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import * as oauth from 'oauth4webapi'
import { z } from 'zod'
import { size, type Design } from '../src/model'

type Bindings = {
  DB: D1Database
  APP_ORIGIN: string
  ISSUER: string
  CLIENT_ID: string
  CLIENT_SECRET: string
  SESSION_SECRET: string
}
type User = { id: string; name: string }
type Env = { Bindings: Bindings; Variables: { user: User } }
const app = new Hono<Env>()
export default app

const sessionCookie = '__Host-crosscut'
const signInCookie = '__Host-crosscut-login'
const cookieOptions = { secure: true, path: '/', httpOnly: true, sameSite: 'Lax' } as const
const sessionSeconds = 8 * 60 * 60
const signInSeconds = 10 * 60
const now = () => Math.floor(Date.now() / 1000)
const callbackPath = '/auth/callback'

app.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  c.header('Referrer-Policy', 'no-referrer')
  const origin = new URL(c.req.url).origin
  if (origin !== c.env.APP_ORIGIN) {
    // Unregistered previews can still use the local editor.
    if (c.req.path === '/api/session' && c.req.method === 'GET') return c.json({ user: null })
    return c.json({ error: 'Sign-in is unavailable on this host.' }, 403)
  }
  if (c.req.method !== 'GET' && c.req.header('Origin') !== origin) {
    return c.json({ error: 'Request must come from this app.' }, 403)
  }
  await next()
})

app.onError((_error, c) => {
  // Provider errors can contain codes and tokens. Never echo or log them.
  if (c.req.method === 'GET' && c.req.path.startsWith('/auth/')) return c.redirect('/?auth=error')
  return c.json({ error: 'The project service is temporarily unavailable.' }, 503)
})
app.notFound(c => c.json({ error: 'Not found.' }, 404))

// A database snapshot doesn't contain bearer tokens. Rotating SESSION_SECRET
// invalidates existing sign-in attempts and sessions.
async function hashToken(secret: string, token: string) {
  if (!secret || secret.length < 32) throw new Error('Missing session configuration')
  const encode = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw', encode.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  const bytes = await crypto.subtle.sign('HMAC', key, encode.encode(token))
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
}

async function provider(env: Bindings) {
  const issuer = new URL(env.ISSUER)
  const metadata = await oauth.processDiscoveryResponse(issuer,
    await oauth.discoveryRequest(issuer, { signal: AbortSignal.timeout(8000) }))
  if (metadata.issuer !== env.ISSUER || !metadata.authorization_endpoint ||
      new URL(metadata.authorization_endpoint).protocol !== 'https:') {
    throw new Error('Invalid issuer metadata')
  }
  return { metadata, endpoint: new URL(metadata.authorization_endpoint) }
}

app.get('/auth/login', async c => {
  const { DB, APP_ORIGIN, CLIENT_ID, SESSION_SECRET } = c.env
  const { endpoint } = await provider(c.env)
  const browserToken = oauth.generateRandomState()
  const state = oauth.generateRandomState()
  const nonce = oauth.generateRandomNonce()
  const verifier = oauth.generateRandomCodeVerifier()
  endpoint.search = new URLSearchParams({
    response_type: 'code', client_id: CLIENT_ID, scope: 'openid profile',
    redirect_uri: APP_ORIGIN + callbackPath, state, nonce,
    code_challenge_method: 'S256', code_challenge: await oauth.calculatePKCECodeChallenge(verifier),
  }).toString()
  if (c.req.query('prompt') === 'login') endpoint.searchParams.set('prompt', 'login')
  const time = now()
  await DB.batch([
    DB.prepare('DELETE FROM sign_ins WHERE expires_at <= ?').bind(time),
    DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(time),
    DB.prepare('INSERT INTO sign_ins (key_hash, state, nonce, verifier, expires_at) VALUES (?,?,?,?,?)')
      .bind(await hashToken(SESSION_SECRET, browserToken), state, nonce, verifier, time + signInSeconds),
  ])
  setCookie(c, signInCookie, browserToken, { ...cookieOptions, maxAge: signInSeconds })
  return c.redirect(endpoint.href)
})

app.get(callbackPath, async c => {
  const { DB, APP_ORIGIN, CLIENT_ID, CLIENT_SECRET, SESSION_SECRET } = c.env
  const browserToken = getCookie(c, signInCookie)
  if (!browserToken) return c.redirect('/?auth=error')

  // Consume once, atomically and only for the browser which initiated sign-in.
  const signIn = await DB.prepare(
    'DELETE FROM sign_ins WHERE key_hash = ? AND state = ? AND expires_at > ? RETURNING state, nonce, verifier',
  ).bind(await hashToken(SESSION_SECRET, browserToken), c.req.query('state') ?? '', now())
    .first<{ state: string; nonce: string; verifier: string }>()
  if (!signIn) return c.redirect('/?auth=error')
  deleteCookie(c, signInCookie, cookieOptions)
  const { metadata } = await provider(c.env)
  const client: oauth.Client = { client_id: CLIENT_ID, id_token_signed_response_alg: 'EdDSA' }
  const params = oauth.validateAuthResponse(metadata, client, new URL(c.req.url), signIn.state)
  const response = await oauth.authorizationCodeGrantRequest(
    metadata, client, oauth.ClientSecretBasic(CLIENT_SECRET), params, APP_ORIGIN + callbackPath,
    signIn.verifier, { signal: AbortSignal.timeout(8000) },
  )
  const tokens = await oauth.processAuthorizationCodeResponse(metadata, client, response, {
    expectedNonce: signIn.nonce, requireIdToken: true,
  })
  await oauth.validateApplicationLevelSignature(metadata, response, { signal: AbortSignal.timeout(8000) })
  const claims = oauth.getValidatedIdTokenClaims(tokens)
  if (!claims || typeof claims.sub !== 'string' || !claims.sub.trim()) return c.redirect('/?auth=error')
  const name = typeof claims.name === 'string' && claims.name.trim()
    ? claims.name.trim().slice(0, 160) : 'My account'

  // Self-service enrollment is keyed solely by the verified issuer and subject.
  const user = await DB.prepare(`
    INSERT INTO users (id, issuer, subject, name) VALUES (?,?,?,?)
    ON CONFLICT (issuer, subject) DO UPDATE SET name = excluded.name RETURNING id
  `).bind(crypto.randomUUID(), claims.iss, claims.sub, name).first<{ id: string }>()
  if (!user) throw new Error('Unable to enroll user')
  const token = oauth.generateRandomState()
  const previous = getCookie(c, sessionCookie)
  const changes = []
  if (previous) changes.push(DB.prepare('DELETE FROM sessions WHERE key_hash = ?')
    .bind(await hashToken(SESSION_SECRET, previous)))
  changes.push(DB.prepare('INSERT INTO sessions (key_hash, user_id, expires_at) VALUES (?,?,?)')
    .bind(await hashToken(SESSION_SECRET, token), user.id, now() + sessionSeconds))
  await DB.batch(changes)
  setCookie(c, sessionCookie, token, { ...cookieOptions, maxAge: sessionSeconds })
  return c.redirect('/')
})

app.post('/auth/logout', async c => {
  const { DB, SESSION_SECRET } = c.env
  const session = getCookie(c, sessionCookie)
  const pending = getCookie(c, signInCookie)
  if (session) await DB.prepare('DELETE FROM sessions WHERE key_hash = ?')
    .bind(await hashToken(SESSION_SECRET, session)).run()
  if (pending) await DB.prepare('DELETE FROM sign_ins WHERE key_hash = ?')
    .bind(await hashToken(SESSION_SECRET, pending)).run()
  deleteCookie(c, sessionCookie, cookieOptions)
  deleteCookie(c, signInCookie, cookieOptions)
  return c.json({ ok: true })
})

async function currentUser(c: Context<Env>) {
  const token = getCookie(c, sessionCookie)
  if (!token) return null
  return c.env.DB.prepare(`
    SELECT users.id, users.name FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.key_hash = ? AND sessions.expires_at > ?
  `).bind(await hashToken(c.env.SESSION_SECRET, token), now()).first<User>()
}

app.get('/api/session', async c => c.json({ user: await currentUser(c) }))
app.use('/api/projects/*', async (c, next) => {
  const user = await currentUser(c)
  if (!user) return c.json({ error: 'Sign in to access your projects.' }, 401)
  c.set('user', user)
  await next()
})
app.use('/api/projects/*', bodyLimit({
  maxSize: 1024 * 1024, onError: c => c.json({ error: 'Project exceeds 1 MB.' }, 413),
}))
