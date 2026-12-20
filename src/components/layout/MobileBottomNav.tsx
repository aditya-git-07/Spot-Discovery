import { Bookmark, Compass, Map as MapIcon, PlusCircle, Trophy } from 'lucide-react';
import type { AppRoute } from './TopNav';

interface MobileBottomNavProps {
  route: AppRoute;
  savedCount: number;
  onNavigate: (route: AppRoute) => void;
}

/**
 * Fixed 56px mobile bottom tab bar (5 thumb-zone destinations).
 * Keeps total sticky mobile chrome safely under 15% of viewport height.
 */
export function MobileBottomNav({ route, savedCount, onNavigate }: MobileBottomNavProps) {
  const tabs = [
    {
      label: 'Discover',
      icon: Compass,
      target: { view: 'discover' } as AppRoute,
      active: route.view === 'discover' || route.view === 'spot',
    },
    {
      label: 'Map',
      icon: MapIcon,
      target: { view: 'map' } as AppRoute,
      active: route.view === 'map',
    },
    {
      label: 'Spotters',
      icon: Trophy,
      target: { view: 'spotters' } as AppRoute,
      active: route.view === 'spotters',
    },
    {
      label: savedCount > 0 ? `Saved (${savedCount})` : 'Saved',
      icon: Bookmark,
      target: { view: 'saved' } as AppRoute,
      active: route.view === 'saved',
    },
    {
      label: 'Submit',
      icon: PlusCircle,
      target: { view: 'submit' } as AppRoute,
      active: route.view === 'submit',
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[#23282E] bg-[#0B0D0E]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md"
    >
      <div className="grid h-14 grid-cols-5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.target.view}
              type="button"
              onClick={() => onNavigate(tab.target)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                tab.active ? 'text-[#B8FF2C]' : 'text-[#848E9A] hover:text-[#F3F5F7]'
              }`}
            >
              <Icon className="h-[19px] w-[19px]" strokeWidth={tab.active ? 2.25 : 1.75} aria-hidden="true" />
              <span className="truncate max-w-[70px] whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
