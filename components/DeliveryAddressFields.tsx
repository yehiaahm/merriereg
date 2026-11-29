'use client';

import type { ReactNode } from 'react';

type Errors = Record<string, string>;

function Field({
  id,
  label,
  placeholder,
  required,
  autoComplete,
  errors,
  onEdit,
}: {
  id: string;
  label: ReactNode;
  placeholder: string;
  required?: boolean;
  autoComplete?: string;
  errors: Errors;
  onEdit: (field: string) => void;
}) {
  const message = errors[id];
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={id}
        required={required}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={!!message}
        aria-describedby={message ? `${id}-error` : undefined}
        onChange={() => message && onEdit(id)}
      />
      {message && (
        <p id={`${id}-error`} className="field-error" role="alert" style={{ margin: '4px 0 0' }}>
          {message}
        </p>
      )}
    </div>
  );
}

// Plain typed address — no location detection or map.
export function DeliveryAddressFields({ errors, onEdit }: { errors: Errors; onEdit: (field: string) => void }) {
  return (
    <fieldset style={{ border: 'none', padding: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <legend style={{ fontFamily: 'var(--display)', fontSize: 22, marginBottom: 8 }}>Delivery Address</legend>
      <Field
        id="shippingArea"
        label="Area / District"
        placeholder="e.g. Nasr City, Maadi, Smouha"
        required
        autoComplete="address-level3"
        errors={errors}
        onEdit={onEdit}
      />
      <Field
        id="shippingStreet"
        label="Street"
        placeholder="e.g. 12 Abbas El Akkad St."
        required
        autoComplete="address-line1"
        errors={errors}
        onEdit={onEdit}
      />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Field
          id="shippingBuilding"
          label="Building no."
          placeholder="e.g. 15"
          required
          errors={errors}
          onEdit={onEdit}
        />
        <Field
          id="shippingApartment"
          label="Floor / Apt (optional)"
          placeholder="e.g. 3rd floor, apt 7"
          autoComplete="address-line2"
          errors={errors}
          onEdit={onEdit}
        />
      </div>
    </fieldset>
  );
}
