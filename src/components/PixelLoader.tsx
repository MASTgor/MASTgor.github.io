export function PixelLoader({ label = 'Загрузка...' }: { label?: string }) {
  return (
    <div className="panel v3-card is-lagoon loader-card" role="status" aria-live="polite">
      <div className="bar-marker loader-marker" aria-hidden="true">
        <span className="bar-marker-fill loader-marker-fill" />
      </div>
      <span className="loader-text">{label}</span>
    </div>
  );
}
