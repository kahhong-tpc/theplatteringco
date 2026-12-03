// context/DeliveryCartContext.tsx
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export interface LocalCartItem {
  productId: string;
  optionLabel?: string; // e.g., "A la carte" | "Set meal"
  choices?: Record<string, string>; // e.g., { "Meal Option": "Set meal" }
  name: string;
  price: number;
  formattedPrice: string;
  imageUrl?: string;
  slug?: string;
  sku?: string;
  quantity: number;
}

interface DeliveryCartContextValue {
  items: LocalCartItem[];
  isLoaded: boolean;
  totalQuantity: number;
  subtotal: number;
  addItem: (item: Omit<LocalCartItem, "quantity">, qty?: number) => void;
  updateQuantity: (productId: string, nextQty: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
}

const STORAGE_KEY = "delivery_local_cart_v1";
const CART_TTL_MS = 48 * 60 * 60 * 1000;

function persistItems(nextItems: LocalCartItem[]) {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ items: nextItems, savedAt: Date.now() })
    );
  } catch {}
}

const DeliveryCartContext = createContext<DeliveryCartContextValue | null>(null);

export function DeliveryCartProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [items, setItems] = useState<LocalCartItem[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.savedAt && Date.now() - parsed.savedAt < CART_TTL_MS) {
          setItems(parsed.items || []);
        } else {
          localStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch {}
    setIsLoaded(true);
  }, []);

  const addItem = useCallback(
    (incoming: Omit<LocalCartItem, "quantity">, qty = 1) => {
      setItems((prev) => {
        const existing = prev.find((i) => i.productId === incoming.productId);
        const updated = existing
          ? prev.map((i) =>
              i.productId === incoming.productId
                ? { ...i, ...incoming, quantity: i.quantity + qty }
                : i
            )
          : [...prev, { ...incoming, quantity: qty }];
        persistItems(updated);
        return updated;
      });
    },
    []
  );

  const updateQuantity = useCallback((productId: string, nextQty: number) => {
    setItems((prev) => {
      const updated =
        nextQty <= 0
          ? prev.filter((i) => i.productId !== productId)
          : prev.map((i) =>
              i.productId === productId ? { ...i, quantity: nextQty } : i
            );
      persistItems(updated);
      return updated;
    });
  }, []);

  const removeItem = useCallback((productId: string) => {
    setItems((prev) => {
      const updated = prev.filter((i) => i.productId !== productId);
      persistItems(updated);
      return updated;
    });
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {}
  }, []);

  const totalQuantity = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity, 0),
    [items]
  );

  const subtotal = useMemo(
    () =>
      Number(
        items.reduce((sum, i) => sum + i.price * i.quantity, 0).toFixed(2)
      ),
    [items]
  );

  return (
    <DeliveryCartContext.Provider
      value={{
        items,
        isLoaded,
        totalQuantity,
        subtotal,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
      }}
    >
      {children}
    </DeliveryCartContext.Provider>
  );
}

export function useDeliveryCart() {
  const ctx = useContext(DeliveryCartContext);
  if (!ctx) {
    throw new Error("useDeliveryCart must be used inside DeliveryCartProvider");
  }
  return ctx;
}