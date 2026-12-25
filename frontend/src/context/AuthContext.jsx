import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import api from '../services/api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('sentinelai_user')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const [token, setToken] = useState(() => localStorage.getItem('sentinelai_token'))
  const [loading, setLoading] = useState(true)

  const clearSession = useCallback(() => {
    localStorage.removeItem('sentinelai_token')
    localStorage.removeItem('sentinelai_user')
    setToken(null)
    setUser(null)
  }, [])

  const saveSession = useCallback((accessToken, userData) => {
    localStorage.setItem('sentinelai_token', accessToken)
    localStorage.setItem('sentinelai_user', JSON.stringify(userData))
    setToken(accessToken)
    setUser(userData)
  }, [])

  const refreshUser = useCallback(async () => {
    const savedToken = localStorage.getItem('sentinelai_token')
    if (!savedToken) {
      clearSession()
      setLoading(false)
      return null
    }
    try {
      const { data } = await api.get('/auth/me')
      setUser(data)
      localStorage.setItem('sentinelai_user', JSON.stringify(data))
      setLoading(false)
      return data
    } catch {
      clearSession()
      setLoading(false)
      return null
    }
  }, [clearSession])

  useEffect(() => {
    refreshUser()
    const onUnauth = () => clearSession()
    window.addEventListener('sentinelai:unauthorized', onUnauth)
    return () => window.removeEventListener('sentinelai:unauthorized', onUnauth)
  }, [refreshUser, clearSession])

  const login = useCallback(
    async (email, password) => {
      const { data } = await api.post('/auth/login', { email, password })
      saveSession(data.access_token, data.user)
      return data.user
    },
    [saveSession]
  )

  const register = useCallback(
    async (full_name, email, password) => {
      const { data } = await api.post('/auth/register', { full_name, email, password })
      saveSession(data.access_token, data.user)
      return data.user
    },
    [saveSession]
  )

  const logout = useCallback(async () => {
    try {
      if (localStorage.getItem('sentinelai_token')) {
        await api.post('/auth/logout')
      }
    } catch {
      // Ignore logout network error and still clear client session
    } finally {
      clearSession()
    }
  }, [clearSession])

  const value = {
    user,
    token,
    loading,
    isAuthenticated: Boolean(user && token),
    isAdmin: user?.role === 'admin',
    login,
    register,
    logout,
    refreshUser,
    setUser,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
