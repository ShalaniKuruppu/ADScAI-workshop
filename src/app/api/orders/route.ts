import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/wrappers";
import { OrderService } from "@/lib/services/order";
import { normalizeSubmittedWindow } from "@/lib/services/pickup-windows";

export const GET = withAuth(async (_req, ctx) => {
  const orders = await OrderService.listForUser(ctx.userId);
  return NextResponse.json(orders);
});

export const POST = withAuth(async (req, ctx) => {
  const body = await req.json();

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ error: "items required" }, { status: 400 });
  }

  let pickupWindow: { start: Date; end: Date };
  try {
    pickupWindow = normalizeSubmittedWindow(body.pickupWindowStart, body.pickupWindowEnd);
  } catch {
    return NextResponse.json({ error: "INVALID_PICKUP_WINDOW" }, { status: 400 });
  }

  try {
    const order = await OrderService.create({
      userId: ctx.userId,
      items: body.items,
      pickupWindowStart: pickupWindow.start,
      pickupWindowEnd: pickupWindow.end,
      notes: body.notes,
    });

    return NextResponse.json(order, { status: 201 });
  } catch (e) {
    const message = e instanceof Error ? e.message : "invalid request";
    if (message === "PICKUP_WINDOW_FULL") {
      return NextResponse.json({ error: message }, { status: 409 });
    }
    if (message === "INVALID_PICKUP_WINDOW" || message === "INVALID_ORDER_ITEMS") {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    throw e;
  }
});
