import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

type Props = {
  title: string;
  count: number;
  children: ReactNode;
};

// A group that starts collapsed and opens on tap — the chevron toggle the
// Settings panels already use, for the Archived group and the Metrics Archived section.
export function CollapsibleGroup({ title, count, children }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center gap-2 rounded-md border border-hairline bg-card px-3 py-2 text-left text-sm font-medium uppercase tracking-wide text-ink-soft hover:bg-paper-deep"
      >
        {open ? (
          <ChevronDown className="h-4 w-4" aria-hidden />
        ) : (
          <ChevronRight className="h-4 w-4" aria-hidden />
        )}
        {title} ({count})
      </button>
      {open && (
        <div id={panelId} className="mt-2">
          {children}
        </div>
      )}
    </div>
  );
}
