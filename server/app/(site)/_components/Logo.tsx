/** Le logo d'Elio en HTML : trois créneaux qui se rangent, comme l'icône de l'app. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <span className="logo" style={{ fontSize: size }} aria-hidden>
      <i style={{ width: "0.34em" }} />
      <i style={{ width: "0.52em", opacity: 1 }} />
      <i style={{ width: "0.26em" }} />
    </span>
  );
}
