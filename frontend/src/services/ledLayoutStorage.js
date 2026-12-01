export function openLayoutStorage() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('jwstairs-led-layout', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function readLayout(db) {
  return new Promise((resolve, reject) => {
    const request = db.transaction('drafts').objectStore('drafts').get('staircase')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function writeLayout(db, { steps, photos, unit, revision, dirty }) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('drafts', 'readwrite')
    transaction.oncomplete = resolve
    transaction.onabort = () => reject(transaction.error)
    transaction.objectStore('drafts').put({
      steps: JSON.parse(JSON.stringify(steps)),
      photos,
      unit,
      revision,
      dirty,
    }, 'staircase')
  })
}
