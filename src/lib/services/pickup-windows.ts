import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const PICKUP_WINDOW_CONFIG = {
  pickupWindowMinutes: 15,
  pickupWindowHorizonMinutes: 120,
  pickupWindowCapacity: 8,
  pickupWindowMinimumLeadMinutes: 10,
  canteenOperatingHours: {
    openHour: 8,
    openMinute: 0,
    closeHour: 20,
    closeMinute: 0,
  },
};

export type PickupWindow = {
  start: Date;
  end: Date;
  label: string;
  capacity: number;
  remainingCapacity: number;
  selectable: boolean;
  disabledReason: string | null;
};

type PrismaClientOrTransaction = Prisma.TransactionClient | typeof prisma;

const ACTIVE_STATUSES = ["pending", "ready"] as const;

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60_000);
}

function startOfMinute(date: Date) {
  const d = new Date(date);
  d.setSeconds(0, 0);
  return d;
}

function ceilToQuarterHour(date: Date) {
  const d = startOfMinute(date);
  const minutes = d.getMinutes();
  const remainder = minutes % PICKUP_WINDOW_CONFIG.pickupWindowMinutes;
  if (remainder !== 0) {
    d.setMinutes(minutes + (PICKUP_WINDOW_CONFIG.pickupWindowMinutes - remainder));
  }
  return d;
}

function operatingBoundary(base: Date, hour: number, minute: number) {
  const d = new Date(base);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function isWithinOperatingHours(start: Date, end: Date) {
  const { openHour, openMinute, closeHour, closeMinute } = PICKUP_WINDOW_CONFIG.canteenOperatingHours;
  const open = operatingBoundary(start, openHour, openMinute);
  const close = operatingBoundary(start, closeHour, closeMinute);
  return start >= open && end <= close;
}

export function formatPickupWindowLabel(start: Date, end: Date) {
  const fmt = (date: Date) =>
    `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${fmt(start)}-${fmt(end)}`;
}

export function normalizeSubmittedWindow(startValue: unknown, endValue: unknown) {
  if (typeof startValue !== "string" || typeof endValue !== "string") {
    throw new Error("INVALID_PICKUP_WINDOW");
  }

  const start = new Date(startValue);
  const end = new Date(endValue);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error("INVALID_PICKUP_WINDOW");
  }

  return { start, end };
}

export class PickupWindowService {
  static async listAvailable(now = new Date(), client: PrismaClientOrTransaction = prisma) {
    const config = PICKUP_WINDOW_CONFIG;
    const leadBoundary = addMinutes(now, config.pickupWindowMinimumLeadMinutes);
    const horizonEnd = addMinutes(now, config.pickupWindowHorizonMinutes);
    const windows: Array<{ start: Date; end: Date }> = [];

    for (let start = ceilToQuarterHour(leadBoundary); start < horizonEnd; start = addMinutes(start, config.pickupWindowMinutes)) {
      const end = addMinutes(start, config.pickupWindowMinutes);
      if (end > horizonEnd) continue;
      if (!isWithinOperatingHours(start, end)) continue;
      windows.push({ start: new Date(start), end });
    }

    const counts = await Promise.all(
      windows.map(({ start }) =>
        client.order.count({
          where: {
            pickupWindowStart: start,
            status: { in: [...ACTIVE_STATUSES] },
          },
        }),
      ),
    );

    return windows.map(({ start, end }, index): PickupWindow => {
      const remainingCapacity = Math.max(config.pickupWindowCapacity - counts[index], 0);
      return {
        start,
        end,
        label: formatPickupWindowLabel(start, end),
        capacity: config.pickupWindowCapacity,
        remainingCapacity,
        selectable: remainingCapacity > 0,
        disabledReason: remainingCapacity > 0 ? null : "Slot full",
      };
    });
  }

  static async validateOrThrow(args: {
    start: Date;
    end: Date;
    now?: Date;
    client?: PrismaClientOrTransaction;
  }) {
    const { start, end, now = new Date(), client = prisma } = args;
    const config = PICKUP_WINDOW_CONFIG;

    if (!(start < end)) {
      throw new Error("INVALID_PICKUP_WINDOW");
    }

    const expectedEnd = addMinutes(start, config.pickupWindowMinutes);
    if (expectedEnd.getTime() !== end.getTime()) {
      throw new Error("INVALID_PICKUP_WINDOW");
    }

    const generated = await this.listAvailable(now, client);
    const matching = generated.find((window) => window.start.getTime() === start.getTime() && window.end.getTime() === end.getTime());

    if (!matching) {
      throw new Error("INVALID_PICKUP_WINDOW");
    }

    if (!matching.selectable) {
      throw new Error("PICKUP_WINDOW_FULL");
    }

    return matching;
  }
}
