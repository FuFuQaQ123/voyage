<!--
  ╔══════════════════════════════════════════════════════════════════╗
  ║  【A同学接入点】AI智能分析模块                                      ║
  ║  此文件由 B 同学搭建框架，A 同学在此基础上实现具体功能               ║
  ║                                                                  ║
  ║  A同学需实现：                                                    ║
  ║    1. 问答输入框与消息发送逻辑                                      ║
  ║    2. 调用后端 AI 接口（POST /api/ai/chat）                        ║
  ║    3. 流式响应的渲染（支持 SSE 或 WebSocket）                      ║
  ║    4. 历史会话管理（侧边栏列表）                                    ║
  ║    5. 分析结果的图表联动展示                                        ║
  ║                                                                  ║
  ║  后端接口挂载点：                                                  ║
  ║    POST /api/ai/chat           - 发起问答（支持流式）               ║
  ║    GET  /api/ai/sessions       - 获取历史会话列表                   ║
  ║    GET  /api/ai/sessions/:id   - 获取会话详情                      ║
  ║    DELETE /api/ai/sessions/:id - 删除会话                          ║
  ╚══════════════════════════════════════════════════════════════════╝
-->
<template>
  <div class="ai-page">
    <div class="page-header">
      <h2 class="page-title"><el-icon><MagicStick /></el-icon> AI 智能分析</h2>
      <el-tag type="primary" effect="plain">由 A同学 接入实现</el-tag>
    </div>

    <div class="ai-layout">
      <!-- 左侧：历史会话列表 -->
      <div class="session-panel">
        <div class="session-header">
          <span>历史会话</span>
          <el-button type="primary" link size="small" :icon="Plus" @click="newSession">新建</el-button>
        </div>
        <div class="session-list">
          <div
            v-for="session in sessions"
            :key="session.id"
            class="session-item"
            :class="{ active: activeSessionId === session.id }"
            @click="activeSessionId = session.id"
          >
            <el-icon><ChatDotRound /></el-icon>
            <div class="session-info">
              <div class="session-title">{{ session.title }}</div>
              <div class="session-date">{{ session.date }}</div>
            </div>
            <el-button
              class="delete-btn"
              type="danger"
              size="small"
              :icon="Delete"
              @click.stop="deleteSession(session.id)"
              title="删除会话"
              circle
            />
          </div>
        </div>
      </div>

      <!-- 中间：对话区域 -->
      <div class="chat-panel">
        <div class="chat-panel-header">
          <div>
            <div class="chat-panel-title">{{ currentSession?.title || '新会话' }}</div>
            <div class="chat-panel-subtitle">{{ currentSession?.messages?.length ? `${currentSession.messages.length} 条消息` : '当前会话暂无消息，开始提问吧' }}</div>
          </div>
        </div>

        <div class="chat-welcome" v-if="!activeSessionMessages.length">
          <div class="welcome-card">
            <div class="welcome-icon">🤖</div>
            <h3>AI 物流智能分析助手</h3>
            <p>我可以帮您分析集装箱物流数据，回答航运相关问题，生成统计分析报告</p>
            <div class="quick-prompts">
              <div class="prompt-card" v-for="p in quickPrompts" :key="p" @click="fillPrompt(p)">
                {{ p }}
              </div>
            </div>
          </div>
        </div>

        <div class="chat-history" v-if="activeSessionMessages.length" ref="chatHistoryRef">
          <div v-for="m in activeSessionMessages" :key="m.id" class="chat-item" :class="m.role">
            <div class="chat-bubble">
              <div class="chat-role">{{ m.role === 'user' ? '我' : 'AI' }}</div>
              <div class="chat-text" v-html="formatMessage(m.content)"></div>
              <div v-if="m.streaming" class="typing-dots">正在输入...</div>
            </div>
          </div>
        </div>

        <div class="chat-input-area">
          <el-input
            v-model="inputText"
            type="textarea"
            :rows="3"
            placeholder="输入您的问题，例如：分析近三个月航次的装载率变化趋势..."
            resize="none"
            @keydown.ctrl.enter="handleSend"
          />
          <div class="input-actions">
            <el-text type="info" size="small">Ctrl+Enter 发送</el-text>
            <div>
              <el-button type="primary" :icon="Promotion" @click="handleSend" :loading="loading">发送</el-button>
            </div>
          </div>
        </div>
      </div>

      <!-- 右侧：Neo4j 知识图谱 + 推荐问题 -->
      <div class="info-panel">
        <div class="info-header">
          <div>
            <div class="info-title">数据库知识图谱</div>
            <div class="info-subtitle">从图数据库实时加载，可拖拽缩放</div>
          </div>
        </div>

        <!-- 图谱预览区 -->
        <div class="schema-graph">
          <div id="neo4j-preview" class="neo-graph-preview"></div>
          <div class="schema-summary">
            共 11 张物流数据表，支持拖拽/缩放/hover 查看关系
          </div>
          <el-button type="primary" plain size="small" @click="openFullGraph">查看完整图谱</el-button>
        </div>

        <!-- 完整图谱弹窗 -->
        <el-dialog title="数据库知识图谱" v-model="schemaDialogVisible" width="1000px" height="700px" custom-class="schema-dialog">
          <div id="neo4j-full" class="neo-graph-full"></div>
          <template #footer>
            <el-button @click="schemaDialogVisible = false">关闭</el-button>
          </template>
        </el-dialog>

        <!-- 推荐输入（真随机保留） -->
        <div class="recommend-section">
          <div class="recommend-header">推荐输入</div>
          <div class="recommend-list">
            <div class="recommend-item" v-for="item in recommendedQuestions" :key="item" @click="fillPrompt(item)">
              {{ item }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch, onMounted, onUnmounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ChatDotRound, Plus, Promotion, Delete, MagicStick } from '@element-plus/icons-vue'
import neo4j from 'neo4j-driver'
import { Network } from 'vis-network'
import 'vis-network/styles/vis-network.css'

const STORAGE_ACTIVE_SESSION_KEY = 'ai_active_session_id'
const inputText = ref('')
const loading = ref(false)
const schemaDialogVisible = ref(false)
const sessions = ref([])
const activeSessionId = ref(null)

// ====================== 【真随机】推荐问题（保留你要的真随机） ======================
const questionPool = [
  '分析最近一个月各个港口的集装箱吞吐量趋势','展示不同船舶类型的载重分布情况','查询某个船公司的航次数量和准时率',
  '统计当前在运集装箱的状态分布','分析不同港口的平均停泊时长和延误原因','对比不同港口的进出口箱量占比',
  '统计近三个月航次的延误率和主要延误原因','分析不同箱型的月度使用量变化','查询某个集装箱的全流程物流轨迹',
  '生成近一个月物流业务的整体运营报告','分析不同航次的集装箱装载率变化趋势','预测未来一周主要港口的到港量'
]
const recommendedQuestions = ref([])

// 密码学真随机函数
function getCryptoRandomItems(arr, count) {
  const res = [...arr]
  for (let i = res.length-1; i>0; i--) {
    const buf = new Uint32Array(1)
    window.crypto.getRandomValues(buf)
    const j = Math.floor((buf[0]/0xFFFFFFFF) * (i+1))
    [res[i], res[j]] = [res[j], res[i]]
  }
  return res.slice(0, count)
}
// ================================================================================

// ====================== NEO4J 知识图谱核心 ======================
let driver = null
let previewGraph = null
let fullGraph = null
const nodes = ref([])
const edges = ref([])


// 1. 连接 Neo4j（修改为你的数据库信息）
async function initNeo4j() {
  try {
    driver = neo4j.driver(
      'neo4j+s://7647ec74.databases.neo4j.io', // 👈 就是这个
      neo4j.auth.basic('7647ec74', 'UFpIBleIIy24QaM1lpSysc6-WZFRAACTmgQQ2cL3cQQ') // 👈 填你自己设置的密码
    )
    await driver.verifyConnectivity()
    await loadGraphData()
  } catch (e) {
    ElMessage.error('Neo4j 连接失败：'+ e.message)
  }
}

// 2. 从 Neo4j 读取节点+关系
async function loadGraphData() {
  const session = driver.session()
  try {
    const res = await session.run('MATCH (n:Table)-[r:关联]->(m:Table) RETURN n,r,m')
    nodes.value = []
    edges.value = []
    const nodeMap = new Map()

    res.records.forEach(record => {
      const n = record.get('n')
      const r = record.get('r')
      const m = record.get('m')

      if (!nodeMap.has(n.identity.low)) {
        nodeMap.set(n.identity.low, 1)
        nodes.value.push({ id: n.identity.low, label: n.properties.name, title: n.properties.desc })
      }
      if (!nodeMap.has(m.identity.low)) {
        nodeMap.set(m.identity.low, 1)
        nodes.value.push({ id: m.identity.low, label: m.properties.name, title: m.properties.desc })
      }

      edges.value.push({
        from: n.identity.low,
        to: m.identity.low,
        label: r.properties.key || '关联',
        arrows: 'to'
      })
    })
    renderPreviewGraph()
  } finally {
    await session.close()
  }
}

// 3. 渲染小图
function renderPreviewGraph() {
  const container = document.getElementById('neo4j-preview')
  const data = { nodes: nodes.value, edges: edges.value }
  const options = {
    interaction: { zoomView: false, dragView: true },
    nodes: { shape: 'box', font: { size: 12 } },
    edges: { font: { size: 10 } },
    physics: { enabled: true }
  }
  previewGraph = new Network(container, data, options)
}

// 4. 打开完整图谱
function openFullGraph() {
  schemaDialogVisible.value = true
  nextTick(() => {
    const container = document.getElementById('neo4j-full')
    const data = { nodes: nodes.value, edges: edges.value }
    const options = {
      nodes: { shape: 'box', font: { size: 14 }, margin: 10 },
      edges: { font: { size: 12 }, width: 2 },
      physics: { enabled: true, solver: 'forceAtlas2Based' }
    }
    fullGraph = new Network(container, data, options)
  })
}
// ==============================================================

// ====================== 原有业务逻辑（完全不变） ======================
function getStoredActiveSessionId() { try { const r=localStorage.getItem(STORAGE_ACTIVE_SESSION_KEY);return r?Number(r):null }catch{return null} }
function setStoredActiveSessionId(id) { try { localStorage.setItem(STORAGE_ACTIVE_SESSION_KEY,String(id)) }catch{} }

async function loadSessions() {
  try {
    const r=await fetch('/api/ai/sessions')
    const d=await r.json();sessions.value=d.data||[]
    const sid=getStoredActiveSessionId()
    activeSessionId.value = sid&&sessions.value.some(i=>i.id===sid) ? sid : sessions.value[0]?.id||null
  }catch(e){ElMessage.error(e.message||'加载会话失败')}
}

async function createServerSession() {
  const r=await fetch('/api/ai/sessions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'新会话'})})
  const d=await r.json();sessions.value.unshift(d.data);activeSessionId.value=d.data.id;return d.data
}

async function saveSession(s){if(!s||!s.id)return;try{await fetch(`/api/ai/sessions/${s.id}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(s)})}catch{}}

async function deleteSession(id){
  try{await ElMessageBox.confirm('确定删除？','警告',{confirmButtonText:'删除',cancelButtonText:'取消',type:'warning'})
  await fetch(`/api/ai/sessions/${id}`,{method:'DELETE'})
  sessions.value=sessions.value.filter(x=>x.id!==id)
  if(activeSessionId.value===id) activeSessionId.value = sessions.value[0]?.id||null
  ElMessage.success('删除成功')}catch(e){e!=='cancel'&&ElMessage.error('删除失败')}
}

const currentSession = computed(()=>sessions.value.find(i=>i.id===activeSessionId.value))
const activeSessionMessages = computed(()=>currentSession.value?.messages||[])
const chatHistoryRef = ref(null)

watch(activeSessionMessages,async()=>{await nextTick();const c=chatHistoryRef.value;if(c)c.scrollTop=c.scrollHeight},{deep:true})
watch(activeSessionId,v=>v&&setStoredActiveSessionId(v))

function fillPrompt(t){inputText.value=t}
function formatMessage(c){return c?c.replace(/\*/g,'').replace(/\n/g,'<br/>'):''}
async function newSession(){try{await createServerSession();inputText.value='';refreshRecommend()}catch(e){ElMessage.error(e.message||'新建失败')}}

async function handleSend(){
  const q=inputText.value.trim();if(!q){ElMessage.warning('请输入问题');return}
  if(!currentSession.value){ElMessage.error('会话不存在');return}
  const um={id:Date.now()+Math.random(),role:'user',content:q}
  const am={id:Date.now()+Math.random()+1,role:'assistant',content:'',streaming:true}
  currentSession.value.messages.push(um,am);inputText.value='';loading.value=true
  try{await streamAnswer(q,am)}catch(e){am.streaming=false;am.content=`失败：${e.message}`}
  finally{loading.value=false;am.streaming=false;await saveSession(currentSession.value)}
}

async function streamAnswer(question, assistantMessage) {
  const response = await fetch('/api/ai/chat?stream=true', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question })
  })

  if (!response.ok) {
    const errText = await response.text()
    throw new Error(errText || 'AI 请求失败')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\n/)
    buffer = lines.pop()

    for (const line of lines) {
      const text = line.trim()
      if (!text) continue

      try {
        const p = JSON.parse(text)
        if (p.delta) {
          assistantMessage.content += p.delta
        }
        if (p.done) {
          return
        }
        if (p.error) {
          throw new Error(p.error)
        }
      } catch (err) {
        assistantMessage.content += text
      }
    }
  }

  if (buffer.trim()) {
    try {
      const p = JSON.parse(buffer.trim())
      if (p.delta) assistantMessage.content += p.delta
      if (p.error) throw new Error(p.error)
    } catch (err) {
      assistantMessage.content += buffer
    }
  }
}

// 替换原来的onMounted
onMounted(async()=>{
  // 1. 先加载推荐问题（用户最先看到的内容）
  refreshRecommend()
  
  // 2. 加载会话列表
  try {
    await loadSessions()
  } catch (e) {
    console.error('加载会话失败:', e)
  }
  
  // 3. 最后初始化Neo4j（非核心功能，失败不影响主流程）
  try {
    await initNeo4j()
  } catch (e) {
    console.warn('Neo4j知识图谱未连接:', e.message)
    // 可以给用户一个友好提示
    ElMessage.info('知识图谱功能暂不可用，问答功能正常')
  }
})

// 同时优化refreshRecommend函数，增加容错
function refreshRecommend() {
  try {
    recommendedQuestions.value = getCryptoRandomItems(questionPool, 5)
  } catch (e) {
    // 如果真随机失败，降级为普通随机
    console.warn('真随机不可用，使用普通随机:', e)
    const shuffled = [...questionPool].sort(() => Math.random() - 0.5)
    recommendedQuestions.value = shuffled.slice(0, 5)
  }
}
onUnmounted(()=>{driver&&driver.close()})
</script>

<style scoped>
/* 原有样式完全保留，仅新增图谱容器样式 */
.ai-page { display: flex; flex-direction: column; gap: 16px; height: 100%; }
.page-header { display: flex; align-items: center; justify-content: space-between; }
.page-title { font-size: 18px; font-weight: 600; color: #1a2d4a; display: flex; align-items: center; gap: 8px; margin: 0; }

.ai-layout {
  display: grid;
  grid-template-columns: 260px minmax(0, 1.4fr) 320px;
  gap: 16px;
  flex: 1;
  min-height: 600px;
}

.info-panel {
  background: linear-gradient(180deg, #ffffff 0%, #f7f9ff 100%);
  border-radius: 18px;
  padding: 18px;
  box-shadow: 0 8px 28px rgba(69, 97, 150, 0.06);
  display: flex;
  flex-direction: column;
  gap: 16px;
  overflow: auto;
  min-height: 0;
}
.info-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.info-title { font-size: 15px; font-weight: 700; color: #1f3d7a; }
.info-subtitle { margin-top: 4px; font-size: 12px; color: #7a8ca8; line-height: 1.5; }

/* Neo4j 图谱容器 */
.neo-graph-preview { width: 100%; height: 220px; border-radius: 12px; background: #fff; }
.neo-graph-full { width: 100%; height: 500px; border-radius: 12px; background: #fafbfc; }

.schema-graph {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 14px 16px;
  border-radius: 16px;
  background: #ffffff;
  border: 1px solid #e8edf5;
}
.schema-summary { color: #556077; font-size: 13px; line-height: 1.6; }

.recommend-section { display: flex; flex-direction: column; gap: 10px; }
.recommend-header { font-size: 14px; font-weight: 700; color: #1f3d7a; }
.recommend-list { display: grid; gap: 10px; }
.recommend-item { padding: 12px 14px; background: #f8faff; border: 1px solid #e3eaf7; border-radius: 12px; color: #2f4a6b; font-size: 13px; cursor: pointer; }
.recommend-item:hover { background: #e7f2ff; border-color: #b8d4ff; }

/* 原有会话/聊天样式 完全不变 */
.session-panel { width: 260px; background: linear-gradient(180deg, #ffffff 0%, #f7f9ff 100%); border-radius: 18px; padding: 18px; box-shadow: 0 8px 28px rgba(69,97,150,0.06); display: flex; flex-direction: column; gap: 14px; flex-shrink: 0; }
.session-header { display: flex; align-items: center; justify-content: space-between; font-weight: 700; color: #27344a; font-size: 15px; padding-bottom: 8px; border-bottom: 1px solid #e9edf7; }
.session-list { display: flex; flex-direction: column; gap: 8px; overflow-y: auto; flex: 1; }
.session-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 12px; cursor: pointer; font-size: 13px; color: #394258; }
.session-item:hover { background: rgba(64,158,255,0.08); }
.session-item.active { background: #409eff; color: #fff; }
.session-info { flex: 1; overflow: hidden; }
.session-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.session-date { font-size: 11px; color: #c0c4cc; margin-top: 2px; }
.delete-btn { width: 24px; height: 24px; flex-shrink: 0; }

.chat-panel { flex: 1; background: #fff; border-radius: 8px; box-shadow: 0 2px 12px rgba(0,0,0,0.06); display: flex; flex-direction: column; overflow: hidden; min-height: 0; }
.chat-panel-header { padding: 18px 24px; border-bottom: 1px solid #f0f2f5; background: #fafcff; }
.chat-panel-title { font-size: 16px; font-weight: 600; color: #1f3d7a; }
.chat-panel-subtitle { margin-top: 4px; font-size: 13px; color: #8c96a8; }
.chat-welcome { flex: 1; display: flex; align-items: center; justify-content: center; padding: 28px 24px; }
.welcome-card { max-width: 740px; background: #fff; border-radius: 24px; padding: 32px; box-shadow: 0 14px 40px rgba(50,88,163,0.08); }
.welcome-icon { font-size: 62px; margin-bottom: 16px; }
.quick-prompts { display: grid; grid-template-columns: repeat(2,1fr); gap: 12px; }
.prompt-card { background: #f5f7fa; border: 1px solid #e8ecf3; border-radius: 8px; padding: 12px; cursor: pointer; font-size: 13px; }
.prompt-card:hover { background: #ecf5ff; border-color: #409EFF; color: #409EFF; }
.chat-history { flex: 1; padding: 20px; overflow-y: auto; background: #fbfcff; gap: 14px; display: flex; flex-direction: column; }
.chat-item { display: flex; }
.chat-item.user { justify-content: flex-end; }
.chat-item.assistant { justify-content: flex-start; }
.chat-bubble { max-width: 72%; padding: 16px 18px; border-radius: 18px; background: #f5f7ff; line-height: 1.7; }
.chat-item.user .chat-bubble { background: linear-gradient(135deg, #409eff 0%, #7cb1ff 100%); color: #fff; }
.chat-role { font-size: 12px; color: #8c96a8; margin-bottom: 10px; }
.chat-input-area { border-top: 1px solid #e8edf5; padding: 18px; background: #f8faff; }
.chat-input-area .el-input__inner { min-height: 100px; border-radius: 12px; }
.input-actions { display: flex; justify-content: space-between; align-items: center; margin-top: 12px; }
</style>