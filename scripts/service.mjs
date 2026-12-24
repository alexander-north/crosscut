// Local operator helper. Never pass the service pack to the build or the client.
import { readFileSync, writeFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { spawnSync } from 'node:child_process'
const e=parseEnv(readFileSync(process.env.CROSSCUT_PACK || '../.local/crosscut.env','utf8'))
const mode=process.argv[2]
if(e.PROJECT!=='crosscut'||e.WORKER_NAME!=='crosscut'||!e.D1_DATABASE_ID||!e.CLOUDFLARE_API_TOKEN||!e.CLOUDFLARE_ACCOUNT_ID)throw Error('Incomplete service configuration')
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'))
config.name=e.WORKER_NAME
config.d1_databases[0].database_id=e.D1_DATABASE_ID
config.vars={APP_ORIGIN:e.APP_ORIGIN,ISSUER:e.ISSUER,CLIENT_ID:e.CLIENT_ID,...(e.ID_TOKEN_ALG&&{ID_TOKEN_ALG:e.ID_TOKEN_ALG})}
const file='.env.worker.json'
writeFileSync(file,JSON.stringify(config))
const commands={migrate:['d1','migrations','apply','crosscut','--remote'],deploy:['deploy'],secrets:['secret','bulk']}
if(!Object.hasOwn(commands,mode))throw Error('Specify migrate, deploy or secrets')
const secrets={SESSION_SECRET:e.SESSION_SECRET,CLIENT_SECRET:e.CLIENT_SECRET}
if(!secrets.CLIENT_SECRET||!secrets.SESSION_SECRET)throw Error('Secrets missing')
const r=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js',...commands[mode],'--config',file],{
  env:{...process.env,CLOUDFLARE_API_TOKEN:e.CLOUDFLARE_API_TOKEN,CLOUDFLARE_ACCOUNT_ID:e.CLOUDFLARE_ACCOUNT_ID,WRANGLER_SEND_METRICS:'false'},
  input:mode==='secrets'?JSON.stringify(secrets):undefined,stdio:['pipe','inherit','inherit']
})
process.exitCode=r.status??1
