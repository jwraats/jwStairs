<script setup>
import { onMounted, ref } from 'vue'
import UiIcon from '@/components/UiIcon.vue'
import { useScenesStore } from '@/stores/scenes'
import { useShowsStore } from '@/stores/shows'

const scenesStore = useScenesStore()
const showsStore = useShowsStore()

const newSceneName = ref('')
const showCreateForm = ref(false)
const editingScene = ref(null)
const editName = ref('')

async function createScene() {
  if (!newSceneName.value.trim()) return
  
  if (!await scenesStore.addScene(newSceneName.value.trim())) return
  newSceneName.value = ''
  showCreateForm.value = false
}

function startEdit(scene) {
  editingScene.value = scene.id
  editName.value = scene.name
}

async function saveEdit() {
  if (!editName.value.trim()) return
  
  await scenesStore.editScene(editingScene.value, editName.value.trim())
  if (scenesStore.error) return
  editingScene.value = null
  editName.value = ''
}

function cancelEdit() {
  editingScene.value = null
  editName.value = ''
}

async function deleteScene(id) {
  if (confirm('Are you sure you want to delete this scene?')) {
    await scenesStore.removeScene(id)
  }
}

async function playScene(sceneName) {
  await showsStore.playAnimation(sceneName, { repeat: false, percentage: 100 })
}

onMounted(() => {
  scenesStore.fetchScenes()
})
</script>

<template>
  <div class="scenes-view">
    <header class="page-header">
      <h1>Scenes</h1>
      <button 
        v-if="!showCreateForm" 
        class="btn btn-primary" 
        @click="showCreateForm = true"
      >
        + Create Scene
      </button>
    </header>

    <div v-if="showCreateForm" class="create-form surface">
      <input 
        v-model="newSceneName" 
        type="text" 
        aria-label="Scene name"
        placeholder="Scene name..."
        class="text-input"
        @keyup.enter="createScene"
      />
      <div class="form-actions">
        <button class="btn btn-success" @click="createScene">Create</button>
        <button class="btn btn-secondary" @click="showCreateForm = false">Cancel</button>
      </div>
    </div>

    <p v-if="showsStore.error" class="error" role="alert">Couldn’t play the scene. {{ showsStore.error }}</p>
    <div v-if="scenesStore.loading" class="loading">
      Loading scenes...
    </div>
    
    <div v-else-if="scenesStore.error" class="error">
      Error: {{ scenesStore.error }}
    </div>
    
    <div v-else-if="scenesStore.scenes.length === 0" class="empty-state">
      <p>No scenes yet. Create your first scene!</p>
    </div>
    
    <div v-else class="scenes-list">
      <div 
        v-for="scene in scenesStore.scenes" 
        :key="scene.id" 
        class="scene-card"
      >
        <div v-if="editingScene === scene.id" class="scene-edit">
          <input 
            v-model="editName"
            aria-label="New scene name"
            type="text" 
            class="text-input"
            @keyup.enter="saveEdit"
            @keyup.escape="cancelEdit"
          />
          <button class="btn btn-success btn-sm" @click="saveEdit">Save</button>
          <button class="btn btn-secondary btn-sm" @click="cancelEdit">Cancel</button>
        </div>
        
        <template v-else>
          <RouterLink class="scene-info" :to="`/scenes/${scene.id}`">
            <span class="scene-icon"><UiIcon name="scenes" /></span>
            <span class="scene-name">{{ scene.name }}</span>
          </RouterLink>
          
          <div class="scene-actions">
            <button class="btn-icon" title="Play" @click.stop="playScene(scene.name)">
              <UiIcon name="play" :size="17" />
            </button>
            <button class="btn-icon" title="Edit" @click.stop="startEdit(scene)">
              <UiIcon name="edit" :size="17" />
            </button>
            <button class="btn-icon" title="Delete" @click.stop="deleteScene(scene.id)">
              <UiIcon name="trash" :size="17" />
            </button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
.scenes-view { max-width: 1000px; margin: auto; }
.create-form { display: grid; gap: .85rem; margin-bottom: 1.25rem; }
.form-actions, .scene-actions, .scene-info, .scene-edit, .scene-card { display: flex; align-items: center; gap: .5rem; }
.scenes-list { display: grid; gap: .65rem; }
.scene-card, .empty-state, .error, .loading { padding: .85rem 1rem; background: var(--surface); border-radius: var(--radius); border: 1px solid var(--line); }
.scene-card { justify-content: space-between; }
.scene-icon { flex-shrink: 0; width: 40px; height: 40px; display: grid; place-items: center; background: var(--tint); color: var(--accent); border-radius: 9px; }
.scene-info { min-width: 0; gap: .8rem; font-weight: 600; overflow-wrap: anywhere; min-height: 44px; }
.scene-info:hover { color: var(--accent); }
.scene-edit { width: 100%; flex-wrap: wrap; }
.scene-edit input { flex: 1 1 12rem; }
@media (max-width: 500px) { .scene-card { flex-wrap: wrap; } .scene-actions { margin-left: auto; } }
</style>
