export const SERVICES = {
  pocitac: 'Počítač',
  telefon: 'Telefon a tablet',
  internet: 'Internet a Wi-Fi',
  tiskarna: 'Tiskárna',
  ostatni: 'Něco jiného',
};

const rad = (deg) => (deg * Math.PI) / 180;

export function distanceKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function sortByDistance(helpers, origin) {
  return helpers
    .map((h) => ({ ...h, distanceKm: distanceKm(origin, h) }))
    .sort((x, y) => x.distanceKm - y.distanceKm);
}

export function filterByServices(helpers, services) {
  if (!services.length) return helpers;
  return helpers.filter((h) => h.services.some((s) => services.includes(s)));
}

export function formatDistance(km) {
  if (km < 1) return 'méně než 1 km';
  return `${km.toFixed(1).replace('.', ',')} km`;
}

export function geocodeQueryUrl(q) {
  return `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=cz&limit=1&q=${encodeURIComponent(q)}`;
}

export function formatPhone(phone) {
  const m = phone.match(/^(\+\d{3})?(\d{3})(\d{3})(\d{3})$/);
  if (!m) return phone;
  return [m[1], m[2], m[3], m[4]].filter(Boolean).join(' ');
}

export function initials(name) {
  const words = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  return words.slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
}

export const INITIAL_LIMIT = 5;
export const PAGE_STEP = 10;

export function moreButtonLabel(remaining, step = PAGE_STEP) {
  if (remaining <= 0) return '';
  if (remaining > step) {
    if (step === 1) return 'Zobrazit dalšího ajťáka';
    if (step <= 4) return `Zobrazit další ${step}`;
    return `Zobrazit dalších ${step}`;
  }
  if (remaining === 1) return 'Zobrazit posledního ajťáka';
  if (remaining <= 4) return `Zobrazit zbývající ${remaining}`;
  return `Zobrazit zbývajících ${remaining}`;
}

const FAR_KM = 30;

export function isFar(nearest) {
  return nearest?.distanceKm > FAR_KM;
}

// Only fixed paths: the contact and the helper's name must never reach analytics.
const CLICK_EVENTS = {
  phone: { path: 'klik-telefon', title: 'Kliknutí na Zavolat' },
  email: { path: 'klik-email', title: 'Kliknutí na e-mail' },
  web: { path: 'klik-web', title: 'Kliknutí na web' },
};

export function countContactClick(kind, gc = globalThis.goatcounter) {
  if (typeof gc?.count === 'function') gc.count({ ...CLICK_EVENTS[kind], event: true });
}
