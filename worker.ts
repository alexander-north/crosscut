import { Hono } from 'hono'
const app=new Hono()
app.get('/api/health', c=>c.json({ready:true}))
app.get('/api/session', c=>c.json({user:null}))
export default app
