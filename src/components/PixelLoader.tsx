export function PixelLoader({ label = 'Загрузка...' }: { label?: string }) {
  return (
    <div className="panel pixel-loader-panel" role="status" aria-live="polite">
      <div className="pixel-loader-bar" aria-hidden="true">
        {Array.from({ length: 8 }, (_, idx) => (
          <span
            key={idx}
            className="pixel-loader-cell"
            style={{ animationDelay: `${idx * 0.1}s` }}
          />
        ))}
      </div>
      <span className="pixel-loader-text">{label}</span>
    </div>
  );
}
