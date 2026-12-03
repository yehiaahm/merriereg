'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** Admin → Order: mark an order as a test order so it's never reported to Meta. */
export function OrderTestToggle({
  orderId,
  isTest,
  purchaseSentAt,
}: {
  orderId: string;
  isTest: boolean;
  purchaseSentAt: string | null;
}) {
  const router = useRouter();
  const [value, setValue] = useState(isTest);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle(next: boolean) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isTest: next }),
      });
      if (!res.ok) throw new Error();
      setValue(next);
      router.refresh();
    } catch {
      setError('Could not save — try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ border: '1px solid var(--line)', padding: 12, marginBottom: 24, fontSize: 13 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 700 }}>
        <input type="checkbox" checked={value} disabled={saving} onChange={(e) => toggle(e.target.checked)} />
        Test order — never report to Meta
      </label>
      <p style={{ margin: '6px 0 0', color: 'var(--ink-soft)' }}>
        {purchaseSentAt
          ? `Purchase was reported to Meta on ${new Date(purchaseSentAt).toLocaleString('en-EG')}.`
          : value
            ? 'Not reported to Meta.'
            : 'Purchase not reported to Meta yet (it is sent when the customer sees the confirmation page).'}
      </p>
      {error && <p className="field-error" style={{ margin: '6px 0 0' }}>{error}</p>}
    </div>
  );
}
