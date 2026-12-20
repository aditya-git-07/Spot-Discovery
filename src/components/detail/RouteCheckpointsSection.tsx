import { ExternalLink, Route } from 'lucide-react';
import type { SpotCheckpoint } from '../../types/spot';
import { getCheckpointOpenPinUrl, normalizeCheckpoints } from '../../utils/checkpoints';

interface RouteCheckpointsSectionProps {
  checkpoints?: SpotCheckpoint[];
}

export function RouteCheckpointsSection({ checkpoints }: RouteCheckpointsSectionProps) {
  const ordered = checkpoints ? normalizeCheckpoints(checkpoints) : [];
  if (ordered.length === 0) return null;

  return (
    <section className="rounded-xl border border-[#23282E] bg-[#15181B] p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#23282E] pb-4">
        <div className="flex items-center gap-2.5">
          <Route className="h-5 w-5 shrink-0 text-[#B8FF2C]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-xl font-semibold text-[#F3F5F7]">
              How to Reach — Route Checkpoints
            </h2>
            <p className="mt-0.5 text-xs text-[#848E9A]">
              Step-by-step landmarks so you don&apos;t miss the turn.
            </p>
          </div>
        </div>
        <span className="text-xs font-mono-tabular text-[#848E9A]">
          {ordered.length} {ordered.length === 1 ? 'step' : 'steps'}
        </span>
      </div>

      <ol className="mt-6 space-y-0">
        {ordered.map((cp, idx) => {
          const isLast = idx === ordered.length - 1;
          const pinUrl = getCheckpointOpenPinUrl(cp);

          return (
            <li key={`${cp.step_order}-${cp.title}`} className="relative flex gap-4">
              {/* Vertical connector rail */}
              <div className="flex flex-col items-center">
                <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#B8FF2C]/55 bg-[#0B0D0E] font-mono-tabular text-xs font-bold text-[#B8FF2C]">
                  {cp.step_order}
                </span>
                {!isLast && (
                  <span
                    className="my-1 w-px flex-1 bg-gradient-to-b from-[#B8FF2C]/45 to-[#23282E]"
                    aria-hidden="true"
                  />
                )}
              </div>

              {/* Content */}
              <div
                className={`flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between ${
                  isLast ? 'pb-0' : 'pb-6'
                }`}
              >
                <div className="min-w-0 pt-0.5">
                  <h3 className="text-sm font-semibold text-[#F3F5F7]">{cp.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#A8B1BC]">{cp.instruction}</p>
                </div>

                {pinUrl && (
                  <a
                    href={pinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] w-fit shrink-0 items-center gap-1.5 rounded-lg border border-[#323942] bg-[#0B0D0E] px-3 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/60 hover:text-[#B8FF2C] transition-colors whitespace-nowrap"
                  >
                    <span>Open Pin</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
