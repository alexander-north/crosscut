import { Hono } from 'hono'
import server from './server'
const app=new Hono()
app.get('/api/health', c=>c.json({ready:true}))
app.route('/',server)
export default app
