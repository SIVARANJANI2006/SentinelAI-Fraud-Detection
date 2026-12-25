import axios from 'axios'

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api'

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('sentinelai_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status
    const requestUrl = error?.config?.url || ''
    // Clear stale session on 401 outside login/register/forgot/reset endpoints
    const isAuthEntry =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/forgot-password') ||
      requestUrl.includes('/auth/reset-password')

    if (status === 401 && !isAuthEntry) {
      localStorage.removeItem('sentinelai_token')
      localStorage.removeItem('sentinelai_user')
      if (window.location.pathname !== '/login') {
        window.dispatchEvent(new Event('sentinelai:unauthorized'))
      }
    }
    return Promise.reject(error)
  }
)

export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const detail = err?.response?.data?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d?.msg || JSON.stringify(d)).join(' • ')
  }
  return err?.message || fallback
}

export default api
