import { ref, watch } from 'vue'
import axios from 'axios'
import { useAuth } from './useAuth.js'

const user = ref(null)
const failed = ref(false)
let pending = null

// Drop the cached user when the session ends, so a later login doesn't show
// the previous person's name.
watch(useAuth().isAuthenticated, (authenticated) => {
  if (!authenticated) {
    user.value = null
    failed.value = false
  }
})

function load() {
  if (user.value) return Promise.resolve(user.value)
  if (!pending) {
    pending = axios.get('/service/cloud-user-registry/v0/users/me')
      .then((response) => {
        user.value = response.data
        failed.value = false
        return user.value
      })
      .catch(() => {
        failed.value = true
        return null
      })
      .finally(() => { pending = null })
  }
  return pending
}

// useCurrentUser lazily fetches /users/me once and shares it between callers -
// used for display (e.g. the name in the landing page's top bar, whether to
// show the Admin link), so a failure just leaves `user` empty and sets
// `failed`.
export function useCurrentUser() {
  const { isAuthenticated } = useAuth()
  if (isAuthenticated.value) load()
  return { user, failed }
}

// loadCurrentUser resolves to the current user (or null if it could not be
// fetched), for code that has to wait for it, such as the router guard on the
// admin pages. Only the backend's own checks protect the admin endpoints;
// this only decides what to show.
export function loadCurrentUser() {
  return load()
}
