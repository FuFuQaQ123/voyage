const express = require('express')
const router = express.Router()
const fs = require('fs').promises
const path = require('path')

const STORAGE_FILE = path.resolve(__dirname, '../data/ai-sessions.json')
const DEFAULT_SESSIONS = [
  {
    id: 1,
    title: '航次装载率分析',
    date: '2024-05-08',
    messages: [
      {
        id: 1,
        role: 'assistant',
        content: '欢迎使用 AI 物流智能分析助手。您可以询问装载率、航线趋势、港口停留、集装箱使用情况等问题。'
      }
    ]
  },
  { id: 2, title: '集装箱周转分析', date: '2024-05-06', messages: [] },
  { id: 3, title: '港口停留时间查询', date: '2024-05-03', messages: [] }
]

async function loadAISessions() {
  try {
    const raw = await fs.readFile(STORAGE_FILE, 'utf-8')
    const data = JSON.parse(raw)
    if (Array.isArray(data)) {
      return data
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('[AI] 加载会话数据失败：', err.message)
    }
  }
  await saveAISessions(DEFAULT_SESSIONS)
  return DEFAULT_SESSIONS
}

async function saveAISessions(sessions) {
  try {
    await fs.mkdir(path.dirname(STORAGE_FILE), { recursive: true })
    await fs.writeFile(STORAGE_FILE, JSON.stringify(sessions, null, 2), 'utf-8')
  } catch (err) {
    console.error('[AI] 保存会话数据失败：', err.message)
    throw err
  }
}

function findSessionById(sessions, id) {
  return sessions.find((item) => item.id === id)
}

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY
const DEEPSEEK_API_URL = process.env.DEEPSEEK_API_URL || 'https://api.deepseek.com/v1/chat/completions'
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat'

// 调试：启动时打印 DeepSeek 配置（掩码 key）
try {
  const maskedKey = DEEPSEEK_API_KEY ? (DEEPSEEK_API_KEY.slice(0, 6) + '...') : null
  console.log('[AI] DeepSeek config ->', { DEEPSEEK_API_URL, DEEPSEEK_MODEL, DEEPSEEK_API_KEY: maskedKey })
} catch (e) {
  console.log('[AI] DeepSeek config read error', e && e.message)
}

function buildMessages(question) {
  return [
    {
      role: 'system',
      content: '你是一个专注于集装箱物流和航运数据分析的智能助手。回答时请结合航运术语，并提供清晰的分析结论。'
    },
    {
      role: 'user',
      content: question
    }
  ]
}

async function streamDeepSeekResponse(question, clientRes) {
  const body = JSON.stringify({
    model: DEEPSEEK_MODEL,
    messages: buildMessages(question),
    temperature: 0.2,
    max_tokens: 1000,
    stream: true
  })

  const apiRes = await fetch(DEEPSEEK_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${DEEPSEEK_API_KEY}`
    },
    body,
    duplex: 'half'
  })

  if (!apiRes.ok) {
    const errorText = await apiRes.text()
    clientRes.status(502).json({ code: 502, message: 'DeepSeek API 调用失败', detail: errorText })
    return
  }

  clientRes.setHeader('Content-Type', 'text/plain; charset=utf-8')
  clientRes.setHeader('Cache-Control', 'no-cache')
  clientRes.setHeader('Connection', 'keep-alive')
  clientRes.flushHeaders()

  const reader = apiRes.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split(/\n\n/)
      buffer = parts.pop()

      for (const part of parts) {
        const line = part.trim()
        if (!line) continue

        if (line === 'data: [DONE]') {
          clientRes.write(JSON.stringify({ done: true }) + '\n')
          clientRes.end()
          return
        }

        const messageText = line.startsWith('data:') ? line.slice(5).trim() : line
        if (!messageText) continue

        let payload
        try {
          payload = JSON.parse(messageText)
        } catch (err) {
          clientRes.write(JSON.stringify({ delta: messageText }) + '\n')
          continue
        }

        const delta = payload.choices?.[0]?.delta?.content || payload.choices?.[0]?.message?.content
        if (delta) {
          clientRes.write(JSON.stringify({ delta }) + '\n')
        }
      }
    }

    if (buffer.trim()) {
      try {
        const payload = JSON.parse(buffer.trim().replace(/^data:\s*/, ''))
        const delta = payload.choices?.[0]?.delta?.content || payload.choices?.[0]?.message?.content
        if (delta) {
          clientRes.write(JSON.stringify({ delta }) + '\n')
        }
      } catch (err) {
        clientRes.write(JSON.stringify({ delta: buffer.trim() }) + '\n')
      }
    }
  } catch (err) {
    console.error('[AI Stream Error]', err)
    clientRes.write(JSON.stringify({ error: 'AI 流式返回异常' }) + '\n')
  } finally {
    clientRes.end()
  }
}

async function fetchDeepSeekAnswer(question) {
  const response = await fetch(DEEPSEEK_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${DEEPSEEK_API_KEY}`
    },
    body: JSON.stringify({
      model: DEEPSEEK_MODEL,
      messages: buildMessages(question),
      temperature: 0.2,
      max_tokens: 1000,
      stream: false
    })
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`DeepSeek API 调用失败: ${errorText}`)
  }

  const result = await response.json()
  const content = result.choices?.[0]?.message?.content || result.choices?.[0]?.delta?.content
  if (!content) {
    throw new Error('DeepSeek API 未返回有效回答')
  }
  return content
}

router.post('/chat', async (req, res, next) => {
  try {
    // 每次请求都打印 key 是否存在（不泄露完整 key）和提问内容，便于调试
    const keyPresent = !!DEEPSEEK_API_KEY
    console.log('[AI] /chat request, DEEPSEEK_API_KEY set:', keyPresent)
    console.log('[AI] question:', typeof req.body.question === 'string' ? (req.body.question.slice(0, 200)) : Object.keys(req.body || {}))
    if (!DEEPSEEK_API_KEY) {
      return res.status(500).json({ code: 500, message: 'DeepSeek API Key 未配置，请在 server/.env 中设置 DEEPSEEK_API_KEY' })
    }

    const { question } = req.body
    if (!question || typeof question !== 'string') {
      return res.status(400).json({ code: 400, message: 'question 字段不能为空' })
    }

    const shouldStream = req.query.stream === 'true' || req.headers['accept']?.includes('text/event-stream')
    if (shouldStream) {
      return streamDeepSeekResponse(question, res)
    }

    const answer = await fetchDeepSeekAnswer(question)
    res.json({ code: 0, data: { answer } })
  } catch (err) {
    next(err)
  }
})

router.get('/sessions', async (req, res, next) => {
  try {
    const sessions = await loadAISessions()
    res.json({ code: 0, data: sessions })
  } catch (err) {
    next(err)
  }
})

router.get('/sessions/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const sessions = await loadAISessions()
    const session = findSessionById(sessions, id)
    if (!session) {
      return res.status(404).json({ code: 404, message: '会话不存在' })
    }
    res.json({ code: 0, data: session })
  } catch (err) {
    next(err)
  }
})

router.post('/sessions', async (req, res, next) => {
  try {
    const { title } = req.body
    const sessions = await loadAISessions()
    const nextId = sessions.length ? Math.max(...sessions.map((item) => item.id)) + 1 : 1
    const newSession = {
      id: nextId,
      title: title || `新会话 ${nextId}`,
      date: new Date().toISOString().slice(0, 10),
      messages: []
    }
    sessions.unshift(newSession)
    await saveAISessions(sessions)
    res.json({ code: 0, data: newSession })
  } catch (err) {
    next(err)
  }
})

router.put('/sessions/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const update = req.body
    const sessions = await loadAISessions()
    const index = sessions.findIndex((item) => item.id === id)
    if (index === -1) {
      return res.status(404).json({ code: 404, message: '会话不存在' })
    }
    sessions[index] = { ...sessions[index], ...update }
    await saveAISessions(sessions)
    res.json({ code: 0, data: sessions[index] })
  } catch (err) {
    next(err)
  }
})

router.delete('/sessions/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id)
    const sessions = await loadAISessions()
    const filtered = sessions.filter((item) => item.id !== id)
    if (filtered.length === sessions.length) {
      return res.status(404).json({ code: 404, message: '会话不存在' })
    }
    await saveAISessions(filtered)
    res.json({ code: 0, message: '会话已删除' })
  } catch (err) {
    next(err)
  }
})

module.exports = router
