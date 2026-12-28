import { stockSchema } from '../src/stockSchema'
import {validateHardware} from '../src/hardware/presets'
import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { bodyLimit } from 'hono/body-limit'
import * as oauth from 'oauth4webapi'
import { z } from 'zod'
import { hardwareTypes, rotationSteps, size, type Design } from '../src/model'

type Bindings = {
  AUTH_LIMIT: RateLimit
  READ_LIMIT: RateLimit
  WRITE_LIMIT: RateLimit
  DB: D1Database
  APP_ORIGIN: string
  ISSUER: string
  CLIENT_ID: string
  CLIENT_SECRET: string
  SESSION_SECRET: string
  ID_TOKEN_ALG?: string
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

function throttled(c: Context<Env>) {
  c.header('Retry-After', '60')
  return c.json({ error: 'Too many requests. Wait a minute and try again.' }, 429)
}

app.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  c.header('Referrer-Policy', 'no-referrer')
  const origin = new URL(c.req.url).origin
  if (origin !== c.env.APP_ORIGIN || !c.env.DB || !c.env.ISSUER || !c.env.CLIENT_ID ||
      !c.env.CLIENT_SECRET || !c.env.SESSION_SECRET) {
    // Unregistered previews can still use the local editor.
    if (c.req.path === '/api/session' && c.req.method === 'GET') return c.json({ user: null, signIn: false })
    return c.json({ error: 'Sign-in is unavailable on this host.' }, 403)
  }
  if (c.req.method !== 'GET' && c.req.header('Origin') !== origin) {
    return c.json({ error: 'Request must come from this app.' }, 403)
  }
  // Bound anonymous traffic before session lookup, discovery or any D1 work.
  const ip = c.req.header('CF-Connecting-IP') || 'unknown'
  const login = c.req.path === '/auth/login' || c.req.path === callbackPath
  const limiter = login ? c.env.AUTH_LIMIT : c.req.method === 'GET' ? c.env.READ_LIMIT : c.env.WRITE_LIMIT
  const key = login ? c.req.path + ':' + ip : 'ip:' + ip
  if (!(await limiter.limit({ key })).success) return throttled(c)
  await next()
})

app.onError((_error, c) => {
  if (_error.message.includes('crosscut_storage_limit'))
    return c.json({ error: 'Project storage limit reached. Export your work and free space before saving again.' }, 422)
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

// Asymmetric only. With 'none' or HS* the token would prove nothing about the
// provider, or would trust anyone who holds the client secret.
const signingAlgorithms = ['EdDSA', 'Ed25519', 'ES256', 'ES384', 'ES512', 'PS256', 'PS384', 'PS512', 'RS256', 'RS384', 'RS512']
export function idTokenAlgorithm(value?: string) {
  const algorithm = value || 'EdDSA'
  if (!signingAlgorithms.includes(algorithm)) throw new Error('Unsupported ID token algorithm')
  return algorithm
}

// XAuth reserves this entire namespace for delegated API access only.
function websiteSubject(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 255 && !!value.trim() && !value.startsWith('reviewer_')
}

async function provider(env: Bindings) {
  idTokenAlgorithm(env.ID_TOKEN_ALG)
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
  const client: oauth.Client = { client_id: CLIENT_ID, id_token_signed_response_alg: idTokenAlgorithm(c.env.ID_TOKEN_ALG) }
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
  if (!claims || !websiteSubject(claims.sub)) return c.redirect('/?auth=error')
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
  const user = await c.env.DB.prepare(`
    SELECT users.id, users.name, users.subject FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.key_hash = ? AND sessions.expires_at > ? AND users.issuer = ?
  `).bind(await hashToken(c.env.SESSION_SECRET, token), now(), c.env.ISSUER).first<User & { subject: string }>()
  if (!user || !websiteSubject(user.subject)) return null
  return { id: user.id, name: user.name }
}

app.get('/api/session', async c => c.json({ user: await currentUser(c), signIn: true }))
app.use('/api/projects/*', async (c, next) => {
  const user = await currentUser(c)
  if (!user) return c.json({ error: 'Sign in to access your projects.' }, 401)
  // A different tab may have signed in to a different account since this
  // editor loaded. Never copy a draft into that account on a background save.
  const expected = c.req.header('X-Crosscut-Owner')
  if (expected && expected !== user.id) return c.json({ error: 'Your account changed. Sign back in to continue.' }, 403)
  const limiter = c.req.method === 'GET' ? c.env.READ_LIMIT : c.env.WRITE_LIMIT
  if (!(await limiter.limit({ key: 'owner:' + user.id })).success) return throttled(c)
  c.set('user', user)
  await next()
})
app.use('/api/projects/*', bodyLimit({
  maxSize: 1024 * 1024, onError: c => c.json({ error: 'Project exceeds 1 MB.' }, 413),
}))

const coordinate = z.number().min(-1_000_000).max(1_000_000)
const dimension = z.number().positive().max(1_000_000)
const name = z.string().max(160).regex(/\S/)
const partId = z.string().max(80).regex(/\S/)
const alignment = z.literal([0, 0.5, 1])
const anchor = z.strictObject({ target: partId, from: alignment, to: alignment, offset: coordinate }).optional()
const part = z.strictObject({
  id: partId, name, material: z.string().max(160), kind: z.enum(['board', 'hardware', 'reference']),
  length: dimension, width: dimension, thickness: dimension,
  hardware: z.enum(hardwareTypes).optional(), gauge: dimension.optional(),
  rotation: z.array(z.enum(rotationSteps)).max(256).optional(),
  orientation: z.enum(['xyz', 'xzy', 'yxz', 'yzx', 'zxy', 'zyx']),
  x: coordinate, y: coordinate, z: coordinate,
  anchors: z.strictObject({ x: anchor, y: anchor, z: anchor }).optional(),
}).refine(validateHardware)

function validPlacement(parts: z.infer<typeof part>[]) {
  const byId = new Map(parts.map(p => [p.id, p]))
  if (byId.size !== parts.length) return false
  const visiting = new Set<string>()
  const checked = new Set<string>()
  function visit(p: z.infer<typeof part>): boolean {
    if (checked.has(p.id)) return true
    if (visiting.has(p.id)) return false
    visiting.add(p.id)
    for (const axis of ['x', 'y', 'z'] as const) {
      const link = p.anchors?.[axis]
      if (!link) continue
      const target = byId.get(link.target)
      if (!target || !visit(target)) return false
      const expected = target[axis] + size(target)[axis] * link.to - size(p)[axis] * link.from + link.offset
      if (Math.abs(p[axis] - expected) > 1e-7) return false
    }
    visiting.delete(p.id)
    checked.add(p.id)
    return true
  }
  return parts.every(visit)
}

const designSchema: z.ZodType<Design> = z.strictObject({
  stock: stockSchema.optional(),
  title: name, unit: z.enum(['in', 'mm']), parts: z.array(part).max(500).refine(validPlacement),
})
const createRequest = z.strictObject({ design: designSchema })
const updateRequest = createRequest.extend({ revision: z.number().int().positive() })

app.get('/api/projects', async c => {
  if (c.req.query('drawings') === '1') {
    const offset = z.coerce.number().int().nonnegative().safeParse(c.req.query('offset') ?? 0)
    if (!offset.success) return c.json({ error: 'Invalid offset.' }, 400)
    // Bound thumbnail responses to a page of current designs, never old revisions.
    const { results } = await c.env.DB.prepare(`
      SELECT id, title, MAX(revision) AS revision, updated_at AS updatedAt, document
      FROM revisions WHERE owner_id = ? AND NOT EXISTS (SELECT 1 FROM publications p WHERE p.id=revisions.id) GROUP BY id ORDER BY updated_at DESC, id
      LIMIT 13 OFFSET ?
    `).bind(c.get('user').id, offset.data).all<{ id: string; title: string; revision: number; updatedAt: string; document: string }>()
    return c.json({ projects: results.slice(0, 12).map(({ document, ...info }) => ({
      ...info, design: JSON.parse(document),
    })), more: results.length > 12 })
  }
  // SQLite's sole MAX aggregate picks all ungrouped columns from the same
  // row. The primary key guarantees there is exactly one latest revision.
  const { results } = await c.env.DB.prepare(`
    SELECT id, title, MAX(revision) AS revision, updated_at AS updatedAt
    FROM revisions WHERE owner_id = ? AND NOT EXISTS (SELECT 1 FROM publications p WHERE p.id=revisions.id) GROUP BY id ORDER BY updated_at DESC, id
  `).bind(c.get('user').id).all()
  return c.json({ projects: results })
})

const missing = { error: 'Project not found.' }

app.get('/api/projects/:id', async c => {
  const row = await c.env.DB.prepare(`
    SELECT id, title, revision, updated_at AS updatedAt, document
    FROM revisions WHERE owner_id = ? AND id = ? AND NOT EXISTS (SELECT 1 FROM publications p WHERE p.id=revisions.id) ORDER BY revision DESC LIMIT 1
  `).bind(c.get('user').id, c.req.param('id')).first<{
    id: string; title: string; revision: number; updatedAt: string; document: string
  }>()
  if (!row) return c.json(missing, 404)
  const { document, ...summary } = row
  return c.json({ ...summary, design: JSON.parse(document) })
})

// Earlier saves of a private project. Each is immutable, so restoring one is an
// ordinary save of its design as the next revision.
app.get('/api/projects/:id/revisions', async c => {
  const before = z.coerce.number().int().positive().optional().safeParse(c.req.query('before'))
  if (!before.success) return c.json({ error: 'Invalid revision.' }, 400)
  const { results } = await c.env.DB.prepare(`
    SELECT revision, title, updated_at AS updatedAt FROM revisions
    WHERE owner_id = ? AND id = ? AND revision < ? AND NOT EXISTS (SELECT 1 FROM publications p WHERE p.id=revisions.id)
    ORDER BY revision DESC LIMIT 51
  `).bind(c.get('user').id, c.req.param('id'), before.data ?? Number.MAX_SAFE_INTEGER)
    .all<{ revision: number; title: string; updatedAt: string }>()
  if (!results.length) return c.json(missing, 404)
  return c.json({ revisions: results.slice(0, 50), more: results.length > 50 })
})
app.get('/api/projects/:id/revisions/:revision', async c => {
  const revision = z.coerce.number().int().positive().safeParse(c.req.param('revision'))
  if (!revision.success) return c.json(missing, 404)
  const row = await c.env.DB.prepare(`
    SELECT id, title, revision, updated_at AS updatedAt, document FROM revisions
    WHERE owner_id = ? AND id = ? AND revision = ? AND NOT EXISTS (SELECT 1 FROM publications p WHERE p.id=revisions.id)
  `).bind(c.get('user').id, c.req.param('id'), revision.data).first<{
    id: string; title: string; revision: number; updatedAt: string; document: string
  }>()
  if (!row) return c.json(missing, 404)
  const { document, ...summary } = row
  return c.json({ ...summary, design: JSON.parse(document) })
})

async function jsonBody(c: Context<Env>) {
  if (c.req.header('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return null
  return c.req.json().catch(() => null)
}

const invalid = { error: 'Check the project name, part IDs, measurements and placement links.' }

app.post('/api/projects', async c => {
  const parsed = createRequest.safeParse(await jsonBody(c))
  if (!parsed.success) return c.json(invalid, 400)
  const { design } = parsed.data
  const id = crypto.randomUUID()
  const updatedAt = new Date().toISOString()
  await c.env.DB.prepare(`
    INSERT INTO revisions (owner_id, id, revision, title, updated_at, document) VALUES (?,?,1,?,?,?)
  `).bind(c.get('user').id, id, design.title, updatedAt, JSON.stringify(design)).run()
  return c.json({ id, title: design.title, revision: 1, updatedAt, design }, 201)
})

app.put('/api/projects/:id', async c => {
  const parsed = updateRequest.safeParse(await jsonBody(c))
  if (!parsed.success) return c.json(invalid, 400)
  const { design, revision } = parsed.data
  const owner = c.get('user').id
  const id = c.req.param('id')
  const updatedAt = new Date().toISOString()
  // Owner check, compare and append are a single statement. Two tabs
  // attempting to save the same base revision can't overwrite each other.
  const result = await c.env.DB.prepare(`
    INSERT INTO revisions (owner_id, id, revision, title, updated_at, document)
    SELECT ?, ?, ?, ?, ?, ?
    WHERE (SELECT MAX(revision) FROM revisions WHERE owner_id = ? AND id = ?) = ?
      AND NOT EXISTS (SELECT 1 FROM publications WHERE id=?)
  `).bind(owner, id, revision + 1, design.title, updatedAt, JSON.stringify(design), owner, id, revision, id).run()
  if (!result.meta.changes) {
    const exists = await c.env.DB.prepare('SELECT 1 FROM revisions WHERE owner_id = ? AND id = ? LIMIT 1')
      .bind(owner, id).first()
    if (!exists) return c.json(missing, 404)
    return c.json({ error: 'This project changed in another tab. Return to Projects to recover your draft.' }, 409)
  }
  return c.json({ id, title: design.title, revision: revision + 1, updatedAt, design })
})
app.delete('/api/projects/:id', async c => {
  const parsed = z.strictObject({ revision: z.number().int().positive() }).safeParse(await jsonBody(c))
  if (!parsed.success) return c.json({ error: 'Select a project revision to delete.' }, 400)
  const owner = c.get('user').id
  const id = c.req.param('id')
  // The confirmation is valid only while the displayed version is current.
  const result = await c.env.DB.prepare(`
    DELETE FROM revisions WHERE owner_id = ? AND id = ? AND
      (SELECT MAX(revision) FROM revisions WHERE owner_id = ? AND id = ?) = ?
      AND NOT EXISTS (SELECT 1 FROM publications WHERE id=?)
  `).bind(owner, id, owner, id, parsed.data.revision, id).run()
  if (result.meta.changes) return c.json({ ok: true })
  if (!await c.env.DB.prepare('SELECT 1 FROM revisions WHERE owner_id = ? AND id = ? LIMIT 1')
    .bind(owner, id).first()) return c.json(missing, 404)
  return c.json({ error: 'This project changed. Refresh your projects before deleting it.' }, 409)
})

// Only the pinned document and aggregate likes leave this endpoint.
// No subject, owner identifiers, previous revisions or heart identities.
const heartsSQL = `(SELECT count(*) FROM hearts h WHERE h.project_id=p.id) AS hearts,
  EXISTS (SELECT 1 FROM hearts h WHERE h.project_id=p.id AND h.user_id=?) AS hearted`
const publicSQL = `SELECT p.owner_id IS NULL AS builtin, p.id, p.revision, p.published_at AS updatedAt,
  COALESCE(r.document,p.sample) AS document, p.owner_id=? AS mine, ${heartsSQL}
  FROM publications p LEFT JOIN revisions r ON
    r.owner_id=p.owner_id AND r.id=p.id AND r.revision=p.revision`
type PublicRow = {id:string;revision:number;updatedAt:string;document:string;mine:number|null;hearts:number;hearted:number}
function published({builtin:_,document,mine,hearted,...info}:PublicRow & {builtin:number}) {
  const design:Design=JSON.parse(document)
  return {...info,design,title:design.title,public:true,mine:!!mine,hearted:!!hearted}
}
// Reuse only built-in samples in a warm isolate. User publications must be
// withdrawable immediately, even on isolates that did not see the write.
const samples = new WeakMap<D1Database, {expires:number; projects:ReturnType<typeof published>[]}>()
app.get('/api/public', async c=>{
  const offset=z.coerce.number().int().nonnegative().safeParse(c.req.query('offset')??0)
  if(!offset.success)return c.json({error:'Invalid offset.'},400)
  const guest = offset.data === 0 && !getCookie(c,sessionCookie)
  const cached = guest && samples.get(c.env.DB)
  if(cached && cached.expires > now()) return c.json({projects:cached.projects,more:false})
  const id=(await currentUser(c))?.id??null
  const {results}=await c.env.DB.prepare(publicSQL+' ORDER BY p.published_at DESC,p.id LIMIT 13 OFFSET ?')
    .bind(id,id,offset.data).all<PublicRow & {builtin:number}>()
  const projects=results.slice(0,12).map(published)
  if(guest && results.length<=12 && results.every(row=>row.builtin))
    samples.set(c.env.DB,{expires:now()+15,projects})
  return c.json({projects,more:results.length>12})
})
app.get('/api/public/:id',async c=>{
  const id=(await currentUser(c))?.id??null
  const row=await c.env.DB.prepare(publicSQL+' WHERE p.id=?').bind(id,id,c.req.param('id')).first<PublicRow & {builtin:number}>()
  return row?c.json(published(row)):c.json(missing,404)
})
app.put('/api/projects/:id/visibility', async c=>{
  const input=z.strictObject({revision:z.number().int().positive(),public:z.boolean()}).safeParse(await jsonBody(c))
  if(!input.success)return c.json({error:'Choose the saved revision and visibility.'},400)
  const {revision}=input.data
  const owner=c.get('user').id, id=c.req.param('id')
  const change=input.data.public ?
    c.env.DB.prepare(`INSERT OR IGNORE INTO publications(id,owner_id,revision,published_at)
      SELECT id,owner_id,revision,? FROM revisions WHERE owner_id=? AND id=? AND revision=?
      AND revision=(SELECT MAX(revision) FROM revisions WHERE owner_id=? AND id=?)`)
      .bind(new Date().toISOString(),owner,id,revision,owner,id) :
    c.env.DB.prepare('DELETE FROM publications WHERE id=? AND owner_id=? AND revision=?').bind(id,owner,revision)
  if(!(await change.run()).meta.changes) return c.json({error:'Visibility could not be changed. Refresh your projects and try again.'},409)
  samples.delete(c.env.DB)
  return c.json({ok:true})
})
app.put('/api/projects/:id/heart',async c=>{
  const input=z.strictObject({hearted:z.boolean()}).safeParse(await jsonBody(c))
  if(!input.success)return c.json({error:'Choose a heart state.'},400)
  const owner=c.get('user').id,id=c.req.param('id')
  const change=input.data.hearted ?
    c.env.DB.prepare('INSERT OR IGNORE INTO hearts(project_id,user_id) SELECT id,? FROM publications WHERE id=?').bind(owner,id) :
    c.env.DB.prepare('DELETE FROM hearts WHERE user_id=? AND project_id=?').bind(owner,id)
  await change.run()
  samples.delete(c.env.DB)
  const row=await c.env.DB.prepare('SELECT '+heartsSQL+' FROM publications p WHERE p.id=?')
    .bind(owner,id).first<{hearts:number;hearted:number}>()
  return row?c.json({hearts:row.hearts,hearted:!!row.hearted}):c.json(missing,404)
})
