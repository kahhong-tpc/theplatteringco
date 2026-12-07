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
import {
  getNormalizedRules,
  isValidQuantity,
  snapToValidQuantity,
} from "@/lib/deliveryCartRules";

export interface LocalCartItem {
  productId: string;
  optionLabel?: string;
  choices?: Record<string, string>;
  name: string;
  price: number;
  formattedPrice: string;
  imageUrl?: string;
  slug?: string;
  sku?: string;
  quantity: number;
  minOrderQty?: number; // From CMS (e.g., 10)
  qtyStep?: number; // From CMS (e.g., 5 -> 10, 15, 20...)
}

interface DeliveryCartContextValue {
  items: LocalCartItem[];
  isLoaded: boolean;
  totalQuantity: number;
  subtotal: number;
  quantityViolations: LocalCartItem[];
  addItem: (item: Omit<LocalCartItem, "quantity">, qty?: number) => void;
  updateQuantity: (productId: string, nextQty: number) => void;
  stepUpQuantity: (productId: string) => void;
  stepDownQuantity: (productId: string) => void;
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
          const restored: LocalCartItem[] = (parsed.items || []).map(
            (item: LocalCartItem) => {
              const { minQty, step } = getNormalizedRules(
                item.minOrderQty,
                item.qtyStep
              );
              return {
                ...item,
                minOrderQty: minQty,
                qtyStep: step,
                quantity: snapToValidQuantity(item.quantity, minQty, step),
              };
            }
          );
          setItems(restored);
        } else {
          localStorage.removeItem(STORAGE_KEY);
        }
      }
    } catch {}
    setIsLoaded(true);
  }, []);

  const addItem = useCallback(
    (incoming: Omit<LocalCartItem, "quantity">, qty?: number) => {
      const { minQty, step } = getNormalizedRules(
        incoming.minOrderQty,
        incoming.qtyStep
      );

      setItems((prev) => {
        const existing = prev.find((i) => i.productId === incoming.productId);
        const updated = existing
          ? prev.map((i) => {
              if (i.productId !== incoming.productId) return i;
              // If already in cart and no explicit qty passed, add 1 interval step
              const increment = qty !== undefined ? qty : step;
              const nextQty = snapToValidQuantity(
                i.quantity + increment,
                minQty,
                step
              );
              return {
                ...i,
                ...incoming,
                minOrderQty: minQty,
                qtyStep: step,
                quantity: nextQty,
              };
            })
          : [
              ...prev,
              {
                ...incoming,
                minOrderQty: minQty,
                qtyStep: step,
                quantity: snapToValidQuantity(qty ?? minQty, minQty, step),
              },
            ];

        persistItems(updated);
        return updated;
      });
    },
    []
  );

  const updateQuantity = useCallback((productId: string, nextQty: number) => {
    setItems((prev) => {
      const updated = prev
        .map((item) => {
          if (item.productId !== productId) return item;
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: snapToValidQuantity(
              nextQty,
              item.minOrderQty,
              item.qtyStep
            ),
          };
        })
        .filter(Boolean) as LocalCartItem[];

      persistItems(updated);
      return updated;
    });
  }, []);

  const stepUpQuantity = useCallback((productId: string) => {
    setItems((prev) => {
      const updated = prev.map((item) => {
        if (item.productId !== productId) return item;
        const { minQty, step } = getNormalizedRules(
          item.minOrderQty,
          item.qtyStep
        );
        return {
          ...item,
          quantity: snapToValidQuantity(item.quantity + step, minQty, step),
        };
      });
      persistItems(updated);
      return updated;
    });
  }, []);

  const stepDownQuantity = useCallback((productId: string) => {
    setItems((prev) => {
      const updated = prev.map((item) => {
        if (item.productId !== productId) return item;
        const { minQty, step } = getNormalizedRules(
          item.minOrderQty,
          item.qtyStep
        );
        const nextQty = Math.max(minQty, item.quantity - step);
        return {
          ...item,
          quantity: snapToValidQuantity(nextQty, minQty, step),
        };
      });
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

  const quantityViolations = useMemo(
    () =>
      items.filter(
        (item) =>
          !isValidQuantity(item.quantity, item.minOrderQty, item.qtyStep)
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
        quantityViolations,
        addItem,
        updateQuantity,
        stepUpQuantity,
        stepDownQuantity,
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