
'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { Listing } from '@/types';
import { useToast } from '@/hooks/use-toast';

export interface CartItem extends Listing {
  quantity: number; 
}

interface CartContextType {
  items: CartItem[];
  addToCart: (listing: Listing, quantity: number) => void;
  removeFromCart: (id: string) => void;
  clearCart: () => void;
  totalItems: number;
  totalPrice: number;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const { toast } = useToast();

  // Nothing is saved until the stored cart has been read, so it cannot be overwritten.
  const [loaded, setLoaded] = useState(false);

  // Load cart from local storage on mount
  useEffect(() => {
    const savedCart = localStorage.getItem('agriloop_cart');
    if (savedCart) {
      try {
        setItems(JSON.parse(savedCart));
      } catch (e) {
        console.error("Failed to parse cart", e);
      }
    }
    setLoaded(true);
  }, []);

  // Save cart to local storage on change
  useEffect(() => {
    if (loaded) localStorage.setItem('agriloop_cart', JSON.stringify(items));
  }, [items, loaded]);

  const addToCart = (listing: Listing, quantity: number) => {
    const existing = items.some((i) => i.id === listing.id);
    // Photos can be large inline data; the cart does not need them.
    const line: CartItem = { ...listing, images: [], quantity };
    setItems((prev) =>
      prev.some((i) => i.id === listing.id) ? prev.map((i) => (i.id === listing.id ? line : i)) : [...prev, line],
    );
    toast(
      existing
        ? { title: 'Cart updated', description: `Quantity for ${listing.wasteTypeLabel} is now ${quantity} kg.` }
        : { title: 'Added to cart', description: `${quantity} kg of ${listing.wasteTypeLabel}.` },
    );
  };

  const removeFromCart = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const clearCart = () => {
    setItems([]);
  };

  const totalItems = items.length;
  const totalPrice = items.reduce((acc, item) => acc + (item.pricePerKg * item.quantity), 0);

  return (
    <CartContext.Provider value={{ items, addToCart, removeFromCart, clearCart, totalItems, totalPrice }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
}
