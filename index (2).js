import { createRouter, createWebHistory } from 'vue-router'
import { useUserStore } from '@/stores/user'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue'),
    meta: { title: '登录', requiresAuth: false }
  },
  {
    path: '/',
    component: () => import('@/layout/index.vue'),
    redirect: '/dashboard',
    meta: { requiresAuth: true },
    children: [
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('@/views/dashboard/index.vue'),
        meta: { title: '仪表盘', icon: 'Odometer' }
      },
      // ── 用户与权限管理 ──────────────────────────────────
      {
        path: 'user',
        name: 'UserManage',
        redirect: '/user/list',
        meta: { title: '用户与权限管理', icon: 'UserFilled', roles: ['admin'] },
        children: [
          {
            path: 'list',
            name: 'UserList',
            component: () => import('@/views/user/index.vue'),
            meta: { title: '用户管理', roles: ['admin'] }
          },
          {
            path: 'role',
            name: 'RoleManage',
            component: () => import('@/views/user/role.vue'),
            meta: { title: '角色管理', roles: ['admin'] }
          }
        ]
      },
      // ── 基础数据维护 ────────────────────────────────────
      {
        path: 'basic',
        name: 'BasicData',
        redirect: '/basic/ship-type',
        meta: { title: '基础数据维护', icon: 'FolderOpened' },
        children: [
          {
            path: 'ship-type',
            name: 'ShipType',
            component: () => import('@/views/basic/ship-type.vue'),
            meta: { title: '船舶管理' }
          },
          {
            path: 'port',
            name: 'PortManage',
            component: () => import('@/views/basic/port.vue'),
            meta: { title: '港口管理' }
          },
          {
            path: 'container',
            name: 'ContainerType',
            component: () => import('@/views/basic/container.vue'),
            meta: { title: '集装箱管理' }
          }
        ]
      },
      // ── 航次与订单管理 ──────────────────────────────────
      {
        path: 'voyage',
        name: 'VoyageOrder',
        redirect: '/voyage/list',
        meta: { title: '航次与物流管理', icon: 'Tickets' },
        children: [
          {
            path: 'list',
            name: 'VoyageList',
            component: () => import('@/views/voyage/index.vue'),
            meta: { title: '航次管理' }
          },
          {
            path: 'order',
            name: 'OrderList',
            component: () => import('@/views/voyage/order.vue'),
            meta: { title: '物流记录' }
          }
        ]
      },
      // ── 数据导入导出（C同学接入）────────────────────────
      {
        path: 'import',
        name: 'ImportExport',
        component: () => import('@/views/import/index.vue'),
        meta: { title: '数据导入导出', icon: 'Upload' }
      },
      // ── AI智能分析（A同学接入）─────────────────────────
      {
        path: 'ai',
        name: 'AiAnalysis',
        component: () => import('@/views/ai/index.vue'),
        meta: { title: 'AI智能分析', icon: 'MagicStick' }
      },
      // ── 统计报表与可视化（C同学接入）────────────────────
      {
        path: 'statistics',
        name: 'Statistics',
        component: () => import('@/views/statistics/index.vue'),
        meta: { title: '统计报表与可视化', icon: 'TrendCharts' }
      },
      // ── 系统日志与操作审计 ──────────────────────────────
      {
        path: 'logs',
        name: 'SystemLogs',
        component: () => import('@/views/logs/index.vue'),
        meta: { title: '系统日志与审计', icon: 'Document', roles: ['admin'] }
      }
    ]
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/'
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

// 全局前置守卫
router.beforeEach((to, _from, next) => {
  const userStore = useUserStore()
  const pageTitle = to.meta.title || '主页'
  document.title = `${pageTitle} - 集装箱物流管理系统`

  if (to.meta.requiresAuth !== false && !userStore.token) {
    next({ path: '/login', query: { redirect: to.fullPath } })
    return
  }
  if (to.path === '/login' && userStore.token) {
    next({ path: '/' })
    return
  }
  next()
})

export default router
