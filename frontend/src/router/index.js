import { createRouter, createWebHistory } from 'vue-router'
import AnimationsView from '../views/AnimationsView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from, savedPosition) {
    return savedPosition || { top: 0 }
  },
  routes: [
    {
      path: '/',
      name: 'animations',
      component: AnimationsView,
    },
    {
      path: '/scenes',
      name: 'scenes',
      component: () => import('../views/ScenesView.vue'),
    },
    {
      path: '/scenes/:id',
      name: 'scene-detail',
      component: () => import('../views/SceneDetailView.vue'),
    },
    {
      path: '/led-layout',
      name: 'led-layout',
      component: () => import('../views/LedLayoutView.vue'),
    },
  ],
})

export default router
