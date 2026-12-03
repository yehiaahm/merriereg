import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getCurrentCustomer } from '@/lib/customer-auth';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ isTest: z.boolean() });

// Flags / unflags a test order. Test orders are never reported to Meta (see
// lib/test-orders.ts). Flag it BEFORE opening its confirmation page — once
// the Purchase has been reported it can't be taken back from Meta.
// Protected by proxy.ts's /api/admin matcher; checked again here.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getCurrentCustomer();
  if (!admin?.isAdmin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });

  const updated = await prisma.order
    .update({ where: { id }, data: { isTest: parsed.data.isTest }, select: { id: true, isTest: true, metaPurchaseSentAt: true } })
    .catch(() => null);
  if (!updated) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  return NextResponse.json({ order: updated });
}
