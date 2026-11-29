import type { ReactNode } from 'react';

type PageHeroProps = {
  eyebrow: string;
  title: string;
  subtitle?: ReactNode;
};

// The page hero pattern of docs/DESIGN.md §3: eyebrow, Fraunces heading closed
// by a moss full stop, and an optional one-line ink-soft tagline.
export function PageHero({ eyebrow, title, subtitle }: PageHeroProps) {
  return (
    <header className="space-y-3">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="font-display text-4xl leading-[1.05] tracking-tight sm:text-5xl">
        {title}
        <span className="text-moss">.</span>
      </h1>
      {subtitle && (
        <p className="max-w-md text-[0.95rem] leading-relaxed text-ink-soft">{subtitle}</p>
      )}
    </header>
  );
}
