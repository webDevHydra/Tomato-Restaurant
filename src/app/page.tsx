"use client";

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Store, User, Moon, Sun, Plus, Edit2, Trash2, X, LogOut, Bell, Check, Clock, Package, Image as ImageIcon, Leaf } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import { ImageWithFallback } from "../components/figma/ImageWithFallback";

// Default food images
const DEFAULT_FOOD_IMAGES = [
  'https://images.unsplash.com/photo-1673842396282-52a2b968df62?w=400',
  'https://images.unsplash.com/photo-1714611626323-5ba6204453be?w=400',
  'https://images.unsplash.com/photo-1585032226651-759b368d7246?w=400',
  'https://images.unsplash.com/photo-1607257882338-70f7dd2ae344?w=400',
  'https://images.unsplash.com/photo-1654458804670-2f4f26ab3154?w=400',
  'https://images.unsplash.com/photo-1640082380928-2f7079392823?w=400'
];

interface User {
  id: string;
  restaurantName: string;
  email: string;
  phone: string;
  cuisine: string;
}

interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  image?: string;
  category: string;
  isVeg: boolean;
  restaurantId: string;
}

interface Order {
  id: string;
  restaurantId: string;
  restaurantName: string;
  items: Array<MenuItem & { quantity: number }>;
  total: number;
  status: 'pending' | 'accepted' | 'preparing' | 'ready' | 'picked_up' | 'delivered' | 'cancelled';
  createdAt: string;
  deliveryAddress: string;
  customerId: string;
  customerName: string;
  deliveryPartnerId?: string;
}

// pick backend from env (same global rule)
const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:4000';

export default function RestaurantApp() {
  const [darkMode, setDarkMode] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [showAddItem, setShowAddItem] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [activeTab, setActiveTab] = useState<'menu' | 'orders'>('orders');
  const [selectedImage, setSelectedImage] = useState<string>('');

  // Auth form state
  const [authForm, setAuthForm] = useState({
    restaurantName: '',
    email: '',
    phone: '',
    cuisine: '',
    password: ''
  });

  // Menu item form state
  const [itemForm, setItemForm] = useState({
    name: '',
    description: '',
    price: '',
    category: '',
    isVeg: true,
    image: ''
  });

  // Helpers
  const normalizeId = (id: any) => String(id ?? '');

  async function safeFetch(url: string, opts: RequestInit = {}) {
    console.log('[fetch] →', opts.method || 'GET', url);
    try {
      const res = await fetch(url, opts);
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const body = await res.json();
        if (!res.ok) throw { status: res.status, body };
        return body;
      } else {
        const text = await res.text();
        if (!res.ok) throw { status: res.status, body: text };
        return text;
      }
    } catch (err: any) {
      console.error('[fetch] error', err);
      throw err;
    }
  }

  useEffect(() => {
    // load persisted
    const savedUser = localStorage.getItem('restaurant_user');
    const savedMenuItems = localStorage.getItem('restaurant_menu');
    const savedOrders = localStorage.getItem('restaurant_orders');
    const savedTheme = localStorage.getItem('restaurant_theme');

    if (savedUser) {
      const parsed = JSON.parse(savedUser);
      setUser(parsed);
    }
    if (savedMenuItems) setMenuItems(JSON.parse(savedMenuItems));
    if (savedOrders) setOrders(JSON.parse(savedOrders));
    if (savedTheme) setDarkMode(savedTheme === 'dark');

    // connect socket
    const newSocket = io(BACKEND, { autoConnect: true, transports: ['websocket', 'polling'] });
    setSocket(newSocket);

    newSocket.on('connect', () => {
      console.log('[RESTAURANT SOCKET] connected', newSocket.id);
      // if we already have a saved user, join immediately
      try {
        const saved = localStorage.getItem('restaurant_user');
        if (saved) {
          const u = JSON.parse(saved);
          if (u && u.id) {
            console.log('[RESTAURANT SOCKET] emitting join', { type: 'restaurant', id: normalizeId(u.id) });
            newSocket.emit('join', { type: 'restaurant', id: normalizeId(u.id) });
          }
        }
      } catch (err) {
        console.warn('[RESTAURANT SOCKET] join-after-connect failed', err);
      }
    });

    newSocket.on('connect_error', (err: any) => {
      console.error('[RESTAURANT SOCKET] connect_error', err);
    });

    // When backend sends a new order (either broadcast or to room)
    newSocket.on('new_order', (order: Order) => {
      console.log('[RESTAURANT SOCKET] new_order received', order?.id);
      try {
        const saved = localStorage.getItem('restaurant_user');
        if (saved) {
          const u = JSON.parse(saved);
          if (order.restaurantId === String(u.id)) {
            setOrders(prev => {
              const updated = [order, ...prev];
              localStorage.setItem('restaurant_orders', JSON.stringify(updated));
              return updated;
            });
          } else {
            console.log('[RESTAURANT SOCKET] new_order for other restaurant', order.restaurantId);
          }
        } else {
          console.warn('[RESTAURANT SOCKET] new_order received but no saved restaurant_user');
        }
      } catch (err) {
        console.error('[RESTAURANT SOCKET] new_order handler error', err);
      }
    });

    // initial hydration of orders for this restaurant (optional)
    newSocket.on('order:initial', (serverOrders: Order[]) => {
      console.log('[RESTAURANT SOCKET] order:initial', serverOrders?.length ?? 0);
      if (Array.isArray(serverOrders)) {
        // filter only orders for this restaurant (defensive)
        const saved = localStorage.getItem('restaurant_user');
        if (saved) {
          const u = JSON.parse(saved);
          const my = serverOrders.filter(o => String(o.restaurantId) === String(u.id));
          setOrders(my);
          localStorage.setItem('restaurant_orders', JSON.stringify(my));
        } else {
          setOrders(serverOrders);
          localStorage.setItem('restaurant_orders', JSON.stringify(serverOrders));
        }
      }
    });

    // status updates coming from backend
    newSocket.on('order_status_updated', (updatedOrder: Order) => {
      console.log('[RESTAURANT SOCKET] order_status_updated', updatedOrder?.id, updatedOrder?.status);
      setOrders(prev => {
        const updated = prev.map(o => o.id === updatedOrder.id ? updatedOrder : o);
        localStorage.setItem('restaurant_orders', JSON.stringify(updated));
        return updated;
      });
    });

    // restaurants_updated (optional)
    newSocket.on('restaurants_updated', (data: any) => {
      console.log('[RESTAURANT SOCKET] restaurants_updated', data?.length ?? 'n/a');
    });

    return () => {
      console.log('[RESTAURANT SOCKET] disconnecting');
      newSocket.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    localStorage.setItem('restaurant_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // When menu items change, persist in localStorage and sync to backend (REST and socket)
  useEffect(() => {
    if (!user) return;
    localStorage.setItem('restaurant_menu', JSON.stringify(menuItems));

    // try socket emit for quick broadcast
    if (socket && socket.connected) {
      console.log('[RESTAURANT] emitting restaurant_menu_updated', { id: user.id, menuLength: menuItems.length });
      socket.emit('restaurant_menu_updated', {
        id: user.id,
        name: user.restaurantName,
        cuisine: user.cuisine,
        rating: 4.5,
        deliveryTime: '30-40 min',
        isOpen: true,
        menuItems
      });
    }

    // Also persist via REST endpoint (if your backend implements it)
    (async () => {
      try {
        const url = `${BACKEND}/restaurants/${normalizeId(user.id)}/menu`;
        await safeFetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ menuItems })
        });
        console.log('[RESTAURANT] menu saved to backend via REST');
      } catch (err) {
        // ignore, but logged
        console.warn('[RESTAURANT] failed save menu via REST', err);
      }
    })();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuItems, user, socket]);

  // --- Auth (signup uses backend POST /restaurants; login queries backend for email) ---
  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();

    if (authMode === 'signup') {
      // create restaurant via backend REST so server returns canonical ID
      try {
        const payload = {
          name: authForm.restaurantName,
          cuisine: authForm.cuisine,
          email: authForm.email,
          phone: authForm.phone,
          // optional fields
        };
        console.log('[RESTAURANT] signing up, POST /restaurants', payload);
        const created: any = await safeFetch(`${BACKEND}/restaurants`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        // Expect created to include id and other fields
        const newUser: User = {
          id: normalizeId(created.id || created._id || Date.now().toString()),
          restaurantName: created.name || payload.name,
          email: created.email || payload.email,
          phone: created.phone || payload.phone,
          cuisine: created.cuisine || payload.cuisine || 'Multi-cuisine'
        };

        setUser(newUser);
        localStorage.setItem('restaurant_user', JSON.stringify(newUser));
        setShowAuth(false);
        setAuthForm({ restaurantName: '', email: '', phone: '', cuisine: '', password: '' });

        // emit join to socket
        if (socket && socket.connected) {
          console.log('[RESTAURANT SOCKET] join after signup', newUser.id);
          socket.emit('join', { type: 'restaurant', id: normalizeId(newUser.id) });
        }
      } catch (err) {
        console.error('[RESTAURANT] signup failed', err);
        alert('Signup failed — check backend logs/console.');
      }
    } else {
      // Login: try to find restaurant by email via GET /restaurants
      try {
        console.log('[RESTAURANT] login lookup email=', authForm.email);
        const all: any[] = await safeFetch(`${BACKEND}/restaurants`);
        const found = all.find(r => String(r.email) === String(authForm.email));
        if (!found) {
          alert('No restaurant found with this email. Please register first.');
          return;
        }
        const logged: User = {
          id: normalizeId(found.id || found._id),
          restaurantName: found.name || found.restaurantName || authForm.email.split('@')[0],
          email: found.email,
          phone: found.phone || '',
          cuisine: found.cuisine || 'Multi-cuisine'
        };
        setUser(logged);
        localStorage.setItem('restaurant_user', JSON.stringify(logged));
        setShowAuth(false);
        setAuthForm({ restaurantName: '', email: '', phone: '', cuisine: '', password: '' });

        // join socket room
        if (socket && socket.connected) {
          console.log('[RESTAURANT SOCKET] join after login', logged.id);
          socket.emit('join', { type: 'restaurant', id: normalizeId(logged.id) });
        }
      } catch (err) {
        console.error('[RESTAURANT] login failed', err);
        alert('Login failed — check backend connectivity.');
      }
    }
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem('restaurant_user');
    setMenuItems([]);
    setOrders([]);
    localStorage.removeItem('restaurant_menu');
    localStorage.removeItem('restaurant_orders');
    // optionally notify backend
    if (socket && socket.connected) {
      console.log('[RESTAURANT SOCKET] leaving (logout)');
      // no specific leave required; server will handle disconnect/idle
    }
  };

  const handleAddItem = () => {
    if (!user) {
      alert('Please login/register first');
      return;
    }
    if (!itemForm.name || !itemForm.price || !itemForm.category) {
      alert('Please fill all required fields');
      return;
    }

    const newItem: MenuItem = {
      id: Date.now().toString(),
      name: itemForm.name,
      description: itemForm.description,
      price: parseFloat(itemForm.price),
      image: itemForm.image || selectedImage,
      category: itemForm.category,
      isVeg: itemForm.isVeg,
      restaurantId: normalizeId(user.id)
    };

    setMenuItems(prev => [...prev, newItem]);
    setItemForm({ name: '', description: '', price: '', category: '', isVeg: true, image: '' });
    setSelectedImage('');
    setShowAddItem(false);
  };

  const handleUpdateItem = () => {
    if (!editingItem) return;
    
    const updatedItem: MenuItem = {
      ...editingItem,
      name: itemForm.name,
      description: itemForm.description,
      price: parseFloat(itemForm.price),
      image: itemForm.image || selectedImage,
      category: itemForm.category,
      isVeg: itemForm.isVeg
    };

    setMenuItems(prev => prev.map(item => item.id === editingItem.id ? updatedItem : item));
    setEditingItem(null);
    setItemForm({ name: '', description: '', price: '', category: '', isVeg: true, image: '' });
    setSelectedImage('');
  };

  const handleDeleteItem = (itemId: string) => {
    if (confirm('Are you sure you want to delete this item?')) {
      setMenuItems(prev => prev.filter(item => item.id !== itemId));
    }
  };

  const handleEditItem = (item: MenuItem) => {
    setEditingItem(item);
    setItemForm({
      name: item.name,
      description: item.description,
      price: item.price.toString(),
      category: item.category,
      isVeg: item.isVeg,
      image: item.image || ''
    });
    setSelectedImage(item.image || '');
    setShowAddItem(true);
  };

  const updateOrderStatus = (orderId: string, status: Order['status']) => {
    const updatedOrders = orders.map(order => 
      order.id === orderId ? { ...order, status } : order
    );
    setOrders(updatedOrders);
    localStorage.setItem('restaurant_orders', JSON.stringify(updatedOrders));

    // Emit status update to server (emit both common names for compatibility)
    if (socket && socket.connected) {
      const updatedOrder = updatedOrders.find(o => o.id === orderId);
      if (updatedOrder) {
        console.log('[RESTAURANT SOCKET] emitting order:response & order_status_updated', updatedOrder.id, status);
        socket.emit('order:response', { orderId: updatedOrder.id, restaurantId: updatedOrder.restaurantId, status });
        socket.emit('order_status_updated', updatedOrder);
      }
    }

    // Also try a REST notify (optional)
    (async () => {
      try {
        await safeFetch(`${BACKEND}/orders/${orderId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status })
        });
      } catch (err) {
        // backend may not implement; ignore
      }
    })();
  };

  const pendingOrders = orders.filter(o => o.status === 'pending');
  const activeOrders = orders.filter(o => ['accepted', 'preparing', 'ready', 'picked_up'].includes(o.status));
  const completedOrders = orders.filter(o => ['delivered', 'cancelled'].includes(o.status));

  // -----------------------
  // UI (mostly unchanged, only wiring kept consistent)
  // -----------------------
  return (
    <div className={darkMode ? 'dark' : ''}>
      <div className="min-h-screen bg-gradient-to-br from-purple-50 via-white to-pink-50 dark:from-gray-900 dark:via-gray-800 dark:to-gray-900 transition-colors duration-500">
        
        {/* Header */}
        <motion.header 
          initial={{ y: -100 }}
          animate={{ y: 0 }}
          className="sticky top-0 z-50 bg-white/80 dark:bg-gray-800/80 backdrop-blur-xl border-b border-purple-200 dark:border-gray-700 shadow-lg"
        >
          <div className="max-w-7xl mx-auto px-4 py-4 flex items-center justify-between">
            <motion.div 
              whileHover={{ scale: 1.05 }}
              className="flex items-center gap-3"
            >
              <div className="w-12 h-12 bg-gradient-to-br from-purple-500 to-pink-600 rounded-2xl flex items-center justify-center shadow-lg">
                <Store className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="font-black text-transparent bg-clip-text bg-gradient-to-r from-purple-600 to-pink-600 dark:from-purple-400 dark:to-pink-400">Tomato</h1>
                <p className="text-xs text-gray-500 dark:text-gray-400">Restaurant Partner</p>
              </div>
            </motion.div>

            <div className="flex items-center gap-3">
              <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => setDarkMode(!darkMode)}
                className="p-2.5 rounded-xl bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 transition-all"
              >
                {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </motion.button>

              <motion.button
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.9 }}
                className="p-2.5 rounded-xl bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600 transition-all relative"
              >
                <Bell className="w-5 h-5" />
                {pendingOrders.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center animate-pulse">{pendingOrders.length}</span>
                )}
              </motion.button>

              {user ? (
                <div className="flex items-center gap-2">
                  <motion.div 
                    whileHover={{ scale: 1.05 }}
                    className="flex items-center gap-2 bg-gradient-to-r from-purple-500 to-pink-600 text-white px-4 py-2 rounded-xl shadow-lg"
                  >
                    <Store className="w-4 h-4" />
                    <span className="text-sm">{user.restaurantName}</span>
                  </motion.div>
                  <motion.button
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    onClick={handleLogout}
                    className="p-2.5 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 hover:bg-red-200 dark:hover:bg-red-900/50 transition-all"
                  >
                    <LogOut className="w-5 h-5" />
                  </motion.button>
                </div>
              ) : (
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => setShowAuth(true)}
                  className="flex items-center gap-2 bg-gradient-to-r from-purple-500 to-pink-600 text-white px-6 py-2.5 rounded-xl hover:from-purple-600 hover:to-pink-700 transition-all shadow-lg shadow-purple-500/50"
                >
                  <User className="w-4 h-4" />
                  <span>Login</span>
                </motion.button>
              )}
            </div>
          </div>
        </motion.header>

        {/* Main Content */}
        {user ? (
          <main className="max-w-7xl mx-auto px-4 py-8">
            {/* Tabs */}
            <div className="flex items-center gap-4 mb-8">
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setActiveTab('orders')}
                className={`px-6 py-3 rounded-xl transition-all ${
                  activeTab === 'orders'
                    ? 'bg-gradient-to-r from-purple-500 to-pink-600 text-white shadow-lg shadow-purple-500/50'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
                }`}
              >
                Orders {orders.length > 0 && `(${orders.length})`}
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => setActiveTab('menu')}
                className={`px-6 py-3 rounded-xl transition-all ${
                  activeTab === 'menu'
                    ? 'bg-gradient-to-r from-purple-500 to-pink-600 text-white shadow-lg shadow-purple-500/50'
                    : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300'
                }`}
              >
                Menu {menuItems.length > 0 && `(${menuItems.length})`}
              </motion.button>
            </div>

            {/* Orders Tab */}
            {activeTab === 'orders' && (
              <div className="space-y-8">
                {/* Pending / Active / Completed render as before */}
                {/* ... (UI code unchanged) ... */}
                {pendingOrders.length > 0 && (
                  <div>
                    <h2 className="text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                      <Bell className="w-6 h-6 text-red-500 animate-pulse" />
                      New Orders
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {pendingOrders.map((order, idx) => (
                        <motion.div
                          key={order.id}
                          initial={{ opacity: 0, scale: 0.9 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ delay: idx * 0.05 }}
                          className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-xl border-2 border-red-200 dark:border-red-900/50"
                        >
                          <div className="flex items-start justify-between mb-4">
                            <div>
                              <h3 className="text-gray-900 dark:text-white mb-1">Order #{order.id.slice(-6)}</h3>
                              <p className="text-sm text-gray-500 dark:text-gray-400">{order.customerName}</p>
                              <p className="text-xs text-gray-400 dark:text-gray-500">{new Date(order.createdAt).toLocaleString()}</p>
                            </div>
                            <span className="px-3 py-1 rounded-full text-xs bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 animate-pulse">
                              New
                            </span>
                          </div>

                          <div className="space-y-2 mb-4">
                            {order.items.map(item => (
                              <div key={item.id} className="flex items-center justify-between text-sm">
                                <span className="text-gray-600 dark:text-gray-400">{item.quantity}x {item.name}</span>
                                <span className="text-gray-900 dark:text-white">₹{item.price * item.quantity}</span>
                              </div>
                            ))}
                          </div>

                          <div className="border-t border-gray-200 dark:border-gray-700 pt-3 mb-4">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-gray-900 dark:text-white">Total</span>
                              <span className="text-purple-600 dark:text-purple-400">₹{order.total}</span>
                            </div>
                            <p className="text-sm text-gray-500 dark:text-gray-400">📍 {order.deliveryAddress}</p>
                          </div>

                          <div className="flex gap-2">
                            <motion.button
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => updateOrderStatus(order.id, 'accepted')}
                              className="flex-1 bg-gradient-to-r from-green-500 to-emerald-600 text-white px-4 py-2 rounded-xl hover:from-green-600 hover:to-emerald-700 transition-all shadow-lg flex items-center justify-center gap-2"
                            >
                              <Check className="w-4 h-4" />
                              Accept
                            </motion.button>
                            <motion.button
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              onClick={() => updateOrderStatus(order.id, 'cancelled')}
                              className="flex-1 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 px-4 py-2 rounded-xl hover:bg-red-200 dark:hover:bg-red-900/50 transition-all flex items-center justify-center gap-2"
                            >
                              <X className="w-4 h-4" />
                              Reject
                            </motion.button>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Active / Completed lists (same approach) */}
                {activeOrders.length > 0 && (
                  <div>
                    <h2 className="text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                      <Clock className="w-6 h-6 text-orange-500" />
                      Active Orders
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {activeOrders.map((order, idx) => (
                        <motion.div
                          key={order.id}
                          initial={{ opacity: 0, y: 20 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: idx * 0.05 }}
                          className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-xl border border-purple-100 dark:border-gray-700"
                        >
                          <div className="flex items-start justify-between mb-4">
                            <div>
                              <h3 className="text-gray-900 dark:text-white mb-1">Order #{order.id.slice(-6)}</h3>
                              <p className="text-sm text-gray-500 dark:text-gray-400">{order.customerName}</p>
                              <p className="text-xs text-gray-400 dark:text-gray-500">{new Date(order.createdAt).toLocaleString()}</p>
                            </div>
                            <span className={`px-3 py-1 rounded-full text-xs ${
                              order.status === 'accepted' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' :
                              order.status === 'preparing' ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400' :
                              order.status === 'ready' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' :
                              'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400'
                            }`}>
                              {order.status.replace('_', ' ')}
                            </span>
                          </div>

                          <div className="space-y-2 mb-4">
                            {order.items.map(item => (
                              <div key={item.id} className="flex items-center justify-between text-sm">
                                <span className="text-gray-600 dark:text-gray-400">{item.quantity}x {item.name}</span>
                                <span className="text-gray-900 dark:text-white">₹{item.price * item.quantity}</span>
                              </div>
                            ))}
                          </div>

                          <div className="border-t border-gray-200 dark:border-gray-700 pt-3 mb-4">
                            <div className="flex items-center justify-between">
                              <span className="text-gray-900 dark:text-white">Total</span>
                              <span className="text-purple-600 dark:text-purple-400">₹{order.total}</span>
                            </div>
                          </div>

                          <div className="flex gap-2">
                            {order.status === 'accepted' && (
                              <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.98 }}
                                onClick={() => updateOrderStatus(order.id, 'preparing')}
                                className="flex-1 bg-gradient-to-r from-orange-500 to-red-600 text-white px-4 py-2 rounded-xl hover:from-orange-600 hover:to-red-700 transition-all shadow-lg"
                              >
                                Start Preparing
                              </motion.button>
                            )}
                            {order.status === 'preparing' && (
                              <motion.button
                                whileHover={{ scale: 1.02 }}
                                whileTap={{ scale: 0.98 }}
                                onClick={() => updateOrderStatus(order.id, 'ready')}
                                className="flex-1 bg-gradient-to-r from-green-500 to-emerald-600 text-white px-4 py-2 rounded-xl hover:from-green-600 hover:to-emerald-700 transition-all shadow-lg"
                              >
                                Mark Ready
                              </motion.button>
                            )}
                            {order.status === 'ready' && (
                              <div className="flex-1 text-center text-green-600 dark:text-green-400 py-2">
                                Waiting for delivery partner...
                              </div>
                            )}
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}

                {completedOrders.length > 0 && (
                  <div>
                    <h2 className="text-gray-900 dark:text-white mb-4 flex items-center gap-2">
                      <Package className="w-6 h-6 text-gray-500" />
                      Completed Orders
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {completedOrders.map((order, idx) => (
                        <motion.div
                          key={order.id}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: idx * 0.03 }}
                          className="bg-white dark:bg-gray-800 rounded-2xl p-4 shadow-lg border border-gray-100 dark:border-gray-700"
                        >
                          <div className="flex items-start justify-between mb-3">
                            <div>
                              <h4 className="text-gray-900 dark:text-white text-sm mb-1">Order #{order.id.slice(-6)}</h4>
                              <p className="text-xs text-gray-500 dark:text-gray-400">{order.customerName}</p>
                            </div>
                            <span className={`px-2 py-1 rounded-full text-xs ${
                              order.status === 'delivered' 
                                ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                                : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                            }`}>
                              {order.status}
                            </span>
                          </div>
                          <div className="text-purple-600 dark:text-purple-400 text-sm">₹{order.total}</div>
                        </motion.div>
                      ))}
                    </div>
                  </div>
                )}

                {orders.length === 0 && (
                  <div className="text-center py-20">
                    <Package className="w-20 h-20 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
                    <h3 className="text-xl text-gray-900 dark:text-white mb-2">No Orders Yet</h3>
                    <p className="text-gray-500 dark:text-gray-400">Orders will appear here when customers place them</p>
                  </div>
                )}
              </div>
            )}

            {/* Menu Tab */}
            {activeTab === 'menu' && (
              <div>
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-gray-900 dark:text-white">Menu Items</h2>
                  <motion.button
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setShowAddItem(true)}
                    className="flex items-center gap-2 bg-gradient-to-r from-purple-500 to-pink-600 text-white px-6 py-3 rounded-xl hover:from-purple-600 hover:to-pink-700 transition-all shadow-lg shadow-purple-500/50"
                  >
                    <Plus className="w-5 h-5" />
                    Add Item
                  </motion.button>
                </div>

                {menuItems.length === 0 ? (
                  <div className="text-center py-20">
                    <Package className="w-20 h-20 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
                    <h3 className="text-xl text-gray-900 dark:text-white mb-2">No Menu Items</h3>
                    <p className="text-gray-500 dark:text-gray-400 mb-6">Start adding items to your menu</p>
                    <motion.button
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => setShowAddItem(true)}
                      className="bg-gradient-to-r from-purple-500 to-pink-600 text-white px-6 py-3 rounded-xl hover:from-purple-600 hover:to-pink-700 transition-all shadow-lg"
                    >
                      Add Your First Item
                    </motion.button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {menuItems.map((item, idx) => (
                      <motion.div
                        key={item.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.05 }}
                        whileHover={{ y: -8 }}
                        className="bg-white dark:bg-gray-800 rounded-2xl overflow-hidden shadow-lg border border-purple-100 dark:border-gray-700 group"
                      >
                        <div className="relative h-48 overflow-hidden">
                          {item.image ? (
                            <ImageWithFallback
                              src={item.image}
                              alt={item.name}
                              className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-purple-400 to-pink-500 flex items-center justify-center">
                              <ImageIcon className="w-20 h-20 text-white opacity-50" />
                            </div>
                          )}
                          {item.isVeg && (
                            <div className="absolute top-3 left-3 w-8 h-8 bg-green-500 rounded-lg flex items-center justify-center shadow-lg">
                              <Leaf className="w-5 h-5 text-white" />
                            </div>
                          )}
                        </div>
                        <div className="p-4">
                          <h3 className="text-gray-900 dark:text-white mb-2">{item.name}</h3>
                          <p className="text-sm text-gray-600 dark:text-gray-400 mb-3 line-clamp-2">{item.description}</p>
                          <div className="flex items-center justify-between mb-4">
                            <span className="text-purple-600 dark:text-purple-400">₹{item.price}</span>
                            <span className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-3 py-1 rounded-full">{item.category}</span>
                          </div>
                          <div className="flex gap-2">
                            <motion.button
                              whileHover={{ scale: 1.05 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => handleEditItem(item)}
                              className="flex-1 flex items-center justify-center gap-2 bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 px-3 py-2 rounded-xl hover:bg-purple-200 dark:hover:bg-purple-900/50 transition-all"
                            >
                              <Edit2 className="w-4 h-4" />
                              Edit
                            </motion.button>
                            <motion.button
                              whileHover={{ scale: 1.05 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => handleDeleteItem(item.id)}
                              className="flex-1 flex items-center justify-center gap-2 bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400 px-3 py-2 rounded-xl hover:bg-red-200 dark:hover:bg-red-900/50 transition-all"
                            >
                              <Trash2 className="w-4 h-4" />
                              Delete
                            </motion.button>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </main>
        ) : (
          <div className="max-w-md mx-auto px-4 py-20 text-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-white dark:bg-gray-800 rounded-3xl p-8 shadow-2xl"
            >
              <div className="w-20 h-20 bg-gradient-to-br from-purple-500 to-pink-600 rounded-3xl mx-auto mb-6 flex items-center justify-center">
                <Store className="w-10 h-10 text-white" />
              </div>
              <h2 className="text-gray-900 dark:text-white mb-3">Welcome to FoodHub</h2>
              <p className="text-gray-600 dark:text-gray-400 mb-6">Register your restaurant to start receiving orders</p>
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setShowAuth(true)}
                className="w-full bg-gradient-to-r from-purple-500 to-pink-600 text-white px-6 py-3 rounded-xl hover:from-purple-600 hover:to-pink-700 transition-all shadow-lg shadow-purple-500/50"
              >
                Get Started
              </motion.button>
            </motion.div>
          </div>
        )}

        {/* Add/Edit Item Modal (unchanged UI, same handlers) */}
        <AnimatePresence>
          {(showAddItem || editingItem) && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => {
                  setShowAddItem(false);
                  setEditingItem(null);
                  setItemForm({ name: '', description: '', price: '', category: '', isVeg: true, image: '' });
                  setSelectedImage('');
                }}
                className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.9, opacity: 0 }}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white dark:bg-gray-800 rounded-3xl p-8 max-w-2xl w-full shadow-2xl max-h-[90vh] overflow-y-auto"
                >
                  <h2 className="text-gray-900 dark:text-white mb-6">{editingItem ? 'Edit Item' : 'Add New Item'}</h2>
                  
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Item Name *</label>
                      <input
                        type="text"
                        value={itemForm.name}
                        onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                        placeholder="e.g., Margherita Pizza"
                        className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Description</label>
                      <textarea
                        value={itemForm.description}
                        onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                        placeholder="Describe your dish..."
                        rows={3}
                        className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Price (₹) *</label>
                        <input
                          type="number"
                          value={itemForm.price}
                          onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })}
                          placeholder="0"
                          className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                        />
                      </div>

                      <div>
                        <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Category *</label>
                        <input
                          type="text"
                          value={itemForm.category}
                          onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                          placeholder="e.g., Pizza, Dessert"
                          className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Type</label>
                      <div className="flex gap-4">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            checked={itemForm.isVeg}
                            onChange={() => setItemForm({ ...itemForm, isVeg: true })}
                            className="w-5 h-5 text-green-500 focus:ring-green-500"
                          />
                          <span className="text-gray-900 dark:text-white flex items-center gap-1">
                            <Leaf className="w-4 h-4 text-green-500" />
                            Vegetarian
                          </span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="radio"
                            checked={!itemForm.isVeg}
                            onChange={() => setItemForm({ ...itemForm, isVeg: false })}
                            className="w-5 h-5 text-red-500 focus:ring-red-500"
                          />
                          <span className="text-gray-900 dark:text-white">Non-Vegetarian</span>
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Image URL (Optional)</label>
                      <input
                        type="url"
                        value={itemForm.image}
                        onChange={(e) => {
                          setItemForm({ ...itemForm, image: e.target.value });
                          setSelectedImage(e.target.value);
                        }}
                        placeholder="https://example.com/image.jpg"
                        className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-sm text-gray-600 dark:text-gray-400 mb-3">Or select a default image:</label>
                      <div className="grid grid-cols-3 gap-3">
                        {DEFAULT_FOOD_IMAGES.map((img, idx) => (
                          <motion.div
                            key={idx}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => {
                              setSelectedImage(img);
                              setItemForm({ ...itemForm, image: img });
                            }}
                            className={`relative h-24 rounded-xl overflow-hidden cursor-pointer border-4 transition-all ${
                              selectedImage === img 
                                ? 'border-purple-500 shadow-lg shadow-purple-500/50' 
                                : 'border-transparent'
                            }`}
                          >
                            <ImageWithFallback
                              src={img}
                              alt={`Option ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                            {selectedImage === img && (
                              <div className="absolute inset-0 bg-purple-500/30 flex items-center justify-center">
                                <Check className="w-8 h-8 text-white" />
                              </div>
                            )}
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-3 mt-6">
                    <button
                      onClick={() => {
                        setShowAddItem(false);
                        setEditingItem(null);
                        setItemForm({ name: '', description: '', price: '', category: '', isVeg: true, image: '' });
                        setSelectedImage('');
                      }}
                      className="flex-1 px-6 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 transition-all"
                    >
                      Cancel
                    </button>
                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      onClick={editingItem ? handleUpdateItem : handleAddItem}
                      className="flex-1 bg-gradient-to-r from-purple-500 to-pink-600 text-white px-6 py-3 rounded-xl hover:from-purple-600 hover:to-pink-700 transition-all shadow-lg shadow-purple-500/50"
                    >
                      {editingItem ? 'Update Item' : 'Add Item'}
                    </motion.button>
                  </div>
                </motion.div>
              </motion.div>
            </>
          )}
        </AnimatePresence>

        {/* Auth Modal */}
        <AnimatePresence>
          {showAuth && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowAuth(false)}
                className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4"
              >
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.9, opacity: 0 }}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white dark:bg-gray-800 rounded-3xl p-8 max-w-md w-full shadow-2xl"
                >
                  <h2 className="text-gray-900 dark:text-white mb-6">{authMode === 'login' ? 'Login' : 'Register Restaurant'}</h2>
                  
                  <form onSubmit={handleAuth} className="space-y-4">
                    {authMode === 'signup' && (
                      <>
                        <div>
                          <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Restaurant Name</label>
                          <input
                            type="text"
                            value={authForm.restaurantName}
                            onChange={(e) => setAuthForm({ ...authForm, restaurantName: e.target.value })}
                            required
                            className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Cuisine Type</label>
                          <input
                            type="text"
                            value={authForm.cuisine}
                            onChange={(e) => setAuthForm({ ...authForm, cuisine: e.target.value })}
                            required
                            placeholder="e.g., Italian, Indian, Chinese"
                            className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                          />
                        </div>
                      </>
                    )}
                    
                    <div>
                      <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Email</label>
                      <input
                        type="email"
                        value={authForm.email}
                        onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
                        required
                        className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                      />
                    </div>

                    {authMode === 'signup' && (
                      <div>
                        <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Phone</label>
                        <input
                          type="tel"
                          value={authForm.phone}
                          onChange={(e) => setAuthForm({ ...authForm, phone: e.target.value })}
                          required
                          className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                        />
                      </div>
                    )}
                    
                    <div>
                      <label className="block text-sm text-gray-600 dark:text-gray-400 mb-2">Password</label>
                      <input
                        type="password"
                        value={authForm.password}
                        onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                        required
                        className="w-full px-4 py-3 rounded-xl border-2 border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:border-purple-500 dark:focus:border-purple-500 focus:outline-none transition-all"
                      />
                    </div>

                    <motion.button
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      type="submit"
                      className="w-full bg-gradient-to-r from-purple-500 to-pink-600 text-white py-3 rounded-xl hover:from-purple-600 hover:to-pink-700 transition-all shadow-lg shadow-purple-500/50"
                    >
                      {authMode === 'login' ? 'Login' : 'Register'}
                    </motion.button>
                  </form>

                  <div className="mt-4 text-center">
                    <button
                      onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')}
                      className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 text-sm transition-all"
                    >
                      {authMode === 'login' ? "Don't have an account? Register" : 'Already have an account? Login'}
                    </button>
                  </div>
                </motion.div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
