const path = require('path')
require('dotenv').config({ path: path.resolve(__dirname, '.env') })
const express = require('express')
const cors = require('cors')
const { getPool } = require('./db')

const app = express()
app.use(cors())
app.use(express.json())

// 路由挂载
app.use('/api/auth', require('./routes/auth'))
app.use('/api/ships', require('./routes/ships'))
app.use('/api/ports', require('./routes/ports'))
app.use('/api/containers', require('./routes/containers'))
app.use('/api/voyages', require('./routes/voyages'))
app.use('/api/logistics', require('./routes/logistics'))
app.use('/api/users', require('./routes/users'))
app.use('/api/dashboard', require('./routes/dashboard'))
app.use('/api/ai', require('./routes/ai'))

// 全局错误处理
app.use((err, _req, res, _next) => {
  console.error('[Server Error]', err)
  res.status(500).json({ code: 500, message: '服务器内部错误', detail: err.message })
})

const PORT = process.env.SERVER_PORT || 8080

async function start() {
  try {
    await getPool()
    console.log('[Server] cwd=', process.cwd())
    app.listen(PORT, () => {
      console.log(`[Server] 后端已启动: http://localhost:${PORT}`)
    })
  } catch (err) {
    console.error('[Server] 启动失败，请检查数据库连接配置 (.env)：', err.message)
    process.exit(1)
  }
}

start()
