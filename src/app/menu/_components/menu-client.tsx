"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth/client";

type MenuItem = {
  id: string;
  name: string;
  description: string | null;
  priceCents: number;
  category: string;
  available: boolean;
};

type Cart = Record<string, number>;

type PickupWindow = {
  start: string;
  end: string;
  label: string;
  capacity: number;
  remainingCapacity: number;
  selectable: boolean;
  disabledReason: string | null;
};

function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

const categoryEmoji: Record<string, string> = {
  main: "🍛",
  drink: "🥤",
  snack: "🥟",
  dessert: "🍰",
};

export function MenuClient({ items }: { items: MenuItem[] }) {
  const router = useRouter();
  const { data: session } = useSession();
  const [cart, setCart] = useState<Cart>({});
  const [submitting, setSubmitting] = useState(false);
  const [loadingWindows, setLoadingWindows] = useState(false);
  const [pickupWindows, setPickupWindows] = useState<PickupWindow[]>([]);
  const [selectedPickupWindow, setSelectedPickupWindow] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{ id: string; pickupWindowLabel: string | null } | null>(null);

  const byCategory = useMemo(() => {
    return items.reduce<Record<string, MenuItem[]>>((acc, item) => {
      (acc[item.category] ??= []).push(item);
      return acc;
    }, {});
  }, [items]);

  const totalCents = useMemo(() => {
    return items.reduce((sum, item) => sum + (cart[item.id] ?? 0) * item.priceCents, 0);
  }, [items, cart]);

  const totalCount = Object.values(cart).reduce((a, b) => a + b, 0);
  const loggedIn = !!session?.user;
  const selectedWindow = pickupWindows.find((window) => window.start === selectedPickupWindow);

  useEffect(() => {
    if (!loggedIn) return;

    let cancelled = false;

    async function loadPickupWindows() {
      setLoadingWindows(true);
      try {
        const res = await fetch("/api/pickup-windows", { cache: "no-store" });
        if (!res.ok) throw new Error(`Failed (${res.status})`);
        const windows = (await res.json()) as PickupWindow[];
        if (cancelled) return;
        setPickupWindows(windows);
        setSelectedPickupWindow((current) => {
          if (current && windows.some((window) => window.start === current && window.selectable)) {
            return current;
          }
          return windows.find((window) => window.selectable)?.start ?? "";
        });
      } catch {
        if (!cancelled) {
          setPickupWindows([]);
          setSelectedPickupWindow("");
        }
      } finally {
        if (!cancelled) setLoadingWindows(false);
      }
    }

    loadPickupWindows();
    const interval = window.setInterval(loadPickupWindows, 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [loggedIn]);

  function setQty(id: string, qty: number) {
    setSuccess(null);
    setCart((prev) => {
      const next = { ...prev };
      if (qty <= 0) delete next[id];
      else next[id] = qty;
      return next;
    });
  }

  async function placeOrder() {
    if (!selectedWindow) {
      setError("Choose a pickup window before placing your order.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: Object.entries(cart).map(([menuItemId, quantity]) => ({
            menuItemId,
            quantity,
          })),
          pickupWindowStart: selectedWindow.start,
          pickupWindowEnd: selectedWindow.end,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Failed (${res.status})`);
      }
      const order = await res.json();
      setCart({});
      setSuccess({ id: order.id, pickupWindowLabel: order.pickupWindowLabel ?? selectedWindow.label });
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <div style={{ marginBottom: "2rem" }}>
        <h1 style={{ fontSize: "2rem", margin: "0 0 0.4rem" }}>Today's menu</h1>
        <p style={{ color: "var(--muted)", margin: 0, fontSize: "1rem" }}>
          Pre-order now — pick it up hot and skip the line.
        </p>
      </div>

      {success && (
        <div
          style={{
            background: "var(--success-soft)",
            border: "1px solid var(--success)",
            color: "var(--success)",
            padding: "0.85rem 1rem",
            borderRadius: "var(--radius)",
            marginBottom: "1.25rem",
            fontSize: "0.9rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
          }}
        >
          <span>
            <strong>Order placed.</strong> Pickup window: {success.pickupWindowLabel}.
          </span>
          <a href="/orders" className="btn btn-secondary" style={{ padding: "0.35rem 0.75rem", fontSize: "0.8rem" }}>
            View orders
          </a>
        </div>
      )}

      {error && (
        <div
          style={{
            background: "var(--danger-soft)",
            border: "1px solid var(--danger)",
            color: "var(--danger)",
            padding: "0.85rem 1rem",
            borderRadius: "var(--radius)",
            marginBottom: "1.25rem",
            fontSize: "0.9rem",
          }}
        >
          {error}
        </div>
      )}

      <div className="card" style={{ padding: "1rem 1.1rem", marginBottom: "1.5rem" }}>
        <label style={{ display: "grid", gap: "0.45rem", maxWidth: 360 }}>
          <span style={{ fontWeight: 700 }}>Pickup window</span>
          <select
            className="input"
            value={selectedPickupWindow}
            disabled={!loggedIn || loadingWindows || pickupWindows.every((window) => !window.selectable)}
            onChange={(event) => setSelectedPickupWindow(event.target.value)}
          >
            {!loggedIn && <option value="">Sign in to choose a pickup time</option>}
            {loggedIn && loadingWindows && pickupWindows.length === 0 && <option value="">Loading times...</option>}
            {loggedIn && !loadingWindows && pickupWindows.length === 0 && <option value="">No windows available</option>}
            {pickupWindows.map((window) => (
              <option key={window.start} value={window.start} disabled={!window.selectable}>
                {window.label}
                {!window.selectable ? ` (${window.disabledReason})` : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {Object.entries(byCategory).map(([category, list]) => (
        <div key={category} style={{ marginBottom: "2.25rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", marginBottom: "0.85rem" }}>
            <span aria-hidden style={{ fontSize: "1.2rem" }}>
              {categoryEmoji[category] ?? "•"}
            </span>
            <h2
              style={{
                margin: 0,
                fontSize: "1.05rem",
                textTransform: "capitalize",
                fontWeight: 700,
              }}
            >
              {category}
            </h2>
            <span style={{ fontSize: "0.8rem", color: "var(--muted)" }}>{list.length} items</span>
          </div>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "0.6rem" }}>
            {list.map((item) => {
              const qty = cart[item.id] ?? 0;
              return (
                <li
                  key={item.id}
                  className={item.available ? "card menu-item" : "card"}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "1rem",
                    padding: "1rem 1.1rem",
                    background: item.available ? "var(--card)" : "var(--card-alt)",
                    opacity: item.available ? 1 : 0.7,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: "1rem" }}>{item.name}</div>
                    {item.description && (
                      <div style={{ fontSize: "0.85rem", color: "var(--muted)", marginTop: 3, lineHeight: 1.4 }}>
                        {item.description}
                      </div>
                    )}
                    {!item.available && (
                      <span className="badge badge-soldout" style={{ marginTop: 6 }}>
                        Sold out
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", flexShrink: 0 }}>
                    <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600, fontSize: "0.95rem" }}>
                      {formatPrice(item.priceCents)}
                    </span>
                    {item.available && qty === 0 && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          if (!loggedIn) {
                            router.push("/login");
                            return;
                          }
                          setQty(item.id, 1);
                        }}
                      >
                        Add
                      </button>
                    )}
                    {item.available && loggedIn && qty > 0 && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                          background: "var(--card-alt)",
                          borderRadius: 8,
                          padding: "0.25rem 0.4rem",
                        }}
                      >
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => setQty(item.id, qty - 1)}
                          aria-label="Decrease"
                        >
                          −
                        </button>
                        <span style={{ minWidth: 18, textAlign: "center", fontWeight: 600, fontSize: "0.9rem" }}>
                          {qty}
                        </span>
                        <button
                          type="button"
                          className="qty-btn"
                          onClick={() => setQty(item.id, qty + 1)}
                          aria-label="Increase"
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}

      {totalCount > 0 && (
        <div
          className="checkout-bar"
          style={{
            position: "sticky",
            bottom: "1rem",
            background: "#0f172a",
            color: "white",
            padding: "0.9rem 1rem",
            borderRadius: 14,
            display: "grid",
            gridTemplateColumns: "minmax(150px, 1fr) minmax(180px, 240px) auto",
            alignItems: "end",
            gap: "0.85rem",
            boxShadow: "var(--shadow-lg)",
            marginTop: "1.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <span
              aria-hidden
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 32,
                height: 32,
                borderRadius: "50%",
                background: "var(--brand)",
                fontSize: "0.85rem",
                fontWeight: 700,
              }}
            >
              {totalCount}
            </span>
            <div style={{ fontSize: "0.95rem" }}>
              <div style={{ fontSize: "0.75rem", opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Your order
              </div>
              <strong style={{ fontVariantNumeric: "tabular-nums", fontSize: "1.05rem" }}>
                {formatPrice(totalCents)}
              </strong>
            </div>
          </div>
          <div style={{ display: "grid", gap: "0.25rem", fontSize: "0.8rem", minWidth: 0 }}>
            <span style={{ color: "rgba(255,255,255,0.72)", fontWeight: 700, textTransform: "uppercase" }}>
              Pickup
            </span>
            <strong style={{ fontSize: "0.95rem", minHeight: 38, display: "flex", alignItems: "center" }}>
              {selectedWindow?.label ?? "Choose above"}
            </strong>
          </div>
          <button
            type="button"
            onClick={placeOrder}
            disabled={submitting || !selectedWindow}
            className="btn btn-light"
            style={{ height: 38, whiteSpace: "nowrap" }}
          >
            {submitting ? "Placing…" : "Place order →"}
          </button>
        </div>
      )}
    </section>
  );
}
