const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
const key = 'jwstairs-appearance'
let preference = 'system'
try {
  const saved = localStorage.getItem(key)
  if (saved === 'dark' || saved === 'light') preference = saved
} catch { /* Storage can be unavailable in private browsing. */ }

function apply() {
  const dark = preference === 'dark' || (preference === 'system' && systemTheme.matches)
  document.documentElement.classList.toggle('spectrum--dark', dark)
  document.documentElement.classList.toggle('spectrum--light', !dark)
}

export function getTheme() { return preference }

export function setTheme(value) {
  preference = value
  apply()
  try { localStorage.setItem(key, value) } catch { /* Keep this session's selection. */ }
}

apply()
systemTheme.addEventListener('change', apply)
