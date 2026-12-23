// Vacances scolaires connues, recopiées à la main une fois par an (voir « Les dates importantes » dans le README).
// Chaque période va du premier au dernier jour sans école, week-ends compris.
//
// Suisse : école obligatoire, dates relevées le 23.12.2026 sur des sites qui reprennent la liste CDIP (calendum.ch,
// feriolo.ch, gugugaga.ch), gardées quand ils concordent. La liste CDIP elle-même (edudoc.ch) n'a pas pu être ouverte :
// à comparer à la prochaine mise à jour. Une période laissée à chaque commune (sport à AG, BE, GR, SG, ZH ; été à AG) ou
// pas encore publiée (automne et Noël à SZ) est absente : mieux vaut se taire que donner une fausse date.
// Valais : partie romande. Berne : partie germanophone (le Jura bernois a d'autres dates).
// France : calendriers 2026-2027 et 2027-2028, métropole sans la Corse, d'après deux sites qui reprennent le ministère.

export type SchoolPeriod = { name: "fevrier" | "hiver" | "printemps" | "ascension" | "ete" | "automne" | "toussaint" | "noel"; start: string; end: string };

type Range = readonly [start: string, end: string] | null;

/** Une ligne par canton, année 2027 : février, printemps, été, automne ("MM-JJ"), puis Noël 2027 (fin en janvier 2028). */
const CH_2027: Record<string, readonly [Range, Range, Range, Range, Range]> = {
  AG: [null, ["04-10", "04-25"], null, ["10-02", "10-17"], ["12-24", "01-09"]],
  AI: [["02-05", "02-14"], ["04-10", "04-25"], ["07-03", "08-15"], ["10-02", "10-17"], ["12-18", "01-02"]],
  AR: [null, ["04-10", "04-25"], ["07-10", "08-15"], ["10-09", "10-24"], ["12-18", "01-02"]],
  BE: [null, ["04-10", "04-25"], ["07-03", "08-15"], ["09-25", "10-17"], ["12-24", "01-09"]],
  BL: [["02-06", "02-21"], ["03-20", "04-04"], ["07-03", "08-15"], ["10-02", "10-17"], ["12-18", "01-02"]],
  BS: [["02-06", "02-21"], ["03-20", "04-04"], ["07-03", "08-15"], ["10-02", "10-17"], ["12-18", "01-02"]],
  FR: [["02-06", "02-14"], ["03-26", "04-11"], ["07-10", "08-25"], ["10-16", "11-01"], ["12-18", "01-02"]],
  GE: [["02-13", "02-21"], ["03-26", "04-11"], ["07-03", "08-25"], ["10-23", "10-31"], ["12-24", "01-09"]],
  GL: [["01-30", "02-07"], ["04-01", "04-18"], ["07-03", "08-15"], ["10-09", "10-24"], ["12-24", "01-09"]],
  GR: [null, ["04-17", "05-02"], ["07-03", "08-15"], ["10-09", "10-24"], ["12-23", "01-05"]],
  JU: [["02-13", "02-21"], ["03-26", "04-11"], ["07-03", "08-15"], ["10-02", "10-17"], ["12-23", "01-09"]],
  LU: [["01-30", "02-14"], ["03-26", "04-11"], ["07-03", "08-15"], ["09-25", "10-10"], ["12-18", "01-02"]],
  NE: [["02-27", "03-07"], ["03-26", "04-11"], ["07-03", "08-15"], ["10-02", "10-17"], ["12-23", "01-09"]],
  NW: [["01-30", "02-14"], ["03-26", "04-11"], ["07-03", "08-15"], ["09-25", "10-10"], ["12-18", "01-02"]],
  OW: [["01-30", "02-14"], ["03-26", "04-11"], ["07-03", "08-15"], ["09-25", "10-10"], ["12-24", "01-06"]],
  SG: [null, ["04-10", "04-25"], ["07-10", "08-15"], ["10-02", "10-24"], ["12-18", "01-02"]],
  SH: [["01-30", "02-14"], ["04-17", "05-02"], ["07-10", "08-15"], ["10-02", "10-24"], ["12-24", "01-02"]],
  SO: [["02-06", "02-21"], ["04-10", "04-25"], ["07-10", "08-15"], ["10-02", "10-24"], ["12-25", "01-09"]],
  SZ: [["02-27", "03-07"], ["05-01", "05-16"], ["07-10", "08-22"], null, null],
  TG: [["01-30", "02-07"], ["03-26", "04-11"], ["07-10", "08-15"], ["10-09", "10-24"], ["12-18", "01-02"]],
  TI: [["02-06", "02-14"], ["03-26", "04-04"], ["06-17", "08-29"], ["10-30", "11-07"], ["12-24", "01-09"]],
  UR: [["02-27", "03-07"], ["05-01", "05-17"], ["07-03", "08-15"], ["10-02", "10-17"], ["12-24", "01-09"]],
  VD: [["02-06", "02-14"], ["03-26", "04-11"], ["07-03", "08-22"], ["10-09", "10-24"], ["12-24", "01-09"]],
  VS: [["02-06", "02-14"], ["03-26", "04-04"], ["06-26", "08-18"], ["10-14", "10-24"], ["12-23", "01-09"]],
  ZG: [["02-06", "02-21"], ["04-17", "05-02"], ["07-03", "08-15"], ["10-02", "10-17"], ["12-23", "01-05"]],
  ZH: [null, ["04-24", "05-09"], ["07-17", "08-22"], ["10-09", "10-24"], ["12-18", "01-02"]],
};
const CH_NAMES = ["fevrier", "printemps", "ete", "automne", "noel"] as const;

/** Fin des vacances de Noël 2026 dans les cantons latins, pour rappeler la reprise de janvier 2027. */
const CH_NOEL_2026: Record<string, readonly [string, string]> = {
  FR: ["2026-12-19", "2027-01-03"],
  GE: ["2026-12-24", "2027-01-10"],
  JU: ["2026-12-24", "2027-01-10"],
  NE: ["2026-12-19", "2027-01-03"],
  TI: ["2026-12-24", "2027-01-06"],
  VD: ["2026-12-24", "2027-01-10"],
  VS: ["2026-12-24", "2027-01-10"],
};

const FR_ALL: SchoolPeriod[] = [
  { name: "noel", start: "2026-12-19", end: "2027-01-03" },
  { name: "ascension", start: "2027-05-06", end: "2027-05-09" },
  { name: "ete", start: "2027-07-03", end: "2027-09-01" },
  { name: "toussaint", start: "2027-10-23", end: "2027-11-07" },
  { name: "noel", start: "2027-12-18", end: "2028-01-02" },
];
const FR_ZONES: Record<string, SchoolPeriod[]> = {
  A: [
    { name: "hiver", start: "2027-02-13", end: "2027-02-28" },
    { name: "printemps", start: "2027-04-10", end: "2027-04-25" },
    { name: "hiver", start: "2028-02-19", end: "2028-03-05" },
    { name: "printemps", start: "2028-04-22", end: "2028-05-08" },
  ],
  B: [
    { name: "hiver", start: "2027-02-20", end: "2027-03-07" },
    { name: "printemps", start: "2027-04-17", end: "2027-05-02" },
    { name: "hiver", start: "2028-02-05", end: "2028-02-20" },
    { name: "printemps", start: "2028-04-08", end: "2028-04-23" },
  ],
  C: [
    { name: "hiver", start: "2027-02-06", end: "2027-02-21" },
    { name: "printemps", start: "2027-04-03", end: "2027-04-18" },
    { name: "hiver", start: "2028-02-12", end: "2028-02-27" },
    { name: "printemps", start: "2028-04-15", end: "2028-05-01" },
  ],
};

export const CANTONS = Object.keys(CH_2027);
export const FRENCH_ZONES = Object.keys(FR_ZONES);

/** Toutes les périodes connues pour ce canton ou cette zone, dans l'ordre. Vide ailleurs. */
export function schoolPeriods(country: string, area: string | null): SchoolPeriod[] {
  if (!area) return [];
  const out: SchoolPeriod[] = [];
  if (country === "CH" && CH_2027[area]) {
    const before = CH_NOEL_2026[area];
    if (before) out.push({ name: "noel", start: before[0], end: before[1] });
    CH_2027[area].forEach((r, i) => {
      if (r) out.push({ name: CH_NAMES[i], start: `2027-${r[0]}`, end: `${r[1] < r[0] ? 2028 : 2027}-${r[1]}` });
    });
  }
  if (country === "FR" && FR_ZONES[area]) out.push(...FR_ALL, ...FR_ZONES[area]);
  return out.sort((a, b) => a.start.localeCompare(b.start));
}
