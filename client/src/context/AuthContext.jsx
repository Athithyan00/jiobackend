import React, { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('srs_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('srs_token');
    if (token && user) {
      api.get('/api/auth/me')
        .then((res) => {
          if (res?.user) {
            setUser(res.user);
            localStorage.setItem('srs_user', JSON.stringify(res.user));
          }
        })
        .catch(() => {
          localStorage.removeItem('srs_token');
          localStorage.removeItem('srs_user');
          setUser(null);
        });
    }
  }, []);

  const login = async (username, password) => {
    setLoading(true);
    try {
      const res = await api.post('/api/auth/login', { username, password });
      localStorage.setItem('srs_token', res.token);
      localStorage.setItem('srs_user', JSON.stringify(res.user));
      setUser(res.user);
      return res.user;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    try {
      await api.post('/api/auth/logout', {});
    } catch {
      // ignore
    }
    localStorage.removeItem('srs_token');
    localStorage.removeItem('srs_user');
    setUser(null);
  };

  const isAdmin = user?.role === 'ADMIN';

  const hasPermission = (permKey) => {
    if (!user) return false;
    if (user.role === 'ADMIN') return true;
    return Boolean(user.permissions && user.permissions[permKey] === true);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, loading, isAdmin, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
