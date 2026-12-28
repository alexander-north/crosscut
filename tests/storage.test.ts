import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { test, type TestContext } from 'node:test'
import app, { idTokenAlgorithm } from '../server/index'
type Project = { id: string; revision: number; updatedAt: string; design: typeof design }

// Run the production migration and SQL in memory. Only adapt the D1 methods
// used by the app so tests need neither a Cloudflare account nor a network.
function database(t: TestContext) {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  db.exec(readFileSync(new URL('../migrations/0001_private_projects.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../migrations/0002_gallery.sql', import.meta.url), 'utf8'))
  db.exec(readFileSync(new URL('../migrations/0003_storage_limits.sql', import.meta.url), 'utf8'))
  function prepare(sql: string) {
    const statement = db.prepare(sql)
    let args: SQLInputValue[] = []
    return {
      bind(...values: SQLInputValue[]) { args = values; return this },
      first: () => statement.get(...args) ?? null,
      all: () => ({ results: statement.all(...args) }),
      run: () => ({ meta: statement.run(...args) }),
    }
  }
  const DB = { prepare, batch: (statements: ReturnType<typeof prepare>[]) => statements.map(s => s.run()) }
  return { db, DB: DB as unknown as D1Database }
}

const origin = 'https://studio.example'
const issuer = 'https://identity.example/issuer'
const key = generateKeyPairSync('ed25519')
const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 })
const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

// Fake the provider's HTTP boundaries but require actual signed ID tokens,
// client authentication, nonce, state and S256 PKCE in the production flow.
function allow(): RateLimit {
  return {limit: async () => ({success:true})}
}
function setup(t: TestContext, alg?: string, signedWith = alg ?? 'EdDSA') {
  const pair = signedWith === 'RS256' ? rsa : key
  const { db, DB } = database(t)
  const env = {
    AUTH_LIMIT: allow(), READ_LIMIT: allow(), WRITE_LIMIT: allow(),
    APP_ORIGIN: origin, ISSUER: issuer, CLIENT_ID: 'test', CLIENT_SECRET: 'test-only',
    SESSION_SECRET: crypto.randomUUID(), DB, ...(alg !== undefined && { ID_TOKEN_ALG: alg }),
  }
  let claims: Record<string, unknown> = {}
  let challenge = ''
  let signatureValid = true
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    assert.equal(init.redirect, 'manual')
    switch (String(input)) {
      case issuer + '/.well-known/openid-configuration':
        return Response.json({
          issuer, authorization_endpoint: issuer + '/authorize',
          token_endpoint: issuer + '/token', jwks_uri: issuer + '/jwks',
        })
      case issuer + '/jwks':
        return Response.json({ keys: [{ ...pair.publicKey.export({ format: 'jwk' }), kid: 'test' }] })
      case issuer + '/token': {
        const form = new URLSearchParams(String(init.body))
        assert.equal(new Headers(init.headers).get('authorization'), 'Basic ' + btoa('test:test%2Donly'))
        assert.equal(form.get('redirect_uri'), origin + '/auth/callback')
        assert.equal(form.get('code'), 'code')
        assert.equal(createHash('sha256').update(form.get('code_verifier')!).digest('base64url'), challenge)
        const message = encode({ kid: 'test', alg: signedWith }) + '.' + encode(claims)
        const signature = sign(signedWith === 'RS256' ? 'sha256' : null, Buffer.from(message + (signatureValid ? '' : 'invalid')), pair.privateKey)
        return Response.json({
          access_token: 'unused', token_type: 'Bearer', id_token: message + '.' + signature.toString('base64url'),
        })
      }
      default: throw new Error('Unexpected request')
    }
  })

  async function request(path: string, cookie = '', method = 'GET', body?: unknown, from = origin) {
    return app.request(origin + path, {
      method, headers: { Origin: from, Cookie: cookie, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }, env)
  }
  async function begin(sub: string, overrides: Record<string, unknown> = {}, signed = true) {
    const start = await request('/auth/login')
    const url = new URL(start.headers.get('location')!)
    assert.equal(url.origin + url.pathname, issuer + '/authorize')
    const params = url.searchParams
    assert.equal(params.get('code_challenge_method'), 'S256')
    assert.equal(params.get('redirect_uri'), origin + '/auth/callback')
    assert.equal(params.get('response_type'), 'code')
    assert.ok(params.get('state') && params.get('nonce'))
    challenge = params.get('code_challenge')!
    const now = Math.floor(Date.now() / 1000)
    signatureValid = signed
    claims = { iss: issuer, sub, name: 'Same name', nonce: params.get('nonce'), aud: 'test',
      iat: now, exp: now + 300, ...overrides }
    return { path: '/auth/callback?code=code&state=' + params.get('state'),
      token: start.headers.get('set-cookie')!.split(';')[0] }
  }

  async function login(sub: string) {
    const { path, token } = await begin(sub)
    const finish = await request(path, token)
    assert.equal(finish.headers.get('location'), '/')
    const cookie = finish.headers.getSetCookie().find(value => value.startsWith('__Host-crosscut='))!
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /Secure/)
    assert.match(cookie, /SameSite=Lax/i)
    return cookie.split(';')[0]
  }
  return { db, env, begin, login, request }
}

const board = { id: 'A', name: 'Rail', material: 'Ash', kind: 'board', length: 22.25, width: 2,
  thickness: 0.75, orientation: 'xyz', x: -2.5, y: 0, z: 1 }
const design = { title: 'Tray', unit: 'in', parts: [board] }

test('limits run before discovery and database access, and check the signed-in owner separately', async t=>{
  const {env,request,login,db}=setup(t)
  const cookie=await login('owner')
  const deny:RateLimit={limit:async()=>({success:false})}
  env.AUTH_LIMIT=deny
  env.READ_LIMIT=deny
  for(const path of ['/auth/login','/auth/callback','/api/session','/api/public','/api/public/cubby-bench']){
    const result=await request(path)
    assert.equal(result.status,429)
    assert.equal(result.headers.get('Retry-After'),'60')
  }
  assert.equal(db.prepare('SELECT count(*) n FROM sign_ins').get()?.n,0)
  const keys:string[]=[]
  env.WRITE_LIMIT={limit:async ({key})=>{keys.push(key);return {success:key.startsWith('ip:')}}}
  assert.equal((await request('/api/projects',cookie,'POST',{design})).status,429)
  assert.deepEqual(keys.map(k=>k.split(':')[0]),['ip','owner'])
  assert.equal(db.prepare('SELECT count(*) n FROM revisions').get()?.n,0)
})

test('storage caps reject atomically, keep reads and deletion available, and isolate owners',async t=>{
  const {request,login,db}=setup(t)
  const a=await login('one'), b=await login('two')
  const create=(cookie:string)=>request('/api/projects',cookie,'POST',{design})
  const doc=await (await create(a)).json() as Project
  const path='/api/projects/'+doc.id
  const usage=()=>db.prepare('SELECT * FROM owner_usage').get()!
  const original=usage()
  assert.equal(original.saves,1)
  for(const [column,limit] of [['projects',100],['saves',2000],['bytes',26214400]] as const){
    const set=db.prepare('UPDATE owner_usage SET '+column+'=?')
    set.run(limit)
    const blocked=column==='projects'?await create(a):await request(path,a,'PUT',{revision:1,design})
    assert.equal(blocked.status,422)
    assert.match(await blocked.text(),/storage limit/)
    assert.equal(usage()[column],limit)
    assert.equal((await request(path,a)).status,200)
    assert.equal(db.prepare('SELECT count(*) n FROM revisions').get()?.n,1)
    set.run(original[column])
  }
  db.prepare('UPDATE owner_usage SET projects=100').run()
  assert.equal((await create(b)).status,201)
  assert.equal((await request(path,a,'DELETE',{revision:1})).status,200)
  const after=db.prepare('SELECT * FROM owner_usage WHERE owner_id=?').get(original.owner_id)!
  assert.equal(after.projects,99)
  assert.equal(after.bytes,0)
  assert.equal(after.saves,0)
  assert.equal((await create(a)).status,201)
})

test('sign-in binds a one-time attempt to the browser and verifies the ID token', async t => {
  const { begin, request, db } = setup(t)
  const { path, token } = await begin('alex')
  const failed = async (path: string, cookie: string) => {
    const response = await request(path, cookie)
    assert.equal(response.headers.get('location'), '/?auth=error')
    assert.doesNotMatch(response.headers.get('set-cookie') ?? '', /__Host-crosscut=/)
  }
  await failed(path, '')
  await failed(path + 'wrong', token)
  assert.equal((await request(path, token)).headers.get('location'), '/')
  await failed(path, token)
  for (const overrides of [{ aud: 'other' }, { iss: 'wrong' }, { sub: '' }, { nonce: 'wrong' }, { exp: 1 }]) {
    const attempt = await begin('other', overrides)
    await failed(attempt.path, attempt.token)
  }
  const unsigned = await begin('third', {}, false)
  await failed(unsigned.path, unsigned.token)
  const expired = await begin('expired')
  db.exec('UPDATE sign_ins SET expires_at = 0')
  await failed(expired.path, expired.token)
  assert.equal(db.prepare('SELECT count(*) AS n FROM users').get()?.n, 1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get()?.n, 1)
})

test('XAuth delegated or overlong subjects cannot enroll or open website sessions', async t => {
  const { begin, request, db } = setup(t)
  for (const subject of ['reviewer_' + 'a'.repeat(32), 'reviewer_', 'reviewer_invalid', 'x'.repeat(256)]) {
    const { path, token } = await begin(subject)
    const result = await request(path, token)
    assert.equal(result.headers.get('location'), '/?auth=error')
    assert.ok(!result.headers.getSetCookie().some(value => value.startsWith('__Host-crosscut=')))
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM users').get()?.n, 0)
  assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get()?.n, 0)
})

test('existing sessions require a website subject from the current issuer', async t => {
  const { login, request, db } = setup(t)
  const cookie = await login('reviewer-person'.padEnd(255, 'x'))
  const session = async () => (await request('/api/session', cookie)).json()
  const id = db.prepare('SELECT id FROM users').get()!.id
  assert.deepEqual(await session(), { user: { id, name: 'Same name' }, signIn: true })
  for (const [provider, subject] of [
    [issuer, 'reviewer_' + 'b'.repeat(32)], [issuer, 'reviewer_other'],
    [issuer, 'x'.repeat(256)], ['https://other.example', 'owner'],
  ]) {
    db.prepare('UPDATE users SET issuer = ?, subject = ?').run(provider, subject)
    assert.deepEqual(await session(), { user: null, signIn: true })
    assert.equal((await request('/api/projects', cookie)).status, 401)
    assert.equal((await request('/api/projects', cookie, 'POST', { design })).status, 401)
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM revisions').get()?.n, 0)
})

test('the ID token algorithm is configurable, asymmetric only and enforced', async t => {
  assert.equal(idTokenAlgorithm(), 'EdDSA')
  assert.equal(idTokenAlgorithm(''), 'EdDSA')
  assert.equal(idTokenAlgorithm('RS256'), 'RS256')
  for (const value of ['none', 'HS256', 'HS512', 'rs256', 'EdDSA ']) assert.throws(() => idTokenAlgorithm(value))
  await t.test('accepts the configured algorithm', async t => {
    assert.match(await setup(t, 'RS256').login('alex'), /__Host-crosscut=/)
  })
  for (const [configured, signed] of [['RS256', 'EdDSA'], [undefined, 'RS256']])
    await t.test('rejects ' + signed + ' when ' + (configured ?? 'the default') + ' is configured', async t => {
      const { begin, request, db } = setup(t, configured, signed)
      const { path, token } = await begin('alex')
      assert.equal((await request(path, token)).headers.get('location'), '/?auth=error')
      assert.equal(db.prepare('SELECT count(*) AS n FROM sessions').get()?.n, 0)
    })
  await t.test('refuses an unsafe setting before contacting the provider', async t => {
    const { request, db } = setup(t, 'none')
    const response = await request('/auth/login')
    assert.doesNotMatch(response.headers.get('location') ?? '', /identity\.example/)
    assert.equal(db.prepare('SELECT count(*) AS n FROM sign_ins').get()?.n, 0)
  })
})

test('only the owner can read earlier revisions, and restoring one is a checked save', async t => {
  const { request, login } = setup(t)
  const alice = await login('alice'), bob = await login('bob')
  const { id } = await (await request('/api/projects', alice, 'POST', { design })).json() as Project
  const url = '/api/projects/' + id
  for (let revision = 1; revision < 55; revision++)
    assert.equal((await request(url, alice, 'PUT', { revision, design: { ...design, title: 'Tray ' + (revision + 1) } })).status, 200)
  type Page = { revisions: { revision: number; title: string; updatedAt: string }[]; more: boolean }
  const page = async (query = '') => await (await request(url + '/revisions' + query, alice)).json() as Page
  const latest = await page()
  assert.equal(latest.revisions.length, 50)
  assert.equal(latest.more, true)
  assert.deepEqual([latest.revisions[0].revision, latest.revisions[0].title], [55, 'Tray 55'])
  const rest = await page('?before=' + latest.revisions.at(-1)!.revision)
  assert.deepEqual(rest.revisions.map(r => r.revision), [5, 4, 3, 2, 1])
  assert.equal(rest.more, false)
  const first = await (await request(url + '/revisions/1', alice)).json() as Project
  assert.deepEqual([first.revision, first.design], [1, design])
  for (const path of ['/revisions', '/revisions?before=3', '/revisions/1']) {
    assert.equal((await request(url + path)).status, 401)
    assert.equal((await request(url + path, bob)).status, 404)
  }
  for (const path of ['/revisions/0', '/revisions/x', '/revisions/99']) assert.equal((await request(url + path, alice)).status, 404)
  assert.equal((await request(url + '/revisions?before=x', alice)).status, 400)
  assert.equal((await request(url, alice, 'PUT', { revision: 54, design: first.design })).status, 409)
  assert.equal((await request(url, alice, 'PUT', { revision: 55, design: first.design })).status, 200)
  assert.deepEqual((await (await request(url + '/revisions/56', alice)).json() as Project).design, design)
  assert.equal((await request(url + '/visibility', alice, 'PUT', { revision: 56, public: true })).status, 200)
  for (const path of ['/revisions', '/revisions/1']) for (const cookie of [alice, bob])
    assert.equal((await request(url + path, cookie)).status, 404)
})

test('sessions are private, expire, and can be revoked by the app', async t => {
  const { db, request, login, env } = setup(t)
  const session = async (cookie = '') => (await request('/api/session', cookie)).json() as Promise<{user:{id:string;name:string} | null}>
  assert.deepEqual(await session(), { user: null, signIn: true })
  const preview = 'https://preview.example'
  assert.deepEqual(await (await app.request(preview + '/api/session', {}, env)).json(),
    { user: null, signIn: false })
  assert.equal((await app.request(preview + '/auth/login', {}, env)).status, 403)
  assert.equal((await request('/api/projects')).status, 401)
  assert.equal((await request('/api/projects', '', 'POST', { design })).status, 401)
  const first = await login('owner')
  const user = (await session(first)).user
  assert.ok(user?.id)
  assert.equal(user.name, 'Same name')
  assert.equal((await request('/auth/logout', first, 'POST', undefined, 'https://other.example')).status, 403)
  assert.deepEqual((await session(first)).user, user)
  assert.equal((await request('/auth/logout', first, 'POST')).status, 200)
  assert.deepEqual(await session(first), { user: null, signIn: true })
  const next = await login('owner')
  assert.deepEqual((await session(next)).user, user)
  db.exec('UPDATE sessions SET expires_at = 0')
  assert.deepEqual(await session(next), { user: null, signIn: true })
  const last = await login('owner')
  env.SESSION_SECRET = crypto.randomUUID()
  assert.deepEqual(await session(last), { user: null, signIn: true })
})

test('only the owner can list, reopen, update and copy a design across sessions', async t => {
  const { request, login, db } = setup(t)
  const alice = await login('alice')
  const bob = await login('bob')
  const path = '/api/projects'
  const created = await request(path, alice, 'POST', { design })
  assert.equal(created.status, 201)
  const project = await created.json() as Project
  const url = path + '/' + project.id
  assert.equal(project.revision, 1)
  assert.deepEqual(project.design, design)
  const edited = { ...design, title: 'Tray 2', unit: 'mm' }
  const update = { design: edited, revision: 1 }
  assert.deepEqual(await (await request(path, bob)).json(), { projects: [] })
  assert.equal((await request(url, bob)).status, 404)
  assert.equal((await request(url, bob, 'PUT', update)).status, 404)
  assert.equal((await request(url, alice, 'PUT', update, 'https://other.example')).status, 403)
  const second = await request(url, alice, 'PUT', update)
  assert.equal(second.status, 200)
  assert.equal((await request(url, alice, 'PUT', update)).status, 409)
  const aliceAgain = await login('alice')
  const reopened = await request(url, aliceAgain)
  assert.match(reopened.headers.get('cache-control')!, /no-store/)
  const current = await reopened.json() as Project
  assert.equal(current.revision, 2)
  assert.deepEqual(current.design, edited)
  assert.deepEqual(await (await request(path, aliceAgain)).json(), { projects: [
    { id: project.id, title: edited.title, revision: 2, updatedAt: current.updatedAt },
  ] })
  const copy = await (await request(path, aliceAgain, 'POST', { design: edited })).json() as Project
  assert.notEqual(copy.id, project.id)
  assert.equal(copy.revision, 1)
  assert.deepEqual(copy.design, edited)
  const original = db.prepare('SELECT document FROM revisions WHERE id = ? AND revision = 1').get(project.id)
  assert.deepEqual(JSON.parse(String(original?.document)), design)
})

test('invalid measurements, IDs and placement cannot replace the last valid drawing', async t => {
  const { request, login } = setup(t)
  const cookie = await login('owner')
  const link = (target: string) => ({ target, from: 0, to: 0, offset: 0 })
  const second = { ...board, id: 'B', anchors: { x: link('A') } }
  const linked = { ...design, parts: [board, second] }
  const first = await request('/api/projects', cookie, 'POST', { design: linked })
  const path = '/api/projects/' + (await first.json() as Project).id
  for (const parts of [
    [board, board], [{ ...board, length: 0 }], [{ ...board, thickness: -1 }], [second],
    [board, { ...second, x: 100 }], [{ ...board, anchors: { z: link('B') } }, second],
  ]) {
    const response = await request(path, cookie, 'PUT', { revision: 1, design: { ...design, parts } })
    assert.equal(response.status, 400)
  }
  assert.deepEqual((await (await request(path, cookie)).json() as Project).design, linked)
})
test('gallery uses the latest revision, preserves hardware during unit changes and guards deletion', async t => {
  const { request, login, db, env } = setup(t)
  const alice = await login('alice')
  const bob = await login('bob')
  const path = '/api/projects'
  const gallery = async (cookie: string) =>
    (await request(path + '?drawings=1', cookie)).json() as Promise<{ projects: Project[]; more: boolean }>
  const parts = [board, { ...board, id: 'B', kind: 'hardware', width: 0.1875, thickness: 0.1875, gauge: 0.09375, hardware: 'screw' }]
  const created = await (await request(path, alice, 'POST', { design: { ...design, parts } })).json() as Project
  const url = path + '/' + created.id
  const edited = { ...design, title: 'Renamed', unit: 'mm', parts }
  const changed = await request(url, alice, 'PUT', { design: edited, revision: 1 })
  assert.equal(changed.status, 200)
  assert.deepEqual(await gallery(bob), { projects: [], more: false })
  assert.deepEqual(await gallery(alice), { projects: [await changed.json()], more: false })
  assert.deepEqual((await gallery(alice)).projects[0].design, edited)
  for (const override of [{ hardware: 'other' }, { gauge: -1 }, { gauge: 0 }]) {
    const invalid = { ...edited, parts: [{ ...parts[1], ...override }] }
    assert.equal((await request(url, alice, 'PUT', { design: invalid, revision: 2 })).status, 400)
  }
  const otherTab = await app.request(origin + path, { headers: { Cookie: alice, 'X-Crosscut-Owner': 'other' } }, env)
  assert.equal(otherTab.status, 403)
  assert.equal((await request(url, alice, 'DELETE', { revision: 1 })).status, 409)
  assert.equal((await request(url, alice, 'DELETE', { revision: 2 }, 'https://other.example')).status, 403)
  assert.equal((await request(url, bob, 'DELETE', { revision: 2 })).status, 404)
  assert.equal((await request(url, alice, 'DELETE')).status, 400)
  assert.equal((await request(url, alice, 'DELETE', { revision: 2 })).status, 200)
  assert.equal((await request(url, alice)).status, 404)
  assert.deepEqual(await gallery(alice), { projects: [], more: false })
  assert.equal(db.prepare('SELECT count(*) AS n FROM revisions').get()?.n, 0)
})
test('only ordered valid rotation steps can be saved in the private document', async t=>{
  const {request,login}=setup(t)
  const user=await login('owner')
  const path='/api/projects'
  const rotated={...design,parts:[{...board,rotation:['y','-x','z','x']}]}
  const created=await request(path,user,'POST',{design:rotated})
  assert.equal(created.status,201)
  const url=path+'/'+(await created.json() as Project).id
  for (const rotation of [['bad'],null,'x',[1],Array(257).fill('x')]) {
    const changed={...design,parts:[{...board,rotation}]}
    assert.equal((await request(url,user,'PUT',{design:changed,revision:1})).status,400)
  }
  assert.deepEqual((await (await request(url,user)).json() as Project).design,rotated)
})

test('only an owner can publish the current revision; the public design is immutable and revocable',async t=>{
  const {login,request}=setup(t)
  const alice=await login('alice'), bob=await login('bob')
  const doc=await (await request('/api/projects',alice,'POST',{design})).json() as Project
  const path='/api/projects/'+doc.id, pub='/api/public/'+doc.id
  const toggle=(token:string,isPublic:boolean,revision=2)=>request(path+'/visibility',token,'PUT',{revision,public:isPublic})
  const like=(token:string,hearted=true)=>request(path+'/heart',token,'PUT',{hearted})
  const gallery=async (cookie='')=>(await (await request('/api/public',cookie)).json() as {projects:Project[]}).projects
  assert.equal((await gallery()).length,1)
  assert.equal((await request(pub)).status,404)
  assert.equal((await like(bob)).status,404)
  assert.equal((await request(path,alice,'PUT',{revision:1,design:{...design,title:'Latest'}})).status,200)
  assert.equal((await toggle(alice,true,1)).status,409)
  assert.equal((await toggle(bob,true)).status,409)
  assert.equal((await toggle('',true)).status,401)
  assert.equal((await toggle(alice,true)).status,200)
  assert.equal((await gallery()).length,2)
  const exposed=await (await request(pub)).json() as Record<string,unknown>
  assert.equal(exposed.mine,false)
  assert.equal(exposed.title,'Latest')
  assert.deepEqual(Object.keys(exposed).sort(),['design','hearted','hearts','id','mine','public','revision','title','updatedAt'])
  assert.equal((await gallery(alice)).find(p=>p.id===doc.id)?.revision,2)
  assert.equal((await (await request(pub,alice)).json() as {mine:boolean}).mine,true)
  assert.equal((await request(path,alice)).status,404)
  assert.deepEqual(await (await request('/api/projects?drawings=1',alice)).json(),{projects:[],more:false})
  assert.equal((await request(path,alice,'PUT',{revision:2,design})).status,409)
  assert.equal((await request(path,alice,'DELETE',{revision:2})).status,409)
  assert.equal((await like('')).status,401)
  for(const token of [bob,bob]) assert.deepEqual(await (await like(token)).json(),{hearts:1,hearted:true})
  assert.deepEqual(await (await like(alice)).json(),{hearts:2,hearted:true})
  assert.deepEqual(await (await like(bob,false)).json(),{hearts:1,hearted:false})
  assert.equal((await toggle(bob,false)).status,409)
  assert.equal((await toggle(alice,false)).status,200)
  assert.equal((await gallery()).length,1)
  assert.equal((await request(pub)).status,404)
  assert.equal((await request(path,bob)).status,404)
  assert.equal((await request(path,alice)).status,200)
  assert.equal((await toggle(alice,true)).status,200)
  assert.equal((await (await request(pub)).json() as {hearts:number}).hearts,0)
})

test('inventory is validated and isolated with the private revision', async t=>{
  const {login,request}=setup(t)
  const owner=await login('planner')
  const other=await login('viewer')
  const blank={id:'S1',material:'Ash',grain:'length',length:48,width:2,thickness:.75,source:'offcut',order:['A']}
  const stock={kerf:.125,trim:.25,boards:[blank]}
  const post=(s:unknown)=>request('/api/projects',owner,'POST',{design:{...design,stock:s}})
  const result=await post(stock)
  assert.equal(result.status,201)
  const {id}=await result.json() as Project
  const url='/api/projects/'+id
  assert.equal((await request(url,other)).status,404)
  const doc=await (await request(url,owner)).json() as {design:{stock:unknown}}
  assert.deepEqual(doc.design.stock,stock)
  for(const s of [{...stock,kerf:-1},{...stock,trim:25},{...stock,boards:[blank,blank]}]){
    assert.equal((await post(s)).status,400)
  }
})
