import { Award, Compass, Flame, MessageSquareText } from 'lucide-react';
import type { SpotterBadge, SpotterBadgeId } from '../../utils/badges';

interface SpotterBadgesProps {
  badges: SpotterBadge[] | undefined;
  size?: 'xs' | 'sm';
  align?: 'start' | 'center';
  className?: string;
}

const ACCENT_CLASSES: Record<SpotterBadge['accent'], string> = {
  lime: 'border-[#B8FF2C]/40 bg-[#B8FF2C]/10 text-[#B8FF2C]',
  sky: 'border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#38BDF8]',
  coral: 'border-[#FF5E3A]/40 bg-[#FF5E3A]/10 text-[#FF5E3A]',
  amber: 'border-[#F59E0B]/40 bg-[#F59E0B]/10 text-[#FBBF24]',
};

function BadgeIcon({ id, className }: { id: SpotterBadgeId; className: string }) {
  switch (id) {
    case 'pioneer':
      return <Compass className={className} aria-hidden="true" />;
    case 'scout':
      return <Award className={className} aria-hidden="true" />;
    case 'critic':
      return <MessageSquareText className={className} aria-hidden="true" />;
    case 'on_the_ground':
      return <Flame className={className} aria-hidden="true" />;
  }
}

export function SpotterBadges({
  badges,
  size = 'xs',
  align = 'start',
  className = '',
}: SpotterBadgesProps) {
  if (!badges || badges.length === 0) return null;

  const sizeClass =
    size === 'sm' ? 'px-2.5 py-1 text-xs gap-1.5' : 'px-2 py-0.5 text-[10px] gap-1';
  const iconClass = size === 'sm' ? 'h-3.5 w-3.5 shrink-0' : 'h-3 w-3 shrink-0';

  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        align === 'center' ? 'justify-center' : 'justify-start'
      } ${className}`}
    >
      {badges.map((badge) => (
        <span
          key={badge.id}
          title={badge.description}
          className={`inline-flex items-center rounded-md border font-semibold whitespace-nowrap ${sizeClass} ${ACCENT_CLASSES[badge.accent]}`}
        >
          <BadgeIcon id={badge.id} className={iconClass} />
          <span>{badge.label}</span>
        </span>
      ))}
    </div>
  );
}
