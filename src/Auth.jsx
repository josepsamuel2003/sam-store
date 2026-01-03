import { useState } from 'react'
import { supabase } from './supabaseClient'

export default function Auth() {
  // --- 1. SEMUA STATE DI TARUH DI ATAS ---
  const [loading, setLoading] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isSignUp, setIsSignUp] = useState(false)
  const [message, setMessage] = useState({ text: '', type: '' }) // State untuk notifikasi

  // --- 2. SATU FUNGSI LOGIKA AUTH YANG BERSIH ---
  const handleAuth = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage({ text: '', type: '' }) // Reset pesan setiap kali tombol diklik

    const { error } = isSignUp 
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password })

    if (error) {
      setMessage({ text: error.message, type: 'error' })
    } else if (isSignUp) {
      setMessage({ text: '📩 Cek email kamu untuk konfirmasi pendaftaran!', type: 'success' })
    }
    
    setLoading(false)
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
      <div className="max-w-md w-full bg-white p-10 rounded-[40px] shadow-2xl border border-blue-50">
        
        {/* HEADER */}
        <h2 className="text-4xl font-black italic text-blue-600 mb-2 tracking-tighter uppercase">
          {isSignUp ? 'Daftar Akun' : 'Masuk Sam-Store'}
        </h2>
        <p className="text-gray-400 font-bold text-xs tracking-widest uppercase mb-8">Winston Group - Member Access</p>
        
        {/* NOTIFIKASI PROFESIONAL (Bukan Hitam Polos) */}
        {message.text && (
          <div className={`mb-6 p-4 rounded-2xl text-[11px] font-black uppercase tracking-tight animate-pulse border ${
            message.type === 'error' 
              ? 'bg-red-50 text-red-600 border-red-100' 
              : 'bg-blue-50 text-blue-600 border-blue-100'
          }`}>
            {message.text}
          </div>
        )}

        {/* FORM */}
        <form onSubmit={handleAuth} className="space-y-6">
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2 ml-2">Email Address</label>
            <input 
              type="email" 
              value={email} 
              onChange={(e) => setEmail(e.target.value)} 
              required 
              className="w-full px-6 py-4 rounded-2xl bg-gray-50 border-none focus:ring-2 focus:ring-blue-500 font-bold" 
              placeholder="name@company.com" 
            />
          </div>
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-gray-400 mb-2 ml-2">Password</label>
            <input 
              type="password" 
              value={password} 
              onChange={(e) => setPassword(e.target.value)} 
              required 
              className="w-full px-6 py-4 rounded-2xl bg-gray-50 border-none focus:ring-2 focus:ring-blue-500 font-bold" 
              placeholder="••••••••" 
            />
          </div>
          
          <button 
            disabled={loading} 
            className="w-full bg-blue-600 text-white py-5 rounded-2xl font-black text-xl hover:bg-blue-700 shadow-xl shadow-blue-100 transition-all active:scale-95 uppercase"
          >
            {loading ? 'Processing...' : (isSignUp ? 'Buat Akun Sekarang' : 'Masuk Ke Akun')}
          </button>
        </form>

        {/* SWITCHER */}
        <div className="mt-8 text-center">
          <button 
            onClick={() => setIsSignUp(!isSignUp)} 
            className="text-gray-400 text-xs font-black uppercase hover:text-blue-600 tracking-tighter"
          >
            {isSignUp ? 'Sudah punya akun? Login di sini' : 'Belum punya akun? Daftar gratis'}
          </button>
        </div>

      </div>
    </div>
  )
}