import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import RepoView from './pages/RepoView.jsx';

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('user') || 'null'));
  const navigate = useNavigate();

  const logout = () => { localStorage.clear(); setUser(null); navigate('/login'); };
  useEffect(() => {
    window.addEventListener('auth-expired', logout);
    return () => window.removeEventListener('auth-expired', logout);
  });

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login onAuth={(u) => { setUser(u); navigate('/'); }} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  return (
    <div className="shell">
      <header>
        <a href="/" className="brand">Codebase Onboarding Assistant</a>
        <span>{user.name} <button className="link" onClick={logout}>Sign out</button></span>
      </header>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/repos/:id" element={<RepoView />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
