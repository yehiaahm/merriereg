'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function LeadContactedButton({ leadId, contacted }: { leadId: string; contacted: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function toggle() {
    setSaving(true);
    try {
      await fetch(`/api/admin/leads/${leadId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacted: !contacted }),
      });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <button
      type="button"
      className="btn btn-outline"
      style={{ padding: '4px 10px', minHeight: 30, fontSize: 11 }}
      disabled={saving}
      onClick={toggle}
    >
      {contacted ? 'Undo' : 'Mark contacted'}
    </button>
  );
}
