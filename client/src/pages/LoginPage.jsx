import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Lock, User, LogIn, Eye, EyeOff } from 'lucide-react';

export default function LoginPage() {
  const { login, loading } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await login(username, password);
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen relative overflow-hidden flex flex-col justify-between bg-gradient-to-br from-sky-400 via-blue-600 to-blue-900 px-4 py-6">
      {/* Decorative curved waves */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-white/15 blur-2xl" />
        <div className="absolute -bottom-32 -right-24 w-[28rem] h-[28rem] rounded-full bg-sky-300/20 blur-2xl" />
        <svg className="absolute bottom-0 left-0 w-full h-32 text-blue-950/35" viewBox="0 0 1440 160" preserveAspectRatio="none">
          <path fill="currentColor" d="M0,64 C320,140 720,0 1440,96 L1440,160 L0,160 Z" />
        </svg>
      </div>

      {/* Top Mobile Jio + Product Pills (visible on small screens) */}
      <div className="relative z-10 flex md:hidden items-center justify-center gap-2 pt-2">
        <span className="px-3 py-1 rounded-full bg-white/95 text-blue-700 font-extrabold text-xs shadow">Jio</span>
        <span className="px-2.5 py-1 rounded-full bg-blue-950/40 text-white text-[11px] font-semibold border border-white/25">JIO PHONE</span>
        <span className="px-2.5 py-1 rounded-full bg-blue-950/40 text-white text-[11px] font-semibold border border-white/25">JIO SIM</span>
        <span className="px-2.5 py-1 rounded-full bg-blue-950/40 text-white text-[11px] font-semibold border border-white/25">JIO EC</span>
      </div>

      {/* Center Stage */}
      <div className="relative z-10 flex-1 flex items-center justify-center max-w-5xl w-full mx-auto gap-8 my-4">
        {/* Left Visual (Desktop / Tablet) */}
        <div className="hidden md:flex flex-col items-center justify-center w-48 shrink-0 text-white space-y-4">
          <div className="w-28 h-28 rounded-full bg-blue-700 border-4 border-white/80 shadow-xl flex items-center justify-center">
            <span className="text-4xl font-black tracking-tight text-white">Jio</span>
          </div>
          <div className="text-center">
            <p className="text-lg font-bold italic tracking-wide drop-shadow">Digital Life</p>
            <div className="h-0.5 w-28 bg-orange-400 mx-auto mt-1 rounded-full" />
          </div>
          {/* Stylized Telecom Tower SVG */}
          <svg viewBox="0 0 120 140" className="w-28 h-32 text-blue-950/75 drop-shadow">
            <path d="M60 15 L35 130 M60 15 L85 130 M45 55 L75 55 M40 85 L80 85 M37 110 L83 110" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
            <circle cx="60" cy="14" r="5" fill="#f97316" />
            <path d="M45 14 Q36 5 45 -2 M75 14 Q84 5 75 -2" stroke="#ffffff" strokeWidth="2.5" fill="none" opacity="0.8" />
          </svg>
        </div>

        {/* Center White Login Card */}
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-white/60 p-6 sm:p-8">
          {/* SRS Agencies Logo Header */}
          <div className="text-center mb-5">
            <div className="inline-flex items-center justify-center gap-2 mb-1">
              {/* Tower + Swoosh SVG */}
              <svg viewBox="0 0 64 56" className="w-12 h-11 shrink-0">
                <path d="M22 14 L12 48 M22 14 L32 48 M16 28 L28 28 M14 38 L30 38" stroke="#0f2b5b" strokeWidth="2.6" fill="none" strokeLinecap="round" />
                <circle cx="22" cy="12" r="3" fill="#0284c7" />
                <path d="M13 12 A11 11 0 0 1 31 12" stroke="#0284c7" strokeWidth="2" fill="none" />
                <path d="M6 50 Q28 36 58 42" stroke="#f97316" strokeWidth="3.5" fill="none" strokeLinecap="round" />
                <path d="M28 20 Q42 4 60 10" stroke="#1d4ed8" strokeWidth="3" fill="none" strokeLinecap="round" />
              </svg>
              <div className="text-left leading-none">
                <span className="block text-3xl font-black tracking-tight text-[#0f2b5b]">SRS</span>
                <span className="block text-lg font-extrabold tracking-wider text-[#0f2b5b]">AGENCIES</span>
              </div>
            </div>
            <div className="flex items-center justify-center gap-2 text-[11px] font-semibold text-blue-800 tracking-wide mt-1">
              <span className="h-px w-6 bg-blue-300" />
              <span>Connect • Manage • Grow</span>
              <span className="h-px w-6 bg-blue-300" />
            </div>
            <h2 className="text-lg font-bold text-slate-800 mt-3">Stock Management System</h2>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5">
                <User size={15} className="text-blue-800" /> Username
              </label>
              <div className="relative">
                <User size={16} className="absolute left-3.5 top-3 text-slate-400" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 border border-slate-300 rounded-xl bg-slate-50/60 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
                  placeholder="Enter username"
                  required
                />
              </div>
            </div>

            <div>
              <label className="flex items-center gap-1.5 text-sm font-semibold text-slate-700 mb-1.5">
                <Lock size={15} className="text-blue-800" /> Password
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-3 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 border border-slate-300 rounded-xl bg-slate-50/60 focus:bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-sm"
                  placeholder="Enter password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                  aria-label="Toggle password"
                >
                  {showPass ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 bg-gradient-to-r from-blue-600 to-blue-700 hover:from-blue-700 hover:to-blue-800 text-white font-bold rounded-xl shadow-lg shadow-blue-600/30 transition-all inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <LogIn size={18} />
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-5 pt-3.5 border-t border-slate-100 text-[11px] text-slate-500 flex flex-col sm:flex-row sm:justify-between gap-1 text-center">
            <span><strong>Admin:</strong> admin / admin123</span>
            <span><strong>Staff:</strong> staff / staff123</span>
          </div>
        </div>

        {/* Right Visual: Jio Phone, Jio SIM & Jio EC (Desktop / Tablet) */}
        <div className="hidden md:flex flex-col items-center justify-center w-48 shrink-0 space-y-3">
          {/* Jio Phone Card */}
          <div className="w-28 bg-slate-900 rounded-2xl p-2.5 shadow-xl border border-slate-700 text-center">
            <div className="bg-blue-600 rounded-lg py-4 mb-2 flex items-center justify-center">
              <span className="text-white font-black text-base">Jio</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {[...Array(6)].map((_, i) => (
                <div key={i} className="h-1.5 rounded bg-slate-700" />
              ))}
            </div>
            <p className="text-[10px] text-slate-300 font-semibold mt-1.5">JIO PHONE</p>
          </div>

          {/* Jio SIM + Jio EC */}
          <div className="flex items-center gap-2.5">
            <div className="w-16 h-20 rounded-xl bg-gradient-to-b from-blue-600 to-blue-800 border-2 border-white/70 shadow-lg flex flex-col items-center justify-center p-1.5">
              <div className="w-6 h-6 rounded-full bg-red-600 flex items-center justify-center text-[9px] font-black text-white">Jio</div>
              <div className="w-7 h-5 mt-1.5 rounded bg-amber-300 border border-amber-500" />
              <span className="text-[8px] text-white font-bold mt-1">SIM</span>
            </div>

            <div className="w-20 h-16 rounded-xl bg-gradient-to-br from-blue-900 to-slate-900 border border-blue-400/50 shadow-lg flex flex-col items-center justify-center p-1.5">
              <span className="text-xs font-black text-white">Jio</span>
              <span className="text-[9px] font-bold text-sky-300 mt-0.5">Jio EC</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Brand Footer */}
      <div className="relative z-10 flex items-center justify-center gap-4 text-white/90 text-xs font-bold tracking-[0.25em] pb-1">
        <span className="h-px w-12 sm:w-24 bg-white/40" />
        <span>SRS AGENCIES</span>
        <span className="h-px w-12 sm:w-24 bg-white/40" />
      </div>
    </div>
  );
}
