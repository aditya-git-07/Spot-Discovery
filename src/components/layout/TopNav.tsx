import { useEffect, useRef, useState } from 'react';
import { Bookmark, ChevronDown, LogOut, ShieldCheck, UserPen } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { SpotterAvatar } from '../shared/SpotterAvatar';
import { registerTimedClick } from '../../utils/easterEggs';

export type AppRoute =
  | { view: 'discover' }
  | { view: 'map' }
  | { view: 'spotters' }
  | { view: 'saved' }
  | { view: 'submit' }
  | { view: 'about' }
  | { view: 'admin' }
  | { view: 'spot'; slug: string };

interface TopNavProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  onOpenEditProfile: () => void;
  onSignOut: () => void | Promise<void>;
  onLogoEasterEgg?: () => void;
}

/**
 * Clean 3-zone top bar contract:
 * [Brand wordmark] — [5 concise 1-word nav links] — [Sign In or Account avatar menu + primary CTA]
 * On mobile (<768px): [Brand] — [About + Sign In or compact 3D avatar dropdown].
 */
export function TopNav({
  route,
  onNavigate,
  onOpenEditProfile,
  onSignOut,
  onLogoEasterEgg,
}: TopNavProps) {
  const { profile, loadingAuth, openAuthPrompt } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoSpinning, setLogoSpinning] = useState(false);
  const desktopMenuRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const logoClicksRef = useRef<number[]>([]);
  const logoSpinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (logoSpinTimerRef.current !== null) {
        window.clearTimeout(logoSpinTimerRef.current);
      }
    };
  }, []);

  function handleLogoClick() {
    onNavigate({ view: 'discover' });
    const result = registerTimedClick(logoClicksRef.current, Date.now(), 1500, 3);
    logoClicksRef.current = result.nextTimestamps;
    if (result.triggered) {
      setLogoSpinning(false);
      window.requestAnimationFrame(() => {
        setLogoSpinning(true);
      });
      if (logoSpinTimerRef.current !== null) {
        window.clearTimeout(logoSpinTimerRef.current);
      }
      logoSpinTimerRef.current = window.setTimeout(() => {
        setLogoSpinning(false);
        logoSpinTimerRef.current = null;
      }, 780);
      onLogoEasterEgg?.();
    }
  }

  const isModerator = profile?.role === 'moderator' || profile?.role === 'admin';

  useEffect(() => {
    if (!menuOpen) return;
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      const insideDesktop = desktopMenuRef.current?.contains(target) ?? false;
      const insideMobile = mobileMenuRef.current?.contains(target) ?? false;
      if (!insideDesktop && !insideMobile) {
        setMenuOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!profile && menuOpen) {
      setMenuOpen(false);
    }
  }, [profile, menuOpen]);

  const navItems: Array<{ label: string; target: AppRoute; active: boolean }> = [
    {
      label: 'Discover',
      target: { view: 'discover' },
      active: route.view === 'discover' || route.view === 'spot',
    },
    { label: 'Map', target: { view: 'map' }, active: route.view === 'map' },
    { label: 'Spotters', target: { view: 'spotters' }, active: route.view === 'spotters' },
    {
      label: 'Saved',
      target: { view: 'saved' },
      active: route.view === 'saved' || route.view === 'admin',
    },
    { label: 'About', target: { view: 'about' }, active: route.view === 'about' },
  ];

  const renderAccountMenu = () => {
    if (!profile) return null;
    return (
      <div
        role="menu"
        aria-label="Account menu"
        className="absolute right-0 z-50 mt-2 w-56 max-w-[calc(100vw-1.5rem)] rounded-xl border border-[#23282E] bg-[#15181B] p-1.5 shadow-2xl"
      >
        <div className="border-b border-[#23282E] px-2.5 py-2">
          <p className="truncate text-xs font-semibold text-[#F3F5F7]">
            {profile.displayName}
          </p>
          <p className="truncate text-[11px] text-[#848E9A]">@{profile.handle}</p>
        </div>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMenuOpen(false);
            onOpenEditProfile();
          }}
          className="mt-1 flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#D4DAE2] hover:bg-[#0B0D0E] hover:text-[#B8FF2C] cursor-pointer"
        >
          <UserPen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Edit Profile &amp; Avatar</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMenuOpen(false);
            onNavigate({ view: 'saved' });
          }}
          className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#D4DAE2] hover:bg-[#0B0D0E] hover:text-[#F3F5F7] cursor-pointer"
        >
          <Bookmark className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Saved &amp; Submissions</span>
        </button>

        {isModerator && (
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onNavigate({ view: 'admin' });
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-[#B8FF2C] hover:bg-[#0B0D0E] cursor-pointer"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Moderation Queue</span>
          </button>
        )}

        <div className="my-1 border-t border-[#23282E]" />

        <button
          type="button"
          role="menuitem"
          onClick={() => {
            setMenuOpen(false);
            void onSignOut();
          }}
          className="flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-[#FF5E3A] transition-colors hover:bg-[#FF5E3A]/12 hover:text-[#FF7757] cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Log Out</span>
        </button>
      </div>
    );
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#23282E] bg-[#0B0D0E]/92 backdrop-blur-md">
      <div className="mx-auto flex h-14 md:h-16 max-w-7xl items-center justify-between gap-2 md:gap-4 lg:gap-8 px-3 sm:px-6 lg:px-8">
        {/* Zone 1: Brand logo mark + wordmark */}
        <button
          type="button"
          onClick={handleLogoClick}
          className="inline-flex items-center gap-2 sm:gap-2.5 font-display text-[15px] sm:text-lg font-bold tracking-tight text-[#F3F5F7] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <img
            src="/logo.png"
            alt=""
            width={32}
            height={32}
            className={`h-7 w-7 sm:h-8 sm:w-8 rounded-lg border border-[#23282E]/90 bg-[#0B0D0E] object-cover shrink-0 ${
              logoSpinning ? 'animate-compass-spin' : ''
            }`}
          />
          <span>Spot Discovery</span>
        </button>

        {/* Zone 2: 5 clean single-line text links (desktop/tablet) */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-4 lg:gap-7 text-sm">
          {navItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.target)}
              className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                item.active
                  ? 'text-[#F3F5F7] font-semibold'
                  : 'text-[#A8B1BC] hover:text-[#F3F5F7]'
              }`}
            >
              {item.label}
              {item.active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[21px] h-[2px] bg-[#B8FF2C]"
                />
              )}
            </button>
          ))}
        </nav>

        {/* Zone 3: Sign In or Signed-in avatar menu + primary action (desktop/tablet) */}
        <div className="hidden md:flex items-center gap-2.5 lg:gap-3 shrink-0">
          {profile ? (
            <div ref={desktopMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="inline-flex min-h-[40px] max-w-[172px] items-center gap-2 rounded-lg border border-[#23282E] bg-[#15181B] pl-1.5 pr-2.5 py-1 text-xs font-medium text-[#F3F5F7] hover:border-[#B8FF2C]/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SpotterAvatar
                  avatarId={profile.avatarId}
                  fallbackSeed={String(profile.id)}
                  size={28}
                  className="border-[#B8FF2C]/40"
                />
                <span className="truncate">{profile.displayName}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-[#848E9A] transition-transform ${
                    menuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {menuOpen && renderAccountMenu()}
            </div>
          ) : (
            !loadingAuth && (
              <button
                type="button"
                onClick={() =>
                  openAuthPrompt(
                    'Sign in with Google to save spots, post visit notes, or submit new hidden gems.',
                  )
                }
                className="inline-flex min-h-[40px] items-center rounded-lg border border-[#23282E] bg-[#15181B] px-3.5 py-2 text-xs font-semibold text-[#F3F5F7] hover:border-[#B8FF2C]/60 hover:text-[#B8FF2C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onNavigate({ view: 'submit' })}
            className="inline-flex min-h-[40px] items-center rounded-lg bg-[#B8FF2C] px-3.5 lg:px-4 py-2 text-xs lg:text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Submit a Spot
          </button>
        </div>

        {/* Compact mobile actions (< 768px): About + Sign In or 3D avatar dropdown */}
        <div className="flex md:hidden items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate({ view: 'about' })}
            className={`min-h-[36px] px-2 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              route.view === 'about'
                ? 'text-[#B8FF2C]'
                : 'text-[#A8B1BC] hover:text-[#F3F5F7]'
            }`}
          >
            About
          </button>

          {profile ? (
            <div ref={mobileMenuRef} className="relative shrink-0">
              <button
                type="button"
                aria-label="Account menu"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((prev) => !prev)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full shrink-0 transition-transform active:scale-95 cursor-pointer"
              >
                <SpotterAvatar
                  avatarId={profile.avatarId}
                  fallbackSeed={String(profile.id)}
                  size={32}
                  className="border-[#B8FF2C]/60"
                />
              </button>
              {menuOpen && renderAccountMenu()}
            </div>
          ) : (
            <button
              type="button"
              disabled={loadingAuth}
              onClick={() =>
                openAuthPrompt(
                  'Sign in with Google to save spots, post visit notes, or submit new hidden gems.',
                )
              }
              className="inline-flex min-h-[36px] items-center rounded-lg border border-[#B8FF2C]/50 bg-[#B8FF2C]/10 px-2.5 text-xs font-semibold text-[#B8FF2C] hover:bg-[#B8FF2C]/20 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
