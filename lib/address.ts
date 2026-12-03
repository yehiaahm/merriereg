// One display line for an order's typed address. Orders from the one-step
// checkout keep the whole address in shippingStreet; older orders split it
// into street / building / apartment / area. Client-safe (no imports).
export function formatTypedAddress(o: {
  shippingStreet: string | null;
  shippingBuilding?: string | null;
  shippingApartment?: string | null;
  shippingArea?: string | null;
}): string | null {
  if (!o.shippingStreet) return null;
  return [
    o.shippingStreet,
    o.shippingBuilding && o.shippingBuilding !== '-' ? o.shippingBuilding : null,
    o.shippingApartment ? `Apt ${o.shippingApartment}` : null,
    o.shippingArea,
  ]
    .filter(Boolean)
    .join(', ');
}
