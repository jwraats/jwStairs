import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getShows, playAnimation as playAnimationApi } from '@/services/api'

export const useShowsStore = defineStore('shows', () => {
  const shows = ref([])
  const loading = ref(false)
  const unavailable = ref(false)
  const sending = ref(false)
  const error = ref(null)
  const currentShow = ref(null)

  async function fetchShows() {
    if (loading.value) return
    loading.value = true
    try {
      const result = await getShows()
      if (!Array.isArray(result)) throw new Error('Invalid show list')
      shows.value = result
      unavailable.value = false
    } catch {
      unavailable.value = true
    } finally {
      loading.value = false
    }
  }

  async function playAnimation(show, options = {}) {
    if (sending.value) return
    sending.value = true
    error.value = null
    try {
      await playAnimationApi(show, options)
      currentShow.value = show === 'color' && options.color === '000000' ? null : show
    } catch (reason) {
      error.value = reason.message
    } finally {
      sending.value = false
    }
  }

  return { shows, loading, unavailable, sending, error, currentShow, fetchShows, playAnimation }
})
