import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth/wrappers";
import { PickupWindowService } from "@/lib/services/pickup-windows";

export const dynamic = "force-dynamic";

export const GET = withAuth(async () => {
  const windows = await PickupWindowService.listAvailable();
  return NextResponse.json(
    windows.map((window) => ({
      ...window,
      start: window.start.toISOString(),
      end: window.end.toISOString(),
    })),
  );
});
