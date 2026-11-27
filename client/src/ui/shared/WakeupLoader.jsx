const CARDS = ['uno-red', 'uno-yellow', 'uno-green', 'uno-blue'];

export function WakeupLoader() {
  return (
    <div
      role="status"
      aria-label="Loading"
      className="uno-bg relative flex min-h-dvh w-full items-center justify-center overflow-hidden"
    >
      <div className="uno-grain pointer-events-none absolute inset-0" />
      <div className="relative flex items-center gap-3">
        {CARDS.map((tone, idx) => (
          <div
            key={tone}
            style={{ animationDelay: `${idx * 130}ms` }}
            className={`animate-comic-float ${tone} h-14 w-10 rounded-xl border-2 border-white`}
          />
        ))}
      </div>
    </div>
  );
}
