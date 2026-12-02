// API service for JW.Stairs LED Controller
const API_BASE = import.meta.env.VITE_API_BASE || ''

async function handleResponse(response) {
  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(errorText || `HTTP error ${response.status}`)
  }
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

export async function getControllerLayout(signal) {
  return handleResponse(await fetch(`${API_BASE}/api/led-layout`, { signal, cache: 'no-store' }))
}

export async function putControllerLayout(layout, revision) {
  const response = await fetch(`${API_BASE}/api/led-layout`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ layout, revision }),
    signal: AbortSignal.timeout(10000),
  })
  if (response.status === 409) return null
  return handleResponse(response)
}

// Scenes API
export async function getScenes(signal) {
  const response = await fetch(`${API_BASE}/scenes`, { signal })
  return handleResponse(response)
}

export async function getScene(id, signal) {
  const response = await fetch(`${API_BASE}/scenes/${id}`, { signal })
  return handleResponse(response)
}

export async function createScene(name) {
  const response = await fetch(`${API_BASE}/scenes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name })
  })
  return handleResponse(response)
}

export async function updateScene(id, name) {
  const response = await fetch(`${API_BASE}/scenes/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, name })
  })
  return handleResponse(response)
}

export async function deleteScene(id) {
  const response = await fetch(`${API_BASE}/scenes/${id}`, {
    method: 'DELETE'
  })
  return handleResponse(response)
}

// Frames API
export async function getFrames(sceneId, signal) {
  const response = await fetch(`${API_BASE}/scenes/${sceneId}/frames`, { signal })
  return handleResponse(response)
}

export async function getFramePreviews(sceneId, signal) {
  const response = await fetch(`${API_BASE}/scenes/${sceneId}/frames/preview`, { signal })
  return handleResponse(response)
}

export async function getFrame(sceneId, orderNr) {
  const response = await fetch(`${API_BASE}/scenes/${sceneId}/frames/${orderNr}`)
  return handleResponse(response)
}

export async function addFrame(sceneId, frame) {
  const response = await fetch(`${API_BASE}/scenes/${sceneId}/frame`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(frame)
  })
  return handleResponse(response)
}

export async function addFrames(sceneId, frames) {
  const response = await fetch(`${API_BASE}/scenes/${sceneId}/frames`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(frames)
  })
  return handleResponse(response)
}

// Shows API
export async function getShows() {
  const response = await fetch(`${API_BASE}/shows`, { signal: AbortSignal.timeout(7000) })
  return handleResponse(response)
}

export async function playAnimation(show, options = {}) {
  const params = new URLSearchParams()
  if (options.color) params.append('color', options.color)
  if (options.blankColor) params.append('blankColor', options.blankColor)
  if (options.percentage !== undefined) params.append('percentage', options.percentage)
  if (options.repeat !== undefined) params.append('repeat', options.repeat)
  if (options.colorOrder) params.append('colorOrder', options.colorOrder)

  const queryString = params.toString()
  const url = `${API_BASE}/animation/${encodeURIComponent(show)}${queryString ? '?' + queryString : ''}`
  const response = await fetch(url)
  return handleResponse(response)
}
