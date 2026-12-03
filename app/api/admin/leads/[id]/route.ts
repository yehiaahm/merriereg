import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getCurrentCustomer } from '@/lib/customer-auth';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({ contacted: z.boolean() });

// Admin → Abandoned checkouts: mark a lead as contacted (or undo).
// Protected by proxy.ts's /api/admin matcher; checked again here.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getCurrentCustomer();
  if (!admin?.isAdmin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const lead = await prisma.checkoutLead
    .update({
      where: { id },
      data: { contactedAt: parsed.data.contacted ? new Date() : null },
      select: { id: true, contactedAt: true },
    })
    .catch(() => null);
  if (!lead) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  return NextResponse.json({ lead });
}
