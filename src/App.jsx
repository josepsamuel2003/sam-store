import { useState, useEffect } from 'react'
import { supabase } from './supabaseClient'
import Auth from './Auth'

// --- PENTING: Masukkan Client Key Midtrans kamu di sini ---
const MIDTRANS_CLIENT_KEY = "Mid-client-3T78F8lDd5NS8F_R"; 

function App() {
  // --- STATE UTAMA ---
  const [session, setSession] = useState(null)
  const [view, setView] = useState('home')
  const [products, setProducts] = useState([])
  const [wishlistItems, setWishlistItems] = useState([])
  const [cartItems, setCartItems] = useState([])
  const [orders, setOrders] = useState([]) // STATE BARU: History Order
  const [recommendations, setRecommendations] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [selectedCategory, setSelectedCategory] = useState('Semua')
  const [showToast, setShowToast] = useState(false)
  const [toastMessage, setToastMessage] = useState('')

  // --- STATE PROFILE ---
  const [profile, setProfile] = useState(null)
  const [isEditing, setIsEditing] = useState(false)
  const [editData, setEditData] = useState({ username: '', full_name: '', avatar_url: '' })

  // --- LOGIKA AUTH & AWAL ---
  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    // Load Script Midtrans
    const scriptUrl = "https://app.sandbox.midtrans.com/snap/snap.js";
    let scriptTag = document.querySelector(`script[src="${scriptUrl}"]`);
    if (!scriptTag) {
      scriptTag = document.createElement("script");
      scriptTag.src = scriptUrl;
      scriptTag.setAttribute("data-client-key", MIDTRANS_CLIENT_KEY);
      document.body.appendChild(scriptTag);
    }

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) {
      fetchProducts()
      fetchWishlist()
      fetchProfile()
      fetchOrders() // AMBIL DATA ORDER SAAT LOGIN
    }
  }, [session])

  // --- LOGIKA REKOMENDASI ---
  useEffect(() => {
    fetchRecommendations();
  }, [session, view, selectedProduct]);

  const fetchRecommendations = async () => {
    if (!session) return;
    let searchCategory = '';
    let excludeId = '';

    if (view === 'detail' && selectedProduct) {
       searchCategory = selectedProduct.category;
       excludeId = selectedProduct.id;
    } else {
       const { data: wishlistData } = await supabase.from('wishlist').select('products(category)').eq('user_id', session.user.id).limit(1).order('created_at', { ascending: false });
       if (wishlistData?.length > 0) searchCategory = wishlistData[0].products.category;
    }

    if (!searchCategory) {
       const categories = ['Sepatu', 'Pakaian', 'Aksesoris', 'Gadget'];
       searchCategory = categories[Math.floor(Math.random() * categories.length)];
    }

    let query = supabase.from('products').select('*').eq('category', searchCategory).limit(5);
    if (excludeId) query = query.neq('id', excludeId);

    const { data } = await query;
    if (data) {
      const formatted = data.slice(0, 4).map(p => ({
        id: p.id, name: p.name, category: p.category, price: p.price, desc: p.description, image: p.image_url
      }));
      setRecommendations(formatted);
    }
  }

  // --- FUNGSI DATA ---
  async function fetchProducts() {
    setLoading(true)
    const { data } = await supabase.from('products').select('*')
    if (data) {
      const formatted = data.map(p => ({
        id: p.id, name: p.name, category: p.category, price: p.price, desc: p.description, image: p.image_url
      }))
      setProducts(formatted)
    }
    setLoading(false)
  }

  async function fetchWishlist() {
    const { data } = await supabase.from('wishlist').select('product_id, products(*)')
    if (data) {
      const formatted = data.map(item => ({
        id: item.products.id, name: item.products.name, price: item.products.price, image: item.products.image_url, category: item.products.category
      }))
      setWishlistItems(formatted)
    }
  }

  // FUNGSI BARU: FETCH ORDER HISTORY
  async function fetchOrders() {
    const { data } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false }); // Urutkan dari yang terbaru
    
    if (data) setOrders(data);
  }

  async function fetchProfile() {
    const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single()
    if (data) setProfile(data)
  }

  const handleUpdateProfile = async () => {
    const { error } = await supabase.from('profiles').update({
      username: editData.username,
      full_name: editData.full_name,
      avatar_url: editData.avatar_url,
      updated_at: new Date()
    }).eq('id', session.user.id)

    if (!error) {
      setProfile({ ...profile, ...editData })
      setIsEditing(false)
      triggerToast("✅ Profil Winston Group Diperbarui!")
    } else {
      triggerToast("❌ Gagal Update Profil")
    }
  }

  const saveOrder = async (paymentResult) => {
    const { error } = await supabase.from('orders').insert({
        user_id: session.user.id,
        total_price: totalPrice,
        items: cartItems,
        status: 'paid',
        payment_details: paymentResult
    });
    if(!error) {
        fetchOrders(); // Refresh history setelah simpan
    } else {
        console.error("Gagal simpan history:", error);
    }
  }

  const handlePayment = async () => {
    if (cartItems.length === 0) return triggerToast("🛒 Keranjang kosong, Josep!");
    triggerToast("⏳ Menghubungkan ke Winston Payment...");

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data, error } = await supabase.functions.invoke('midtrans-pay', {
        body: { 
          amount: totalPrice,
          customer_name: profile?.full_name || 'Guest Member',
          email: session.user.email,
          items: cartItems
        },
        headers: {
          Authorization: `Bearer ${session?.access_token}`
        }
      });

      if (error) throw error;

      if (window.snap && data.token) {
        window.snap.pay(data.token, {
          onSuccess: (result) => {
            triggerToast("✅ Pembayaran Berhasil! Pesanan diproses.");
            saveOrder(result); 
            setCartItems([]); 
            setView('history'); // Langsung arahkan ke halaman history
          },
          onPending: (result) => triggerToast("⏳ Menunggu Pembayaran..."),
          onError: (result) => triggerToast("❌ Pembayaran Gagal!"),
          onClose: () => triggerToast("👋 Pembayaran dibatalkan.")
        });
      } else {
        triggerToast("❌ Gagal memuat popup pembayaran");
      }

    } catch (err) {
      console.error("Payment Error:", err);
      triggerToast("❌ Gagal terhubung ke Gateway Pembayaran");
    }
  };

  const triggerToast = (msg) => {
    setToastMessage(msg); setShowToast(true);
    setTimeout(() => setShowToast(false), 3000)
  }

  const addToWishlist = async (product) => {
    const { error } = await supabase.from('wishlist').insert([{ user_id: session.user.id, product_id: product.id }])
    if (error) {
      if (error.code === '23505') triggerToast("💡 Sudah ada di Tote Bag!")
      else triggerToast("❌ Gagal menambah wishlist")
    } else {
      setWishlistItems([...wishlistItems, product])
      triggerToast(`💖 ${product.name} masuk Tote Bag!`)
      fetchRecommendations();
    }
  }

  const removeFromWishlist = async (productId) => {
    const { error } = await supabase.from('wishlist').delete().eq('product_id', productId).eq('user_id', session.user.id)
    if (!error) {
      setWishlistItems(wishlistItems.filter(item => item.id !== productId))
      triggerToast("🗑️ Berhasil dihapus dari Tote Bag")
    }
  }

  const addToCart = (product) => {
    const exists = cartItems.find(item => item.id === product.id)
    if (exists) {
      setCartItems(cartItems.map(item => item.id === product.id ? { ...exists, qty: exists.qty + 1 } : item))
    } else {
      setCartItems([...cartItems, { ...product, qty: 1 }])
    }
    triggerToast(`✅ ${product.name} masuk keranjang!`)
  }

  const removeFromCart = (productId) => {
    setCartItems(cartItems.filter(item => item.id !== productId))
    triggerToast("🗑️ Barang dihapus")
  }

  const handleLogout = async () => {
    await supabase.auth.signOut()
    setView('home')
  }

  const totalPrice = cartItems.reduce((acc, curr) => acc + (curr.price * curr.qty), 0)

  // --- KOMPONEN UI ---
  const Navbar = () => (
    <nav className="bg-white/90 backdrop-blur-md shadow-sm sticky top-0 z-50 p-4 border-b">
      <div className="max-w-7xl mx-auto flex justify-between items-center">
        <h1 className="text-2xl font-black text-blue-600 italic cursor-pointer tracking-tighter" onClick={() => setView('home')}>SAM-STORE</h1>
        <div className="flex items-center gap-6">
          <button onClick={() => setView('profile')} className="w-10 h-10 rounded-full overflow-hidden border-2 border-blue-600 hover:scale-110 transition-all">
            {profile?.avatar_url ? <img src={profile.avatar_url} className="w-full h-full object-cover" /> : <span className="text-xl">👤</span>}
          </button>
          
          {/* TOMBOL HISTORY BARU */}
          <button onClick={() => setView('history')} className="relative p-2 text-gray-600 hover:text-blue-600" title="Pesanan Saya">
             <span className="text-2xl">📦</span>
          </button>

          <button onClick={() => setView('wishlist')} className="relative p-2 text-gray-600 hover:text-blue-600">
            <span className="text-2xl">🛍️</span>
            {wishlistItems.length > 0 && <span className="absolute -top-1 -right-1 bg-blue-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{wishlistItems.length}</span>}
          </button>
          <button onClick={() => setView('cart')} className="relative p-2 text-gray-600 hover:text-blue-600">
            <span className="text-2xl">🛒</span>
            {cartItems.length > 0 && <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">{cartItems.length}</span>}
          </button>
          <div className="h-6 w-[1px] bg-gray-200"></div>
          <button onClick={handleLogout} className="px-5 py-2 text-sm font-bold bg-red-50 text-red-600 rounded-xl hover:bg-red-100 transition-all">Keluar</button>
        </div>
      </div>
    </nav>
  )

  const Toast = () => (
    <div className={`fixed bottom-10 left-1/2 -translate-x-1/2 z-[100] transition-all duration-700 transform ${showToast ? 'translate-y-0 opacity-100 scale-100' : 'translate-y-20 opacity-0 scale-90'}`}>
      <div className="bg-white/90 backdrop-blur-xl border border-white/50 shadow-2xl px-8 py-5 rounded-[35px] flex items-center gap-5">
        <div className="bg-blue-600 text-white w-12 h-12 rounded-2xl flex items-center justify-center font-black animate-pulse">!</div>
        <div>
          <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest italic">Notifikasi J-Store</p>
          <p className="text-gray-900 font-bold text-sm tracking-tight">{toastMessage}</p>
        </div>
      </div>
    </div>
  )

  const RecommendationSection = ({ title }) => (
    <div className="mt-16 mb-8">
      <div className="flex items-center gap-2 mb-6">
        <h3 className="text-2xl font-black italic tracking-tighter text-gray-900 uppercase">
          {title} <span className="text-blue-600">🔥</span>
        </h3>
        <span className="bg-green-100 text-green-700 px-2 py-1 rounded text-[10px] font-bold uppercase tracking-widest border border-green-200">Rekomendasi Cerdas</span>
      </div>
      
      {recommendations.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {recommendations.map((item) => (
            <div key={item.id} className="bg-white p-4 rounded-[20px] border hover:border-blue-500 transition-all cursor-pointer group" onClick={() => {setSelectedProduct(item); setView('detail'); window.scrollTo(0,0)}}>
              <div className="h-32 w-full overflow-hidden rounded-[15px] mb-3 relative">
                <img src={item.image} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                <div className="absolute top-2 left-2 bg-red-500 text-white text-[8px] font-bold px-1.5 py-0.5 rounded">HEMAT 10%</div>
              </div>
              <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-1">{item.category}</p>
              <h4 className="font-bold text-gray-800 text-sm line-clamp-2 leading-tight mb-2 h-10">{item.name}</h4>
              <p className="text-blue-600 font-black">Rp {item.price.toLocaleString()}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-gray-400 italic">Belum ada rekomendasi saat ini.</p>
      )}
    </div>
  )

  if (!session) return <Auth />
  if (loading) return <div className="min-h-screen flex items-center justify-center font-black italic text-blue-600 animate-pulse text-3xl italic uppercase">SAM-STORE / WINSTON GROUP - LOADING...</div>

  // --- VIEW: HISTORY / PESANAN SAYA ---
  if (view === 'history') {
    return (
      <div className="min-h-screen bg-gray-50/50">
        <Navbar /><Toast />
        <div className="max-w-4xl mx-auto p-8 mt-10">
          <h2 className="text-4xl font-black tracking-tighter uppercase mb-10 italic">📦 Pesanan Saya</h2>
          
          {orders.length === 0 ? (
            <div className="bg-white p-20 rounded-[40px] text-center shadow-sm">
              <p className="text-gray-400 text-xl font-medium italic">Belum ada riwayat belanja.</p>
              <button onClick={() => setView('home')} className="mt-8 bg-blue-600 text-white px-10 py-4 rounded-2xl font-black italic">MULAI BELANJA</button>
            </div>
          ) : (
            <div className="space-y-6">
              {orders.map((order) => (
                <div key={order.id} className="bg-white rounded-[32px] p-8 border border-gray-100 shadow-sm hover:shadow-md transition-all">
                  <div className="flex justify-between items-center mb-6 border-b pb-4">
                    <div>
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest italic">Order ID</p>
                        <p className="font-black text-gray-800 italic text-sm">#{order.payment_details?.order_id || `SAM-${order.id}`}</p>
                    </div>
                    <div className="text-right">
                        <span className={`px-4 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${order.status === 'paid' ? 'bg-green-100 text-green-600' : 'bg-yellow-100 text-yellow-600'}`}>
                          {order.status === 'paid' ? 'LUNAS / PAID' : order.status}
                        </span>
                        <p className="text-[10px] text-gray-400 mt-1 italic">{new Date(order.created_at).toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit'})}</p>
                    </div>
                  </div>

                  <div className="space-y-4">
                     {order.items && Array.isArray(order.items) && order.items.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-4">
                           <div className="w-12 h-12 bg-gray-100 rounded-xl overflow-hidden">
                              <img src={item.image} className="w-full h-full object-cover" />
                           </div>
                           <div className="flex-grow">
                              <p className="font-bold text-gray-800 text-sm italic">{item.name}</p>
                              <p className="text-xs text-gray-500">{item.qty} x Rp {item.price.toLocaleString()}</p>
                           </div>
                        </div>
                     ))}
                  </div>

                  <div className="mt-6 pt-4 border-t flex justify-between items-center">
                     <p className="text-xs font-bold text-gray-400 italic">Total Belanja</p>
                     <p className="text-2xl font-black text-blue-600 tracking-tighter italic">Rp {order.total_price.toLocaleString()}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  // --- VIEW: PROFILE ---
  if (view === 'profile') {
    return (
      <div className="min-h-screen bg-gray-50/50">
        <Navbar /><Toast />
        <div className="max-w-4xl mx-auto p-8 mt-10">
          <div className="bg-white rounded-[50px] shadow-2xl overflow-hidden border border-gray-100">
            <div className="bg-blue-600 h-32 w-full"></div>
            <div className="px-12 pb-12">
              <div className="relative -mt-16 mb-8 flex justify-between items-end">
                <div className="w-32 h-32 bg-white rounded-[40px] p-2 shadow-xl overflow-hidden">
                  <img src={profile?.avatar_url || "https://ui-avatars.com/api/?name=" + (profile?.full_name || 'User')} className="w-full h-full object-cover rounded-[32px]" />
                </div>
                {!isEditing && (
                  <button onClick={() => { setIsEditing(true); setEditData({ username: profile?.username || '', full_name: profile?.full_name || '', avatar_url: profile?.avatar_url || '' }); }} className="bg-blue-600 text-white px-8 py-3 rounded-2xl font-black italic uppercase text-xs tracking-widest shadow-xl">Edit Profile</button>
                )}
              </div>

              {isEditing ? (
                <div className="space-y-6">
                  <h2 className="text-2xl font-black italic uppercase text-blue-600 mb-8 tracking-tighter">Update Data Member</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <input type="text" className="w-full bg-gray-50 rounded-2xl p-5 font-bold focus:ring-2 focus:ring-blue-600 outline-none" value={editData.full_name} onChange={(e) => setEditData({...editData, full_name: e.target.value})} placeholder="Nama Lengkap" />
                    <input type="text" className="w-full bg-gray-50 rounded-2xl p-5 font-bold focus:ring-2 focus:ring-blue-600 outline-none" value={editData.username} onChange={(e) => setEditData({...editData, username: e.target.value})} placeholder="Username" />
                  </div>
                  <input type="text" className="w-full bg-gray-50 rounded-2xl p-5 font-bold focus:ring-2 focus:ring-blue-600 outline-none" value={editData.avatar_url} onChange={(e) => setEditData({...editData, avatar_url: e.target.value})} placeholder="URL Foto Profil" />
                  <div className="flex gap-4 pt-6">
                    <button onClick={handleUpdateProfile} className="flex-grow bg-blue-600 text-white py-5 rounded-3xl font-black italic uppercase tracking-widest shadow-2xl">Simpan Perubahan</button>
                    <button onClick={() => setIsEditing(false)} className="px-10 bg-gray-100 text-gray-400 py-5 rounded-3xl font-black italic uppercase tracking-widest">Batal</button>
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  <div>
                    <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 italic">Member Identity</p>
                    <h2 className="text-6xl font-black text-gray-900 tracking-tighter italic uppercase leading-none">{profile?.full_name || "Guest Member"}</h2>
                  </div>
                  <div className="grid grid-cols-2 gap-8 pt-8 border-t">
                    <div>
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 italic">Username</p>
                      <p className="text-2xl font-black text-blue-600 italic tracking-tighter">@{profile?.username || "not_set"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1 italic">Email Status</p>
                      <p className="text-lg font-bold text-gray-700 tracking-tighter uppercase italic">{session.user.email}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // --- VIEW: WISHLIST ---
  if (view === 'wishlist') {
    return (
      <div className="min-h-screen bg-gray-50/50">
        <Navbar /><Toast />
        <div className="max-w-6xl mx-auto p-8 mt-10">
          <h2 className="text-4xl font-black tracking-tighter uppercase mb-10 italic">🛍️ Tote Bag Saya (Impian)</h2>
          {wishlistItems.length === 0 ? (
            <div className="bg-white p-20 rounded-[40px] text-center shadow-sm">
              <p className="text-gray-400 text-xl font-medium italic">Tote bag kamu masih kosong.</p>
              <button onClick={() => setView('home')} className="mt-8 bg-blue-600 text-white px-10 py-4 rounded-2xl font-black italic">LIHAT KATALOG</button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
              {wishlistItems.map((product) => (
                <div key={product.id} className="bg-white rounded-[40px] p-6 border border-gray-100 shadow-sm relative group italic">
                  <img src={product.image} className="w-full h-48 object-cover rounded-[30px] mb-4" />
                  <h3 className="font-black italic text-gray-800 tracking-tighter leading-tight">{product.name}</h3>
                  <p className="text-blue-600 font-black mb-4 italic">Rp {product.price.toLocaleString()}</p>
                  <div className="flex gap-2">
                    <button onClick={() => addToCart(product)} className="flex-grow bg-blue-600 text-white py-3 rounded-xl font-black text-[10px] italic">BELI</button>
                    <button onClick={() => removeFromWishlist(product.id)} className="p-3 bg-red-50 text-red-500 rounded-xl hover:bg-red-500 hover:text-white transition-all text-xs">🗑️</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  // --- VIEW: DETAIL ---
  if (view === 'detail' && selectedProduct) {
    return (
      <div className="min-h-screen bg-white">
        <Navbar /><Toast />
        <div className="max-w-6xl mx-auto p-8 mt-6 relative italic">
          <button onClick={() => setView('home')} className="absolute top-8 left-8 z-10 bg-white/80 backdrop-blur-md p-4 rounded-full shadow-lg border border-white hover:scale-110 transition-all">
             <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-6 h-6"><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" /></svg>
          </button>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-16">
            <div className="rounded-[50px] overflow-hidden shadow-2xl h-[550px] border bg-gray-50"><img src={selectedProduct.image} className="w-full h-full object-cover" /></div>
            <div className="flex flex-col justify-center">
              <span className="text-blue-600 font-black text-sm uppercase tracking-[0.2em] mb-4 italic leading-none">{selectedProduct.category}</span>
              <h1 className="text-6xl font-black text-gray-900 tracking-tighter mb-6 leading-none italic">{selectedProduct.name}</h1>
              <p className="text-4xl text-blue-600 font-black italic mb-10 tracking-tighter">Rp {selectedProduct.price.toLocaleString()}</p>
              <p className="text-gray-500 text-lg leading-relaxed italic border-l-4 border-blue-100 pl-6 mb-12">"{selectedProduct.desc}"</p>
              <div className="flex gap-4">
                <button onClick={() => addToCart(selectedProduct)} className="flex-grow bg-blue-600 text-white py-6 rounded-3xl font-black text-xl hover:bg-blue-700 shadow-2xl transition-all uppercase italic">+ Keranjang</button>
                <button onClick={() => addToWishlist(selectedProduct)} className="px-8 bg-blue-50 text-blue-600 rounded-3xl font-black text-3xl hover:bg-blue-100 transition-all">💖</button>
              </div>
            </div>
          </div>
          
          <div className="mt-20 border-t pt-10">
             <RecommendationSection title="Produk Sejenis" />
          </div>
        </div>
      </div>
    )
  }

  // --- VIEW: CART ---
  if (view === 'cart') {
    return (
      <div className="min-h-screen bg-gray-50/50">
        <Navbar /><Toast />
        <div className="max-w-6xl mx-auto p-8 mt-10 italic">
          <div className="flex items-center gap-4 mb-10 italic">
            <h2 className="text-4xl font-black tracking-tighter uppercase text-gray-900 leading-none">Keranjang</h2>
            <span className="bg-blue-600 text-white px-4 py-1 rounded-full text-xs font-bold">{cartItems.length} Produk</span>
          </div>
          {cartItems.length === 0 ? (
            <div className="bg-white p-20 rounded-[40px] text-center italic shadow-sm"><p className="text-gray-400 text-xl font-medium mb-8">Keranjang kosong nih.</p><button onClick={() => setView('home')} className="bg-blue-600 text-white px-10 py-4 rounded-2xl font-black uppercase italic">Mulai Belanja</button></div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
              <div className="lg:col-span-2 space-y-4">
                {cartItems.map(item => (
                  <div key={item.id} className="bg-white p-6 rounded-[32px] flex items-center justify-between border shadow-sm">
                    <div className="flex items-center gap-6">
                      <div className="w-24 h-24 rounded-2xl overflow-hidden"><img src={item.image} className="w-full h-full object-cover" /></div>
                      <div>
                        <h4 className="font-black text-xl italic">{item.name}</h4>
                        <p className="text-blue-600 font-black italic">Rp {item.price.toLocaleString()}</p>
                        <div className="flex gap-4 pt-2">
                           <span className="text-[10px] font-black bg-gray-100 px-3 py-1 rounded-full">QTY: {item.qty}</span>
                           <button onClick={() => removeFromCart(item.id)} className="text-[10px] font-black text-red-500 uppercase underline">Hapus</button>
                        </div>
                      </div>
                    </div>
                    <p className="font-black text-xl tracking-tighter">Rp {(item.price * item.qty).toLocaleString()}</p>
                  </div>
                ))}
              </div>
              <div className="bg-white p-8 rounded-[40px] shadow-xl border sticky top-28 italic h-fit">
                <h3 className="text-xs font-black text-gray-400 uppercase tracking-widest mb-8 border-b pb-4">Ringkasan</h3>
                <div className="flex justify-between text-gray-600 text-sm mb-8 font-bold"><span>Total Produk</span><span>Rp {totalPrice.toLocaleString()}</span></div>
                <div className="pt-6 border-t mb-8">
                  <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">Total Bayar</p>
                  <p className="text-3xl font-black text-blue-600 tracking-tighter">Rp {totalPrice.toLocaleString()}</p>
                </div>
                <button 
                  onClick={handlePayment} 
                  className="w-full bg-gray-900 text-white py-5 rounded-2xl font-black text-lg uppercase italic shadow-lg hover:bg-blue-600 transition-all active:scale-95"
                >
                  Bayar Sekarang
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    )
  }

  // --- VIEW: HOME ---
  return (
    <div className="min-h-screen bg-gray-50 italic">
      <Navbar /><Toast />
      <main className="max-w-7xl mx-auto p-8">
        <div className="relative h-[400px] md:h-[500px] w-full overflow-hidden rounded-[40px] mb-16 shadow-2xl group">
          <img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1200" className="w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105" />
          <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/20 to-transparent flex flex-col justify-center px-12 text-white">
            <span className="bg-blue-600 w-fit px-4 py-1 rounded-full text-[10px] font-black mb-4 tracking-widest uppercase italic">WINSTON GROUP</span>
            <h2 className="text-5xl md:text-7xl font-black leading-none max-w-xl italic tracking-tighter uppercase leading-none">Gaya Mewah <br/> Tanpa Mahal.</h2>
            <button onClick={() => window.scrollTo({ top: 600, behavior: 'smooth' })} className="mt-10 bg-white text-blue-600 px-10 py-4 rounded-2xl font-black w-fit hover:bg-blue-50 transition-all uppercase italic shadow-xl">Belanja →</button>
          </div>
        </div>

        <RecommendationSection title="Pilihan Buat Kamu" />

        <div className="flex flex-col md:flex-row md:items-center justify-between mb-12 gap-6 italic">
          <h3 className="text-4xl font-black italic tracking-tighter text-gray-900 uppercase underline decoration-blue-600 decoration-8 underline-offset-8 leading-none">Katalog</h3>
          <div className="flex gap-2 overflow-x-auto pb-2 no-scrollbar">
            {['Semua', 'Sepatu', 'Pakaian', 'Aksesoris', 'Gadget'].map(cat => (
              <button key={cat} onClick={() => setSelectedCategory(cat)} className={`px-6 py-2 rounded-xl text-[10px] font-black transition-all uppercase tracking-widest ${selectedCategory === cat ? 'bg-blue-600 text-white shadow-xl' : 'bg-white text-gray-400 border hover:text-blue-600'}`}>{cat}</button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {(selectedCategory === 'Semua' ? products : products.filter(p => p.category === selectedCategory)).map((product) => (
            <div key={product.id} className="bg-white rounded-[40px] overflow-hidden border hover:shadow-2xl transition-all group cursor-pointer flex flex-col h-full relative italic">
              <div onClick={() => {setSelectedProduct(product); setView('detail'); window.scrollTo(0,0)}} className="h-64 overflow-hidden relative">
                <img src={product.image} className="w-full h-full object-cover group-hover:scale-110 transition-all duration-700" />
                <div className="absolute top-5 left-5 bg-white/90 backdrop-blur px-3 py-1 rounded-full text-[8px] font-black text-blue-600 uppercase italic leading-none">{product.category}</div>
              </div>
              <button onClick={(e) => { e.stopPropagation(); addToWishlist(product); }} className="absolute top-5 right-5 bg-white w-10 h-10 rounded-full flex items-center justify-center shadow-lg hover:scale-110 transition-all z-10">💖</button>
              <div className="p-8 text-center flex-grow flex flex-col justify-between" onClick={() => {setSelectedProduct(product); setView('detail'); window.scrollTo(0,0)}}>
                <div>
                  <h3 className="text-lg font-black text-gray-800 tracking-tighter italic leading-tight">{product.name}</h3>
                  <p className="text-blue-600 font-black text-xl mt-2 tracking-tighter italic leading-none">Rp {product.price.toLocaleString()}</p>
                </div>
                <div className="mt-6 text-[9px] font-black text-gray-300 tracking-[0.3em] uppercase group-hover:text-blue-600 transition-colors">Lihat Detail →</div>
              </div>
            </div>
          ))}
        </div>
      </main>
      <footer className="text-center py-20 text-gray-300 font-black italic tracking-widest text-[10px] uppercase border-t mt-20">© 2025 SAM-STORE / WINSTON GROUP</footer>
    </div>
  )
}

export default App