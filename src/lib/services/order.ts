import { prisma } from "@/lib/prisma";
import { formatPickupWindowLabel, PickupWindowService } from "@/lib/services/pickup-windows";

export class OrderService {
  static async listForUser(userId: string) {
    return prisma.order.findMany({
      where: { userId },
      include: { items: { include: { menuItem: true } } },
      orderBy: { createdAt: "desc" },
    });
  }

  static async create(args: {
    userId: string;
    items: Array<{ menuItemId: string; quantity: number }>;
    pickupWindowStart: Date;
    pickupWindowEnd: Date;
    notes?: string;
  }) {
    const { userId, items, pickupWindowStart, pickupWindowEnd, notes } = args;

    return prisma.$transaction(async (tx) => {
      await PickupWindowService.validateOrThrow({
        start: pickupWindowStart,
        end: pickupWindowEnd,
        client: tx,
      });

      const menuItems = await tx.menuItem.findMany({
        where: { id: { in: items.map((i) => i.menuItemId) }, available: true },
      });

      const availableById = new Map(menuItems.map((item) => [item.id, item]));
      if (items.some((item) => item.quantity < 1 || !availableById.has(item.menuItemId))) {
        throw new Error("INVALID_ORDER_ITEMS");
      }

      const totalCents = items.reduce((sum, item) => {
        const menuItem = availableById.get(item.menuItemId);
        return sum + (menuItem?.priceCents ?? 0) * item.quantity;
      }, 0);

      return tx.order.create({
        data: {
          userId,
          notes,
          totalCents,
          pickupWindowStart,
          pickupWindowEnd,
          pickupWindowLabel: formatPickupWindowLabel(pickupWindowStart, pickupWindowEnd),
          items: {
            create: items.map((item) => {
              const menuItem = availableById.get(item.menuItemId);
              return {
                menuItemId: item.menuItemId,
                quantity: item.quantity,
                unitPriceCents: menuItem?.priceCents ?? 0,
              };
            }),
          },
        },
        include: { items: { include: { menuItem: true } } },
      });
    });
  }

  static async byId(id: string, userId: string) {
    return prisma.order.findFirst({
      where: { id, userId },
      include: { items: { include: { menuItem: true } } },
    });
  }

  static async updateStatus(id: string, userId: string, status: string) {
    const allowed = new Set(["pending", "ready", "picked_up"]);
    if (!allowed.has(status)) {
      throw new Error(`invalid status: ${status}`);
    }
    const order = await prisma.order.findFirst({ where: { id, userId } });
    if (!order) return null;
    return prisma.order.update({
      where: { id },
      data: { status },
      include: { items: { include: { menuItem: true } } },
    });
  }

  static async remove(id: string, userId: string) {
    const order = await prisma.order.findFirst({ where: { id, userId } });
    if (!order) return null;
    return prisma.order.delete({ where: { id } });
  }
}
