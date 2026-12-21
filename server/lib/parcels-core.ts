// Logique pure des colis : transporteurs, numéros de suivi, dédoublonnage et rappels.

export type Carrier = "poste_ch" | "dhl" | "dpd" | "ups" | "planzer" | "gls" | "fedex" | "amazon";

export type ParcelStatus = "ordered" | "shipped" | "out_for_delivery" | "delivered";

export const CARRIER_NAMES: Record<Carrier, string> = {
  poste_ch: "La Poste",
  dhl: "DHL",
  dpd: "DPD",
  ups: "UPS",
  planzer: "Planzer",
  gls: "GLS",
  fedex: "FedEx",
  amazon: "Amazon",
};

/** Mots qui désignent un transporteur, dans le nom donné par Claude ou l'adresse de l'expéditeur. */
const CARRIER_WORDS: [RegExp, Carrier][] = [
  [/\b(la )?poste\b|\bpost\.ch\b|swiss ?post|\bdie post\b/i, "poste_ch"],
  [/\bdhl\b/i, "dhl"],
  [/\bdpd\b/i, "dpd"],
  [/\bups\b/i, "ups"],
  [/planzer/i, "planzer"],
  [/\bgls\b/i, "gls"],
  [/fed ?ex/i, "fedex"],
  [/amazon (logistics|shipping)|\bamzl\b/i, "amazon"],
];

/** Transporteur reconnu dans un texte libre, ou null. */
export function carrierFromText(text: string | null | undefined): Carrier | null {
  if (!text) return null;
  return CARRIER_WORDS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** Numéro de suivi sans espaces, points ni tirets, en majuscules. */
export function normalizeTracking(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const n = raw.toUpperCase().replace(/[\s.\-/]/g, "");
  return /^[A-Z0-9]{8,35}$/.test(n) ? n : null;
}

/** Formats connus des numéros de suivi. L'ordre compte : le plus précis d'abord. */
const FORMATS: [RegExp, Carrier][] = [
  [/^99\d{16}$/, "poste_ch"], // 99.00.123456.12345678
  [/^[A-Z]{2}\d{9}CH$/, "poste_ch"], // envois internationaux, ex. RR123456789CH
  [/^1Z[0-9A-Z]{16}$/, "ups"],
  [/^JJD\d{10,}$/, "dhl"],
  [/^JVGL\d{8,}$/, "dhl"],
  [/^00340\d{15}$/, "dhl"],
  [/^TBA\d{12}$/, "amazon"],
  [/^0\d{13}$/, "dpd"], // DPD : 14 chiffres commençant par 0
];

/** Transporteur déduit du seul format du numéro, ou null s'il est ambigu. */
export function carrierFromTracking(tracking: string | null): Carrier | null {
  if (!tracking) return null;
  return FORMATS.find(([re]) => re.test(tracking))?.[1] ?? null;
}

/** Numéros de suivi trouvés dans un texte (formats sans ambiguïté seulement). */
export function findTrackingNumbers(text: string): { number: string; carrier: Carrier }[] {
  const found = new Map<string, Carrier>();
  const candidates = text.match(/\b(?:99[.\s]?\d{2}[.\s]?\d{6}[.\s]?\d{8}|[A-Z]{2}\d{9}CH|1Z[0-9A-Z]{16}|JJD\d{10,}|JVGL\d{8,}|00340\d{15}|TBA\d{12})\b/g) ?? [];
  for (const c of candidates) {
    const n = normalizeTracking(c);
    const carrier = carrierFromTracking(n);
    if (n && carrier && !found.has(n)) found.set(n, carrier);
  }
  return [...found].map(([number, carrier]) => ({ number, carrier }));
}

/** Lien de suivi public du transporteur, ou null. */
export function trackingUrl(carrier: Carrier | null, tracking: string | null): string | null {
  if (!carrier || !tracking) return null;
  const t = encodeURIComponent(tracking);
  switch (carrier) {
    case "poste_ch":
      return `https://service.post.ch/ekp-web/ui/entry/search/${t}`;
    case "dhl":
      return `https://www.dhl.com/ch-fr/home/suivi.html?tracking-id=${t}`;
    case "dpd":
      return `https://www.dpdgroup.com/ch/mydpd/my-parcels/incoming?parcelNumber=${t}`;
    case "ups":
      return `https://www.ups.com/track?loc=fr_CH&tracknum=${t}`;
    case "gls":
      return `https://gls-group.com/CH/fr/suivi-colis?match=${t}`;
    case "fedex":
      return `https://www.fedex.com/fedextrack/?trknbr=${t}`;
    case "planzer":
    case "amazon":
      return null;
  }
}

// ---------- Dédoublonnage ----------

/** Ce que Claude a repéré dans un mail, une fois nettoyé. */
export type ParcelInput = {
  merchant: string | null;
  carrier: Carrier | null;
  trackingNumber: string | null;
  orderRef: string | null;
  description: string | null;
  expectedDate: string | null; // AAAA-MM-JJ
  status: ParcelStatus;
};

export type ParcelRow = {
  id: string;
  dedupe_key: string;
  merchant: string | null;
  carrier: Carrier | null;
  tracking_number: string | null;
  order_ref: string | null;
  description: string | null;
  expected_date: string | null;
  status: ParcelStatus;
  notified_eve_at: string | null;
  notified_day_at: string | null;
  received_at: string | null;
};

const norm = (s: string | null | undefined) =>
  (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Clé stable d'un envoi : le numéro de suivi, sinon la commande chez le marchand, sinon le marchand et l'objet. */
export function parcelKey(p: Pick<ParcelInput, "trackingNumber" | "orderRef" | "merchant" | "description">): string | null {
  if (p.trackingNumber) return `t:${p.trackingNumber}`;
  if (p.orderRef) return `o:${norm(p.merchant)}:${norm(p.orderRef)}`;
  if (p.merchant) return `m:${norm(p.merchant)}:${norm(p.description).slice(0, 40)}`;
  return null;
}

/**
 * Colis déjà connu qui correspond au nouveau : même numéro de suivi, ou même commande chez le même marchand
 * (la confirmation de commande et l'avis d'expédition parlent du même envoi), ou même clé.
 */
export function matchParcel(existing: ParcelRow[], p: ParcelInput): ParcelRow | null {
  const key = parcelKey(p);
  return (
    existing.find((e) => p.trackingNumber && e.tracking_number === p.trackingNumber) ??
    existing.find((e) => p.orderRef && e.order_ref && norm(e.order_ref) === norm(p.orderRef) && norm(e.merchant) === norm(p.merchant)) ??
    existing.find((e) => key && e.dedupe_key === key) ??
    null
  );
}

const RANK: Record<ParcelStatus, number> = { ordered: 0, shipped: 1, out_for_delivery: 2, delivered: 3 };

/**
 * Fusion d'un nouveau mail sur un colis connu : on complète ce qui manque, le statut n'avance que vers l'avant,
 * la date prévue la plus récente annoncée l'emporte. Si la date change, les rappels repartent.
 */
export function mergeParcel(e: ParcelRow, p: ParcelInput): Partial<ParcelRow> {
  const expected = p.expectedDate ?? e.expected_date;
  const moved = expected !== e.expected_date;
  return {
    merchant: e.merchant ?? p.merchant,
    carrier: p.carrier ?? e.carrier,
    tracking_number: e.tracking_number ?? p.trackingNumber,
    order_ref: e.order_ref ?? p.orderRef,
    description: e.description ?? p.description,
    expected_date: expected,
    status: RANK[p.status] > RANK[e.status] ? p.status : e.status,
    ...(moved ? { notified_eve_at: null, notified_day_at: null } : {}),
  };
}

// ---------- Rappels ----------

/** Heure locale à partir de laquelle on prévient pour un colis attendu le lendemain. */
export const EVE_TIME = "18:00";

const waiting = (p: ParcelRow) => p.status !== "delivered" && !p.received_at && !!p.expected_date;

/**
 * Rappels à envoyer maintenant : la veille dès 18 h, et le jour même dès l'heure de la to-do du matin
 * (si la to-do ne l'a pas déjà cité). Chaque rappel ne part qu'une fois.
 */
export function parcelsToNotify(
  parcels: ParcelRow[],
  now: { date: string; time: string },
  tomorrow: string,
  morningTime: string,
): { eve: ParcelRow[]; day: ParcelRow[] } {
  const open = parcels.filter(waiting);
  return {
    eve: now.time >= EVE_TIME ? open.filter((p) => p.expected_date === tomorrow && !p.notified_eve_at) : [],
    day: now.time >= morningTime ? open.filter((p) => p.expected_date === now.date && !p.notified_day_at) : [],
  };
}

/** Nom court d'un colis : « Galaxus (La Poste) », « Colis DHL », « Ton colis ». */
export function parcelLabel(p: Pick<ParcelRow, "merchant" | "carrier" | "description">): string {
  const carrier = p.carrier ? CARRIER_NAMES[p.carrier] : null;
  if (p.merchant) return carrier ? `${p.merchant} (${carrier})` : p.merchant;
  if (p.description) return carrier ? `${p.description} (${carrier})` : p.description;
  return carrier ? `Colis ${carrier}` : "Ton colis";
}

/** Phrase d'une notification de colis. */
export function parcelNotice(list: ParcelRow[], when: "eve" | "day"): { title: string; body: string } {
  const names = list.map(parcelLabel);
  const several = list.length > 1;
  if (when === "eve") {
    return {
      title: several ? `${list.length} colis arrivent demain` : "Un colis arrive demain",
      body: `${names.join(", ")} : livraison prévue demain. Pense à être là ou à prévoir un lieu de dépôt.`,
    };
  }
  return {
    title: several ? `${list.length} colis arrivent aujourd'hui` : "Ton colis arrive aujourd'hui",
    body: `${names.join(", ")} : livraison prévue aujourd'hui.`,
  };
}
