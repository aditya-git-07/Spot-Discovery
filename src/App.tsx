import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { REGION_ANCHORS, getDefaultRegion } from './data/regions';
import { SPOT_CATEGORIES } from './data/categories';
import type {
  CheckinStatus,
  RegionAnchor,
  Spot,
  SpotCategory,
  SpotCheckinSummary,
  SpotFilters,
} from './types/spot';
import {
  attachDistance,
  buildFilterSearchParams,
  filterAndSortSpots,
  parseFiltersFromSearchParams,
} from './utils/filters';
import {
  clearLocationPreference,
  loadLocationPreference,
  loadLocationPromptDismissed,
  loadPreferredRegionId,
  loadSecretScoutUnlocked,
  saveLocationPreference,
  saveLocationPromptDismissed,
  saveSecretScoutUnlocked,
} from './utils/storage';
import {
  advanceKonamiBuffer,
  logDevToolsGreeting,
  pickExplorerMessage,
  registerTimedClick,
} from './utils/easterEggs';
import {
  filterSpotsByLocationScope,
  formatRegionLabel,
  matchUserLocationToRegion,
  type LocationScope,
} from './utils/location';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { authFetch } from './lib/firebase';
import { TopNav, type AppRoute } from './components/layout/TopNav';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { FilterDrawer } from './components/discovery/FilterDrawer';
import { AuthPromptModal } from './components/shared/AuthPromptModal';
import { EditProfileModal } from './components/shared/EditProfileModal';
import { LocationPromptBanner } from './components/shared/LocationPromptBanner';
import { KonamiBurstOverlay, NightScoutOverlay } from './components/shared/EasterEggOverlays';
import { DiscoverView } from './components/views/DiscoverView';
import { LeaderboardView } from './components/views/LeaderboardView';
import { MapView } from './components/views/MapView';
import { SpotDetailView } from './components/views/SpotDetailView';
import { SavedProfileView } from './components/views/SavedProfileView';
import { SubmitSpotView, type PrefillLocation } from './components/views/SubmitSpotView';
import { AboutView } from './components/views/AboutView';
import { AdminModerationView } from './components/views/AdminModerationView';

function parseRouteFromPath(pathname: string): AppRoute {
  if (pathname === '/map') return { view: 'map' };
  if (pathname === '/spotters' || pathname === '/leaderboard') return { view: 'spotters' };
  if (pathname === '/saved' || pathname === '/profile') return { view: 'saved' };
  if (pathname === '/submit') return { view: 'submit' };
  if (pathname === '/about') return { view: 'about' };
  if (pathname === '/admin') return { view: 'admin' };
  if (pathname.startsWith('/spots/')) {
    const slug = pathname.slice('/spots/'.length).trim();
    if (slug.length > 0) return { view: 'spot', slug };
  }
  return { view: 'discover' };
}

function routeToPath(route: AppRoute): string {
  switch (route.view) {
    case 'discover':
      return '/';
    case 'map':
      return '/map';
    case 'spotters':
      return '/spotters';
    case 'saved':
      return '/saved';
    case 'submit':
      return '/submit';
    case 'about':
      return '/about';
    case 'admin':
      return '/admin';
    case 'spot':
      return `/spots/${route.slug}`;
  }
}

function SpotDiscoveryApp() {
  const {
    profile,
    savedIds,
    submittedSpots,
    reviewCount,
    setSavedIds,
    prependSubmittedSpot,
    openAuthPrompt,
    refreshMe,
    signOut,
  } = useAuth();

  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromPath(window.location.pathname));
  const [regions, setRegions] = useState<RegionAnchor[]>(REGION_ANCHORS);
  const [categories, setCategories] = useState<SpotCategory[]>(SPOT_CATEGORIES);
  const [catalogSpots, setCatalogSpots] = useState<Spot[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [locationScope, setLocationScope] = useState<LocationScope>(() => {
    const saved = loadLocationPreference();
    if (saved) {
      if (saved.mode === 'all') return { mode: 'all' };
      if (
        saved.mode === 'gps' &&
        typeof saved.lat === 'number' &&
        Number.isFinite(saved.lat) &&
        typeof saved.lng === 'number' &&
        Number.isFinite(saved.lng)
      ) {
        return {
          mode: 'gps',
          lat: saved.lat,
          lng: saved.lng,
          matchedRegionId: saved.matchedRegionId ?? null,
          label: saved.label ?? 'your area',
        };
      }
      if (saved.mode === 'region' && saved.regionId) {
        return { mode: 'region', regionId: saved.regionId };
      }
    }
    return { mode: 'region', regionId: loadPreferredRegionId(getDefaultRegion().id) };
  });
  const [hasLocationDecision, setHasLocationDecision] = useState<boolean>(
    () => loadLocationPreference() !== null || loadLocationPromptDismissed(),
  );
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [locationPickerOpen, setLocationPickerOpen] = useState(false);
  const [submitPrefill, setSubmitPrefill] = useState<PrefillLocation | null>(null);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [leaderboardRefreshKey, setLeaderboardRefreshKey] = useState(0);
  const [filters, setFilters] = useState<SpotFilters>(() =>
    parseFiltersFromSearchParams(window.location.search),
  );
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: 'lime' | 'coral';
    dismissible?: boolean;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [nightScoutActive, setNightScoutActive] = useState(false);
  const nightScoutTimerRef = useRef<number | null>(null);
  const fafoClicksRef = useRef<number[]>([]);
  const [konamiBurstActive, setKonamiBurstActive] = useState(false);
  const konamiTimerRef = useRef<number | null>(null);
  const konamiBufferRef = useRef<string[]>([]);
  const [secretScoutUnlocked, setSecretScoutUnlocked] = useState<boolean>(() =>
    loadSecretScoutUnlocked(),
  );

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (
      message: string,
      tone: 'lime' | 'coral' = 'lime',
      options?: { durationMs?: number; dismissible?: boolean },
    ) => {
      setToast({ message, tone, dismissible: options?.dismissible });
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, options?.durationMs ?? 3200);
    },
    [],
  );

  useEffect(() => {
    logDevToolsGreeting();
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (nightScoutTimerRef.current !== null) {
        window.clearTimeout(nightScoutTimerRef.current);
      }
      if (konamiTimerRef.current !== null) {
        window.clearTimeout(konamiTimerRef.current);
      }
    };
  }, []);

  // Konami code (↑ ↑ ↓ ↓ ← → ← → B A) unlocks Secret Scout badge
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      const res = advanceKonamiBuffer(konamiBufferRef.current, event.key);
      konamiBufferRef.current = res.nextBuffer;
      if (res.unlocked) {
        saveSecretScoutUnlocked(true);
        setSecretScoutUnlocked(true);
        setKonamiBurstActive(false);
        window.requestAnimationFrame(() => setKonamiBurstActive(true));
        if (konamiTimerRef.current !== null) {
          window.clearTimeout(konamiTimerRef.current);
        }
        konamiTimerRef.current = window.setTimeout(() => {
          setKonamiBurstActive(false);
          konamiTimerRef.current = null;
        }, 2400);
        showToast('Secret Scout unlocked. Welcome to the after-hours club.', 'lime', {
          durationMs: 4200,
          dismissible: true,
        });
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showToast]);

  const handleFafoTaglineClick = useCallback(() => {
    const res = registerTimedClick(fafoClicksRef.current, Date.now(), 3000, 5);
    fafoClicksRef.current = res.nextTimestamps;
    if (res.triggered) {
      setNightScoutActive(true);
      if (nightScoutTimerRef.current !== null) {
        window.clearTimeout(nightScoutTimerRef.current);
      }
      nightScoutTimerRef.current = window.setTimeout(() => {
        setNightScoutActive(false);
        nightScoutTimerRef.current = null;
      }, 6000);
      showToast('You fcked around. You found out. Respect.', 'lime', {
        durationMs: 6000,
        dismissible: true,
      });
    }
  }, [showToast]);

  const handleLogoEasterEgg = useCallback(() => {
    showToast(pickExplorerMessage(), 'lime', {
      durationMs: 3800,
      dismissible: true,
    });
  }, [showToast]);

  const invalidateLeaderboard = useCallback(() => {
    setLeaderboardRefreshKey((prev) => prev + 1);
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const [regRes, catRes, spotsRes] = await Promise.all([
        fetch('/api/regions'),
        fetch('/api/categories'),
        fetch('/api/spots'),
      ]);
      if (!regRes.ok || !catRes.ok || !spotsRes.ok) {
        throw new Error('Could not load discovery catalog.');
      }
      const regData = (await regRes.json()) as { items: RegionAnchor[] };
      const catData = (await catRes.json()) as { items: SpotCategory[] };
      const spotsData = (await spotsRes.json()) as { items: Spot[] };

      if (regData.items.length > 0) {
        setRegions(regData.items);
        setLocationScope((prev) => {
          if (prev.mode === 'region') {
            return regData.items.some((r) => r.id === prev.regionId)
              ? prev
              : {
                  mode: 'region',
                  regionId: regData.items.find((r) => r.isDefault)?.id ?? regData.items[0].id,
                };
          }
          if (prev.mode === 'gps') {
            const matched = matchUserLocationToRegion(prev.lat, prev.lng, regData.items);
            return {
              ...prev,
              matchedRegionId: matched.matchedRegion?.id ?? null,
              label: matched.cityLabel,
            };
          }
          return prev;
        });
      }
      if (catData.items.length > 0) {
        setCategories(catData.items);
      }
      setCatalogSpots(spotsData.items);
    } catch {
      setCatalogError('Unable to load spots right now. Please refresh in a moment.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // Sync browser back/forward navigation and URL query string filters
  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseRouteFromPath(window.location.pathname));
      setFilters(parseFiltersFromSearchParams(window.location.search));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (route.view !== 'discover' && route.view !== 'map') return;
    const params = buildFilterSearchParams(filters);
    const query = params.toString();
    const nextUrl = query ? `${window.location.pathname}?${query}` : window.location.pathname;
    const currentUrl = `${window.location.pathname}${window.location.search}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [filters, route.view]);

  function navigate(nextRoute: AppRoute) {
    const basePath = routeToPath(nextRoute);
    const query =
      nextRoute.view === 'discover' || nextRoute.view === 'map'
        ? buildFilterSearchParams(filters).toString()
        : '';
    const nextUrl = query ? `${basePath}?${query}` : basePath;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.pushState(null, '', nextUrl);
    }
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSignOut() {
    setEditProfileOpen(false);
    await signOut();
    if (route.view === 'admin' || route.view === 'saved') {
      navigate({ view: 'discover' });
    }
    showToast('Signed out', 'coral');
  }

  function handleChangeAnchor(regionId: string) {
    const nextScope: LocationScope = { mode: 'region', regionId };
    setLocationScope(nextScope);
    setGpsError(null);
    setHasLocationDecision(true);
    saveLocationPromptDismissed(true);
    saveLocationPreference({ mode: 'region', regionId, updatedAt: new Date().toISOString() });
  }

  function handleSelectAllCities() {
    setLocationScope({ mode: 'all' });
    setGpsError(null);
    setHasLocationDecision(true);
    saveLocationPromptDismissed(true);
    saveLocationPreference({ mode: 'all', updatedAt: new Date().toISOString() });
  }

  function handleResetLocation() {
    clearLocationPreference();
    saveLocationPromptDismissed(false);
    setHasLocationDecision(false);
    setGpsError(null);
    const fallbackId = regions.find((r) => r.isDefault)?.id ?? regions[0]?.id ?? getDefaultRegion().id;
    setLocationScope({ mode: 'region', regionId: fallbackId });
  }

  function handleDismissLocationPrompt() {
    setHasLocationDecision(true);
    saveLocationPromptDismissed(true);
  }

  function handleDetectGps() {
    if (!('geolocation' in navigator)) {
      setGpsError('Location detection is unavailable in this browser. Choose a city manually.');
      return;
    }
    setDetectingGps(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Math.round(position.coords.latitude * 1_000_000) / 1_000_000;
        const lng = Math.round(position.coords.longitude * 1_000_000) / 1_000_000;
        const match = matchUserLocationToRegion(lat, lng, regions);
        const nextScope: LocationScope = {
          mode: 'gps',
          lat,
          lng,
          matchedRegionId: match.matchedRegion?.id ?? null,
          label: match.cityLabel,
        };
        setLocationScope(nextScope);
        setHasLocationDecision(true);
        saveLocationPromptDismissed(true);
        saveLocationPreference({
          mode: 'gps',
          lat,
          lng,
          matchedRegionId: nextScope.matchedRegionId,
          label: nextScope.label,
          updatedAt: new Date().toISOString(),
        });
        setDetectingGps(false);
      },
      (geoError) => {
        setDetectingGps(false);
        setGpsError(
          geoError.code === geoError.PERMISSION_DENIED
            ? 'Location permission denied. You can continue browsing or choose a city manually.'
            : 'Could not detect your location right now. Choose a city manually instead.',
        );
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  }

  function handleAddFirstSpotForLocation() {
    if (locationScope.mode === 'gps') {
      setSubmitPrefill({
        lat: locationScope.lat,
        lng: locationScope.lng,
        locality: locationScope.label,
        regionId: locationScope.matchedRegionId ?? undefined,
      });
    } else {
      setSubmitPrefill(null);
    }
    navigate({ view: 'submit' });
  }

  function handleBrowseChennai() {
    const chennaiRegion =
      regions.find((r) => r.slug === 'srm-ktr') ??
      regions.find((r) => r.city.toLowerCase() === 'chennai') ??
      regions.find((r) => r.isDefault) ??
      regions[0];
    if (chennaiRegion) {
      handleChangeAnchor(chennaiRegion.id);
    }
  }

  async function handleToggleSave(spotId: string) {
    if (!profile) {
      openAuthPrompt('Sign in with Google to save spots to your shortlist.');
      return;
    }

    const optimistic = savedIds.includes(spotId)
      ? savedIds.filter((id) => id !== spotId)
      : [...savedIds, spotId];
    setSavedIds(optimistic);

    try {
      const response = await authFetch('/api/bookmarks/toggle', {
        method: 'POST',
        body: JSON.stringify({ spotId }),
      });
      if (response.status === 401) {
        setSavedIds(savedIds);
        openAuthPrompt('Your session expired. Sign in again to save spots.');
        return;
      }
      if (!response.ok) {
        throw new Error('Could not update bookmark.');
      }
      const data = (await response.json()) as { savedSpotIds: string[] };
      setSavedIds(data.savedSpotIds);
    } catch {
      setSavedIds(savedIds);
    }
  }

  async function handleAddReview(
    spotId: string,
    payload: { rating: number; body: string; stillOpenVote: boolean },
  ): Promise<{ ok: boolean; error?: string }> {
    try {
      const response = await authFetch(`/api/spots/${encodeURIComponent(spotId)}/reviews`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (response.status === 401) {
        openAuthPrompt('Your session expired. Sign in again to post a note.');
        return { ok: false, error: 'Please sign in again.' };
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        return { ok: false, error: body?.error ?? 'Could not save your note.' };
      }
      await Promise.all([loadCatalog(), refreshMe()]);
      invalidateLeaderboard();
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error. Please try again.' };
    }
  }

  async function handleCheckin(
    spotId: string,
    status: CheckinStatus,
  ): Promise<{ ok: boolean; latestCheckin?: SpotCheckinSummary | null; error?: string }> {
    try {
      const response = await authFetch(`/api/spots/${encodeURIComponent(spotId)}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      if (response.status === 401) {
        openAuthPrompt('Your session expired. Sign in again to post a condition check-in.');
        return { ok: false, error: 'Please sign in again.' };
      }
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        return { ok: false, error: body?.error ?? 'Could not save your check-in.' };
      }
      const data = (await response.json()) as { latestCheckin?: SpotCheckinSummary | null };
      setCatalogSpots((prev) =>
        prev.map((s) =>
          s.id === spotId ? { ...s, latestCheckin: data.latestCheckin ?? null } : s,
        ),
      );
      void refreshMe();
      invalidateLeaderboard();
      return { ok: true, latestCheckin: data.latestCheckin ?? null };
    } catch {
      return { ok: false, error: 'Network error. Please try again.' };
    }
  }

  const activeRegion = useMemo(() => {
    const targetRegionId =
      locationScope.mode === 'region'
        ? locationScope.regionId
        : locationScope.mode === 'gps'
          ? locationScope.matchedRegionId
          : null;
    return (
      (targetRegionId ? regions.find((region) => region.id === targetRegionId) : undefined) ??
      regions.find((region) => region.isDefault) ??
      regions[0] ??
      getDefaultRegion()
    );
  }, [regions, locationScope]);

  const usingGps = locationScope.mode === 'gps';

  const distanceAnchor = useMemo<RegionAnchor>(() => {
    if (locationScope.mode === 'gps') {
      return {
        ...activeRegion,
        shortLabel: locationScope.label,
        lat: locationScope.lat,
        lng: locationScope.lng,
      };
    }
    return activeRegion;
  }, [activeRegion, locationScope]);

  const allCatalogSpotsWithDistance = useMemo(
    () => attachDistance(catalogSpots, distanceAnchor),
    [catalogSpots, distanceAnchor],
  );

  // Strictly scoped to active city/region or ~60 km radius (zero cross-city leakage)
  const scopedSpotsWithDistance = useMemo(
    () => filterSpotsByLocationScope(allCatalogSpotsWithDistance, locationScope, regions),
    [allCatalogSpotsWithDistance, locationScope, regions],
  );

  const filteredSpots = useMemo(
    () => filterAndSortSpots(scopedSpotsWithDistance, filters),
    [scopedSpotsWithDistance, filters],
  );

  const savedSpots = useMemo(
    () => allCatalogSpotsWithDistance.filter((spot) => savedIds.includes(spot.id)),
    [allCatalogSpotsWithDistance, savedIds],
  );

  const activeSpotDetail = useMemo(() => {
    if (route.view !== 'spot') return null;
    return allCatalogSpotsWithDistance.find((s) => s.slug === route.slug) ?? null;
  }, [route, allCatalogSpotsWithDistance]);

  const nearbyForDetail = useMemo(() => {
    if (!activeSpotDetail) return [];
    return [...allCatalogSpotsWithDistance]
      .filter((s) => s.id !== activeSpotDetail.id && s.regionId === activeSpotDetail.regionId)
      .sort(
        (a, b) =>
          Math.abs(a.distanceKm - activeSpotDetail.distanceKm) -
          Math.abs(b.distanceKm - activeSpotDetail.distanceKm),
      )
      .slice(0, 3);
  }, [activeSpotDetail, allCatalogSpotsWithDistance]);

  const showLocationPrompt =
    Boolean(profile) && !hasLocationDecision && (route.view === 'discover' || route.view === 'map');

  return (
    <div className="flex min-h-screen flex-col bg-[#0B0D0E] text-[#F3F5F7] pb-24 md:pb-0">
      <TopNav
        route={route}
        onNavigate={navigate}
        onOpenEditProfile={() => setEditProfileOpen(true)}
        onSignOut={handleSignOut}
        onLogoEasterEgg={handleLogoEasterEgg}
      />

      {showLocationPrompt && (
        <LocationPromptBanner
          detecting={detectingGps}
          error={gpsError}
          onDetect={handleDetectGps}
          onChooseManually={() => {
            setHasLocationDecision(true);
            saveLocationPromptDismissed(true);
            setLocationPickerOpen(true);
            if (route.view !== 'discover') navigate({ view: 'discover' });
          }}
          onDismiss={handleDismissLocationPrompt}
        />
      )}

      <main className="flex-1">
        {route.view === 'discover' && (
          <DiscoverView
            anchor={activeRegion}
            locationScope={locationScope}
            regions={regions}
            categories={categories}
            spots={filteredSpots}
            allSpots={scopedSpotsWithDistance}
            filters={filters}
            savedIds={savedIds}
            loading={loadingCatalog}
            loadError={catalogError}
            detectingGps={detectingGps}
            gpsError={gpsError}
            locationPickerOpen={locationPickerOpen}
            onLocationPickerOpenChange={setLocationPickerOpen}
            onChangeAnchor={handleChangeAnchor}
            onSelectAllCities={handleSelectAllCities}
            onDetectGps={handleDetectGps}
            onResetLocation={handleResetLocation}
            onAddFirstSpot={handleAddFirstSpotForLocation}
            onBrowseChennai={handleBrowseChennai}
            onChangeFilters={setFilters}
            onOpenFilterDrawer={() => setFilterDrawerOpen(true)}
            onOpenMapView={() => navigate({ view: 'map' })}
            onOpenSpot={(slug) => navigate({ view: 'spot', slug })}
            onToggleSave={(id) => void handleToggleSave(id)}
            onOpenLeaderboard={() => navigate({ view: 'spotters' })}
            onSubmitSpot={() => {
              setSubmitPrefill(null);
              navigate({ view: 'submit' });
            }}
            leaderboardRefreshKey={leaderboardRefreshKey}
          />
        )}

        {route.view === 'spotters' && (
          <LeaderboardView
            regions={regions}
            defaultScopeSlug={locationScope.mode === 'region' ? activeRegion.slug : 'all'}
            refreshKey={leaderboardRefreshKey}
            onSubmitSpot={() => {
              setSubmitPrefill(null);
              navigate({ view: 'submit' });
            }}
          />
        )}

        {route.view === 'map' && (
          <MapView
            anchor={distanceAnchor}
            locationScope={locationScope}
            regions={regions}
            spots={filteredSpots}
            scopedSpotsCount={scopedSpotsWithDistance.length}
            filters={filters}
            detectingGps={detectingGps}
            gpsError={gpsError}
            onChangeAnchor={handleChangeAnchor}
            onSelectAllCities={handleSelectAllCities}
            onDetectGps={handleDetectGps}
            onResetLocation={handleResetLocation}
            onAddFirstSpot={handleAddFirstSpotForLocation}
            onBrowseChennai={handleBrowseChennai}
            onOpenFilterDrawer={() => setFilterDrawerOpen(true)}
            onSelectIntent={(intent) => setFilters((prev) => ({ ...prev, intent }))}
            onClearStation={() => setFilters((prev) => ({ ...prev, stationId: null }))}
            onOpenSpot={(slug) => navigate({ view: 'spot', slug })}
          />
        )}

        {route.view === 'spot' && (
          loadingCatalog && !activeSpotDetail ? (
            <div className="mx-auto max-w-7xl px-4 py-16 text-sm text-[#A8B1BC] sm:px-6 lg:px-8">
              Loading spot details...
            </div>
          ) : activeSpotDetail ? (
            <SpotDetailView
              spot={activeSpotDetail}
              nearbySpots={nearbyForDetail}
              anchor={activeRegion}
              usingGps={usingGps}
              isSaved={savedIds.includes(activeSpotDetail.id)}
              savedIds={savedIds}
              onBack={() => navigate({ view: 'discover' })}
              onToggleSave={(id) => void handleToggleSave(id)}
              onOpenSpot={(slug) => navigate({ view: 'spot', slug })}
              onAddReview={handleAddReview}
              onCheckin={handleCheckin}
            />
          ) : (
            <div className="mx-auto max-w-2xl px-4 py-16 text-center">
              <p className="font-display text-2xl font-bold text-[#F3F5F7]">Spot not found.</p>
              <button
                type="button"
                onClick={() => navigate({ view: 'discover' })}
                className="mt-6 min-h-[44px] rounded-lg bg-[#B8FF2C] px-5 text-sm font-semibold text-[#0B0D0E] cursor-pointer"
              >
                Back to Discover
              </button>
            </div>
          )
        )}

        {route.view === 'saved' && (
          <SavedProfileView
            savedSpots={savedSpots}
            submittedSpots={submittedSpots}
            totalReviewCount={reviewCount}
            anchorLabel={formatRegionLabel(activeRegion)}
            onToggleSave={(id) => void handleToggleSave(id)}
            onOpenSpot={(slug) => navigate({ view: 'spot', slug })}
            onGoDiscover={() => navigate({ view: 'discover' })}
            onGoSubmit={() => {
              setSubmitPrefill(null);
              navigate({ view: 'submit' });
            }}
            onGoAdmin={() => navigate({ view: 'admin' })}
            onOpenEditProfile={() => setEditProfileOpen(true)}
            onSignOut={handleSignOut}
          />
        )}

        {route.view === 'submit' && (
          <SubmitSpotView
            key={submitPrefill ? `${submitPrefill.lat},${submitPrefill.lng}` : 'blank'}
            existingSpots={[...catalogSpots, ...submittedSpots]}
            regions={regions}
            categories={categories}
            defaultRegionId={submitPrefill?.regionId ?? activeRegion.id}
            prefillLocation={submitPrefill}
            onCreateSubmission={(spot) => {
              prependSubmittedSpot(spot);
              setSubmitPrefill(null);
              void refreshMe();
              invalidateLeaderboard();
            }}
            onViewSubmissions={() => navigate({ view: 'saved' })}
            onOpenSpot={(slug) => navigate({ view: 'spot', slug })}
          />
        )}

        {route.view === 'admin' && (
          <AdminModerationView
            categories={categories}
            onBack={() => navigate({ view: 'saved' })}
            onCatalogChanged={async () => {
              await loadCatalog();
              invalidateLeaderboard();
            }}
          />
        )}

        {route.view === 'about' && <AboutView />}
      </main>

      <footer className="border-t border-[#23282E] bg-[#0B0D0E]">
        <div className="mx-auto max-w-7xl px-4 pt-7 pb-6 sm:px-6 md:px-8 md:pt-10 md:pb-12">
          <div className="flex flex-col items-center justify-between gap-4 text-center text-xs text-[#848E9A] md:flex-row md:text-left">
            <div className="inline-flex items-center gap-2.5">
              <img
                src="/logo.png"
                alt=""
                width={24}
                height={24}
                className="h-6 w-6 shrink-0 rounded-md border border-[#23282E] bg-[#0B0D0E] object-cover"
              />
              <span>Spot Discovery — Student-first location discovery around SRM KTR</span>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 md:justify-end md:gap-6">
              <button
                type="button"
                onClick={() => navigate({ view: 'spotters' })}
                className="min-h-[32px] hover:text-[#F3F5F7] transition-colors cursor-pointer"
              >
                Top Spotters
              </button>
              <button
                type="button"
                onClick={() => navigate({ view: 'about' })}
                title="About Spot Discovery & Team Approved Recommendation (TAR)"
                className="min-h-[32px] hover:text-[#F3F5F7] transition-colors cursor-pointer"
              >
                About &amp; TAR
              </button>
              <button
                type="button"
                onClick={() => navigate({ view: 'submit' })}
                className="min-h-[32px] hover:text-[#F3F5F7] transition-colors cursor-pointer"
              >
                Submit a Spot
              </button>
              {(profile?.role === 'moderator' || profile?.role === 'admin') && (
                <button
                  type="button"
                  onClick={() => navigate({ view: 'admin' })}
                  className="min-h-[32px] text-[#B8FF2C] hover:text-[#C9FF59] font-medium transition-colors cursor-pointer"
                >
                  Admin
                </button>
              )}
            </div>
          </div>
          <div className="mt-6 flex flex-col items-center gap-2 border-t border-[#1C2024] pt-5">
            <button
              type="button"
              onClick={handleFafoTaglineClick}
              aria-label="fck around and find out — by the Founders"
              className="group inline-flex max-w-full items-center justify-center whitespace-nowrap rounded-md px-2 py-1 font-mono text-[10.5px] sm:text-xs tracking-[0.04em] sm:tracking-[0.06em] text-[#6E7884] transition-all duration-300 hover:text-[#B8FF2C] hover:drop-shadow-[0_0_10px_rgba(255,94,58,0.32)] focus-visible:text-[#B8FF2C] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#B8FF2C]/50 select-none cursor-pointer"
            >
              <span className="mr-1.5 text-[#FF5E3A]/60 transition-colors duration-300 group-hover:text-[#FF5E3A] group-focus-visible:text-[#FF5E3A]">
                //
              </span>
              <span>fck around and find out — by the Founders</span>
              <span
                aria-hidden="true"
                className="ml-0.5 inline-block text-[#B8FF2C] opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-hover:animate-terminal-cursor group-focus-visible:opacity-100 group-focus-visible:animate-terminal-cursor"
              >
                _
              </span>
            </button>
            {secretScoutUnlocked && (
              <span
                className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.12em] text-[#B8FF2C]/85"
                title="Unlocked via Konami sequence"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#B8FF2C]" aria-hidden="true" />
                SECRET SCOUT
              </span>
            )}
          </div>
        </div>
      </footer>

      <MobileBottomNav
        route={route}
        savedCount={savedIds.length}
        onNavigate={navigate}
      />

      <FilterDrawer
        open={filterDrawerOpen}
        filters={filters}
        resultCount={filteredSpots.length}
        onChange={setFilters}
        onClose={() => setFilterDrawerOpen(false)}
      />

      <EditProfileModal
        open={editProfileOpen}
        onClose={() => setEditProfileOpen(false)}
        onSaved={() => setLeaderboardRefreshKey((prev) => prev + 1)}
      />

      <AuthPromptModal />

      <NightScoutOverlay active={nightScoutActive} />
      <KonamiBurstOverlay active={konamiBurstActive} />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 right-4 z-[70] flex max-w-xs items-center gap-2.5 rounded-xl border bg-[#15181B] px-4 py-3 text-sm font-medium text-[#F3F5F7] shadow-2xl md:bottom-6 md:right-6 ${
            toast.tone === 'coral' ? 'border-[#FF5E3A]/60' : 'border-[#B8FF2C]/60'
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              toast.tone === 'coral' ? 'bg-[#FF5E3A]' : 'bg-[#B8FF2C]'
            }`}
            aria-hidden="true"
          />
          <span className="leading-snug">{toast.message}</span>
          {toast.dismissible && (
            <button
              type="button"
              onClick={dismissToast}
              aria-label="Dismiss notification"
              className="ml-1 shrink-0 rounded px-1 text-xs text-[#848E9A] hover:text-[#F3F5F7] cursor-pointer"
            >
              ×
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <SpotDiscoveryApp />
    </AuthProvider>
  );
}
