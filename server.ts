import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import {
  AppError,
  addAdminSpotPhoto,
  createGuestTip,
  createReport,
  createSpotCheckin,
  createSpotSubmission,
  deleteAdminSpot,
  deleteAdminSpotPhoto,
  getModerationQueue,
  getSpotBySlug,
  getSpotTransit,
  getTopSpottersLeaderboard,
  getUserProfileBundle,
  listCategories,
  listPublishedSpots,
  listRegions,
  moderateSpot,
  refreshAdminSpotTransit,
  resolveGuestTip,
  resolveReport,
  setAdminSpotCoverPhoto,
  setAdminSpotPublishStatus,
  toggleBookmark,
  updateAdminSpot,
  updateUserProfile,
  upsertReview,
  upsertUserFromAuth,
  type AppUser,
} from './src/db/queries.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { resolveGoogleMapsLink } from './src/services/mapsLinkResolver.ts';
import { fetchNearbyStationsWithFallback } from './src/services/overpass.ts';
import { DEFAULT_FILTERS } from './src/utils/filters.ts';
import { buildWalkingDirectionsUrl, estimateAutoMinutes, estimateWalkMinutes } from './src/utils/geo.ts';
import { escapeHtmlAttr } from './src/utils/share.ts';
import {
  OVERPASS_FALLBACK_RADIUS_METERS,
  OVERPASS_FETCH_RADIUS_METERS,
  getProximityLabel,
  getProximityTier,
  parseTransitQueryParam,
} from './src/utils/transit.ts';
import {
  adminPhotoUploadSchema,
  adminSpotStatusSchema,
  adminUpdateSpotSchema,
  guestTipSubmissionSchema,
  moderateSpotSchema,
  profileUpdateSchema,
  reportSubmissionSchema,
  resolveGuestTipSchema,
  resolveMapsLinkSchema,
  resolveReportSchema,
  reviewSubmissionSchema,
  spotCheckinSchema,
  spotSubmissionSchema,
} from './src/utils/validation.ts';
import {
  BUDGET_LABELS,
  type BudgetTier,
  type SpotSortOption,
  type TransitFilterValue,
  type TravelMode,
  type TripIntentFilter,
} from './src/types/spot.ts';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const bookmarkToggleSchema = z.object({
  spotId: z.string().trim().min(1),
});

interface AuthedAppRequest extends AuthRequest {
  appUser?: AppUser;
}

const attachAppUser = async (
  req: AuthedAppRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: 'Please sign in to perform this action.' });
    return;
  }
  try {
    req.appUser = await upsertUserFromAuth({
      uid: req.user.uid,
      email: req.user.email,
      email_verified: req.user.email_verified,
      signInProvider: req.user.firebase?.sign_in_provider,
      name: req.user.name,
      picture: req.user.picture,
    });
    next();
  } catch (err) {
    next(err);
  }
};

const requireModerator = (
  req: AuthedAppRequest,
  res: Response,
  next: NextFunction,
): void => {
  const role = req.appUser?.role;
  if (role !== 'moderator' && role !== 'admin') {
    res.status(403).json({ error: 'Moderator or admin access required.' });
    return;
  }
  next();
};

function handleRouteError(err: unknown, res: Response): void {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error('[api error]', err instanceof Error ? err.message : err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // --- Public Read-Only Discovery Routes (Zero Login Wall) ---

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    // Clear any session/auth cookies if present; Firebase Bearer auth is also cleared client-side.
    res.clearCookie('__session', { path: '/' });
    res.clearCookie('session', { path: '/' });
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  app.get('/api/regions', async (_req: Request, res: Response) => {
    try {
      const items = await listRegions();
      res.json({ items });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.get('/api/categories', async (_req: Request, res: Response) => {
    try {
      const items = await listCategories();
      res.json({ items });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.get('/api/spots', async (req: Request, res: Response) => {
    try {
      const regionSlug = typeof req.query.region === 'string' ? req.query.region : undefined;
      const maxDistanceRaw =
        typeof req.query.maxDistanceKm === 'string' ? Number(req.query.maxDistanceKm) : null;
      const validSortOptions: SpotSortOption[] = ['nearest', 'trending', 'newest', 'budget'];
      const sortQuery =
        typeof req.query.sort === 'string' ? (req.query.sort as SpotSortOption) : 'nearest';
      const parsedTransit = parseTransitQueryParam(req.query.transit);

      if (parsedTransit.isInvalidOnly) {
        const activeRegions = await listRegions();
        const anchor =
          activeRegions.find((r) => r.slug === regionSlug) ??
          activeRegions.find((r) => r.isDefault) ??
          activeRegions[0] ??
          null;
        res.json({
          anchor,
          isPlaceholder: false,
          count: 0,
          items: [],
        });
        return;
      }

      const transitTypes: TransitFilterValue[] = parsedTransit.any
        ? ['any']
        : parsedTransit.types;

      const filters = {
        ...DEFAULT_FILTERS,
        query: typeof req.query.q === 'string' ? req.query.q : '',
        categorySlug: typeof req.query.category === 'string' ? req.query.category : 'all',
        budgetTier: (typeof req.query.budget === 'string'
          ? req.query.budget
          : 'all') as BudgetTier | 'all',
        travelMode: (typeof req.query.mode === 'string'
          ? req.query.mode
          : 'all') as TravelMode | 'all',
        maxDistanceKm:
          maxDistanceRaw && Number.isFinite(maxDistanceRaw) && maxDistanceRaw > 0
            ? maxDistanceRaw
            : null,
        verifiedOnly: req.query.verified === 'true',
        goldenHourOnly: req.query.goldenHour === 'true',
        transitTypes,
        stationId: typeof req.query.station === 'string' && req.query.station.trim()
          ? req.query.station.trim()
          : null,
        intent: (typeof req.query.intent === 'string' &&
          ['under_200', 'easy_transit', 'sunset', 'sunrise'].includes(req.query.intent)
          ? req.query.intent
          : null) as TripIntentFilter | null,
        sortBy: validSortOptions.includes(sortQuery) ? sortQuery : 'nearest',
      };

      const { anchor, items, isPlaceholderMix } = await listPublishedSpots(regionSlug, filters);
      res.json({
        anchor,
        isPlaceholder: isPlaceholderMix,
        count: items.length,
        items,
      });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.get('/api/spots/:slug', async (req: Request, res: Response) => {
    try {
      const slug = typeof req.params.slug === 'string' ? req.params.slug.trim() : '';
      if (!slug) {
        res.status(400).json({ error: 'Invalid spot slug.' });
        return;
      }
      const item = await getSpotBySlug(slug);
      if (!item) {
        res.status(404).json({ error: 'Spot not found.' });
        return;
      }
      res.json({ item });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.get('/api/transit/nearby', async (req: Request, res: Response) => {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
    });

    const latRaw = typeof req.query.lat === 'string' ? Number(req.query.lat) : Number.NaN;
    const lngRaw = typeof req.query.lng === 'string' ? Number(req.query.lng) : Number.NaN;
    if (
      !Number.isFinite(latRaw) ||
      latRaw < -90 ||
      latRaw > 90 ||
      !Number.isFinite(lngRaw) ||
      lngRaw < -180 ||
      lngRaw > 180
    ) {
      res.status(400).json({ error: 'Provide valid lat and lng coordinates.' });
      return;
    }

    const radiusRaw =
      typeof req.query.radius === 'string' ? Number(req.query.radius) : OVERPASS_FETCH_RADIUS_METERS;
    const safeRadius = Number.isFinite(radiusRaw)
      ? Math.min(Math.max(Math.round(radiusRaw), 500), OVERPASS_FALLBACK_RADIUS_METERS)
      : OVERPASS_FETCH_RADIUS_METERS;

    try {
      const { candidates, radiusMeters, fallbackUsed } = await fetchNearbyStationsWithFallback(
        latRaw,
        lngRaw,
        safeRadius,
        OVERPASS_FALLBACK_RADIUS_METERS,
      );

      const stations = candidates.map((candidate) => ({
        osmId: candidate.osmId,
        name: candidate.name,
        stationType: candidate.stationType,
        lat: candidate.lat,
        lng: candidate.lng,
        locality: candidate.locality,
        operator: candidate.operator,
        network: candidate.network,
        distanceMeters: candidate.distanceMeters,
        walkMinutesEst: estimateWalkMinutes(candidate.distanceMeters),
        autoMinutesEst: estimateAutoMinutes(candidate.distanceMeters),
        proximityTier: getProximityTier(candidate.distanceMeters),
        proximityLabel: getProximityLabel(candidate.distanceMeters),
        directionsUrl: buildWalkingDirectionsUrl(candidate.lat, candidate.lng, latRaw, lngRaw),
      }));

      res.json({
        stations,
        radiusMeters,
        fallbackUsed,
        unavailable: false,
        attribution: '© OpenStreetMap contributors',
      });
    } catch (err) {
      console.warn(
        '[transit/nearby fallback]',
        err instanceof Error ? err.message : err,
      );
      res.json({
        stations: [],
        radiusMeters: safeRadius,
        fallbackUsed: false,
        unavailable: true,
        attribution: '© OpenStreetMap contributors',
      });
    }
  });

  app.get('/api/spots/:id/transit', async (req: Request, res: Response) => {
    try {
      const spotId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const radiusRaw =
        typeof req.query.radius === 'string' ? Number(req.query.radius) : undefined;
      const radiusMeters =
        radiusRaw && Number.isFinite(radiusRaw) && radiusRaw > 0 ? radiusRaw : undefined;
      const forceRefresh = req.query.refresh === 'true';

      const result = await getSpotTransit(spotId, radiusMeters, forceRefresh);
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.post('/api/resolve-maps-link', async (req: Request, res: Response) => {
    const parsed = resolveMapsLinkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid Google Maps link.' });
      return;
    }
    try {
      const result = await resolveGoogleMapsLink(parsed.data.url);
      res.json(result);
    } catch (err) {
      res.status(422).json({
        error: err instanceof Error ? err.message : 'Could not extract coordinates from that link.',
      });
    }
  });

  app.get('/api/leaderboard', async (req: Request, res: Response) => {
    res.set({
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    });
    try {
      const regionSlug = typeof req.query.region === 'string' ? req.query.region : undefined;
      const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : 10;
      const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(50, Math.floor(limitRaw)) : 10;
      const result = await getTopSpottersLeaderboard(regionSlug, limit);
      res.json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  // --- Public Zero-Login 2-Tap Quick Feedback (Rate-Limited) ---
  const guestTipRateBuckets = new Map<string, number[]>();
  const GUEST_TIP_SPOT_LIMIT = 2;
  const GUEST_TIP_SPOT_WINDOW_MS = 5 * 60 * 1000;
  const GUEST_TIP_IP_LIMIT = 10;
  const GUEST_TIP_IP_WINDOW_MS = 10 * 60 * 1000;

  function checkGuestTipRateLimit(ip: string, spotId: string): boolean {
    const now = Date.now();
    // Bounded pruning to avoid unbounded memory growth
    if (guestTipRateBuckets.size > 2000) {
      for (const [k, stamps] of guestTipRateBuckets) {
        const fresh = stamps.filter((t) => now - t < GUEST_TIP_IP_WINDOW_MS);
        if (fresh.length === 0) guestTipRateBuckets.delete(k);
        else guestTipRateBuckets.set(k, fresh);
      }
    }

    const spotKey = `spot:${ip}:${spotId}`;
    const ipKey = `ip:${ip}`;
    const spotStamps = (guestTipRateBuckets.get(spotKey) ?? []).filter(
      (t) => now - t < GUEST_TIP_SPOT_WINDOW_MS,
    );
    const ipStamps = (guestTipRateBuckets.get(ipKey) ?? []).filter(
      (t) => now - t < GUEST_TIP_IP_WINDOW_MS,
    );

    if (spotStamps.length >= GUEST_TIP_SPOT_LIMIT || ipStamps.length >= GUEST_TIP_IP_LIMIT) {
      return false;
    }
    spotStamps.push(now);
    ipStamps.push(now);
    guestTipRateBuckets.set(spotKey, spotStamps);
    guestTipRateBuckets.set(ipKey, ipStamps);
    return true;
  }

  app.post('/api/spots/:id/guest-tips', async (req: Request, res: Response) => {
    const spotId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!spotId) {
      res.status(400).json({ error: 'Invalid spot ID.' });
      return;
    }

    const parsed = guestTipSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Choose a quick tip option.',
      });
      return;
    }

    const clientIp = (req.ip || req.socket.remoteAddress || 'unknown').slice(0, 80);
    if (!checkGuestTipRateLimit(clientIp, spotId)) {
      res.status(429).json({
        error: 'Thanks! You already sent a quick tip recently — try again in a few minutes.',
      });
      return;
    }

    try {
      const result = await createGuestTip(spotId, parsed.data);
      res.status(201).json(result);
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  // --- Authenticated User Routes ---

  app.get('/api/me', requireAuth, attachAppUser, async (req: AuthedAppRequest, res: Response) => {
    try {
      const user = req.appUser!;
      const bundle = await getUserProfileBundle(user.id);
      res.json({
        user,
        savedSpotIds: bundle.savedSpotIds,
        submittedSpots: bundle.submittedSpots,
        reviewCount: bundle.reviewCount,
        checkinCount: bundle.checkinCount,
        badges: bundle.badges,
      });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.patch(
    '/api/me/profile',
    requireAuth,
    attachAppUser,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = profileUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid profile update.',
        });
        return;
      }
      try {
        const updatedUser = await updateUserProfile(req.appUser!.id, parsed.data);
        res.json({ user: updatedUser });
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post(
    '/api/bookmarks/toggle',
    requireAuth,
    attachAppUser,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = bookmarkToggleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid bookmark request.' });
        return;
      }
      try {
        const result = await toggleBookmark(req.appUser!.id, parsed.data.spotId);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post('/api/spots', requireAuth, attachAppUser, async (req: AuthedAppRequest, res: Response) => {
    const parsed = spotSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? 'Invalid spot submission.',
      });
      return;
    }
    try {
      const item = await createSpotSubmission(req.appUser!, parsed.data);
      res.status(201).json({ item });
    } catch (err) {
      handleRouteError(err, res);
    }
  });

  app.post(
    '/api/spots/:id/reviews',
    requireAuth,
    attachAppUser,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = reviewSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid review submission.',
        });
        return;
      }
      try {
        const spotId = typeof req.params.id === 'string' ? req.params.id : '';
        const result = await upsertReview(req.appUser!, spotId, parsed.data);
        res.status(201).json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post(
    '/api/spots/:id/checkin',
    requireAuth,
    attachAppUser,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = spotCheckinSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid check-in payload.',
        });
        return;
      }
      try {
        const spotId = typeof req.params.id === 'string' ? req.params.id : '';
        const result = await createSpotCheckin(req.appUser!, spotId, parsed.data);
        res.status(201).json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post(
    '/api/reports',
    requireAuth,
    attachAppUser,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = reportSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid report submission.',
        });
        return;
      }
      try {
        const created = await createReport(req.appUser!.id, parsed.data);
        res.status(201).json({ accepted: true, report: created });
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  // --- Moderator / Admin Routes ---

  app.get(
    '/api/admin/queue',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (_req: AuthedAppRequest, res: Response) => {
      try {
        const queue = await getModerationQueue();
        res.json(queue);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post(
    '/api/admin/spots/:id/moderate',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = moderateSpotSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid moderation action.',
        });
        return;
      }
      try {
        const spotId = typeof req.params.id === 'string' ? req.params.id : '';
        const result = await moderateSpot(req.appUser!, spotId, parsed.data);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post(
    '/api/admin/spots/:id/transit/refresh',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      try {
        const spotId = typeof req.params.id === 'string' ? req.params.id : '';
        const result = await refreshAdminSpotTransit(req.appUser!, spotId);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post(
    '/api/admin/spots/:id/photos',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = adminPhotoUploadSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid photo upload.',
        });
        return;
      }
      try {
        const spotId = typeof req.params.id === 'string' ? req.params.id : '';
        const result = await addAdminSpotPhoto(req.appUser!, spotId, parsed.data);
        res.status(201).json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.patch(
    '/api/admin/spots/:id/photos/:photoId',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      try {
        const spotId = typeof req.params.id === 'string' ? req.params.id : '';
        const photoId = typeof req.params.photoId === 'string' ? req.params.photoId : '';
        const result = await setAdminSpotCoverPhoto(req.appUser!, spotId, photoId);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.delete(
    '/api/admin/spots/:id/photos/:photoId',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      try {
        const spotId = typeof req.params.id === 'string' ? req.params.id : '';
        const photoId = typeof req.params.photoId === 'string' ? req.params.photoId : '';
        const result = await deleteAdminSpotPhoto(req.appUser!, spotId, photoId);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.patch(
    '/api/admin/spots/:id',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      const spotId = typeof req.params.id === 'string' ? req.params.id : '';
      const statusOnly = adminSpotStatusSchema.safeParse(req.body);
      if (statusOnly.success) {
        try {
          const result = await setAdminSpotPublishStatus(
            req.appUser!,
            spotId,
            statusOnly.data.publishStatus,
          );
          res.json(result);
        } catch (err) {
          handleRouteError(err, res);
        }
        return;
      }

      const parsed = adminUpdateSpotSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid spot update payload.',
        });
        return;
      }
      try {
        const result = await updateAdminSpot(req.appUser!, spotId, parsed.data);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.delete(
    '/api/admin/spots/:id',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      try {
        const spotId = typeof req.params.id === 'string' ? req.params.id : '';
        const result = await deleteAdminSpot(req.appUser!, spotId);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post(
    '/api/admin/reports/:id/resolve',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = resolveReportSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid report action.',
        });
        return;
      }
      try {
        const reportId = typeof req.params.id === 'string' ? req.params.id : '';
        const result = await resolveReport(req.appUser!, reportId, parsed.data);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  app.post(
    '/api/admin/guest-tips/:id/resolve',
    requireAuth,
    attachAppUser,
    requireModerator,
    async (req: AuthedAppRequest, res: Response) => {
      const parsed = resolveGuestTipSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? 'Invalid guest tip action.',
        });
        return;
      }
      try {
        const tipId = typeof req.params.id === 'string' ? req.params.id : '';
        const result = await resolveGuestTip(req.appUser!, tipId, parsed.data);
        res.json(result);
      } catch (err) {
        handleRouteError(err, res);
      }
    },
  );

  // Unknown API route handler
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler (never leaks stack traces to clients)
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    if ((err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ error: 'Upload payload is too large.' });
      return;
    }
    console.error('[server error]', err.message);
    res.status(500).json({ error: 'Internal server error.' });
  });

  // Helper to inject properly HTML-escaped Open Graph meta tags for shared /spots/:slug links
  const injectSpotMetaTags = (html: string, spot: Awaited<ReturnType<typeof getSpotBySlug>>, pageUrl: string): string => {
    if (!spot) return html;
    const verifiedSuffix = spot.verificationStatus === 'scout_verified' ? ' · TAR Verified' : '';
    const title = `${spot.name}${verifiedSuffix} — Spot Discovery`;
    const budget = BUDGET_LABELS[spot.budgetTier] ?? 'Free';
    const descParts = [spot.summary, `${spot.locality} · ${budget}`];
    if (spot.nearestTransit) {
      descParts.push(`Near ${spot.nearestTransit.name}`);
    }
    const description = descParts.join(' · ').slice(0, 220);
    const coverPhoto = spot.photos.find((p) => p.isCover)?.url ?? spot.photos[0]?.url;
    const usableCoverPhoto =
      coverPhoto && !coverPhoto.startsWith('data:') ? coverPhoto : null;
    const origin = pageUrl.replace(/\/spots\/.*$/, '');
    const ogImage = usableCoverPhoto
      ? usableCoverPhoto.startsWith('http')
        ? usableCoverPhoto
        : `${origin}${usableCoverPhoto.startsWith('/') ? '' : '/'}${usableCoverPhoto}`
      : `${origin}/og-image.png`;

    const safeTitle = escapeHtmlAttr(title);
    const safeDesc = escapeHtmlAttr(description);
    const safeImage = escapeHtmlAttr(ogImage);
    const safeUrl = escapeHtmlAttr(pageUrl);

    let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
    if (/<meta\s+property="og:title"/i.test(out)) {
      out = out.replace(/<meta\s+property="og:title"[^>]*>/i, `<meta property="og:title" content="${safeTitle}" />`);
    } else {
      out = out.replace('</head>', `  <meta property="og:title" content="${safeTitle}" />\n</head>`);
    }
    if (/<meta\s+property="og:description"/i.test(out)) {
      out = out.replace(/<meta\s+property="og:description"[^>]*>/i, `<meta property="og:description" content="${safeDesc}" />`);
    } else {
      out = out.replace('</head>', `  <meta property="og:description" content="${safeDesc}" />\n</head>`);
    }
    if (/<meta\s+name="description"/i.test(out)) {
      out = out.replace(/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${safeDesc}" />`);
    }
    const extraTags = [
      `<meta property="og:image" content="${safeImage}" />`,
      `<meta property="og:url" content="${safeUrl}" />`,
      `<meta property="og:type" content="website" />`,
    ].join('\n  ');
    return out.replace('</head>', `  ${extraTags}\n</head>`);
  };

  const buildRequestPageUrl = (req: Request, slug: string): string => {
    const protoHeader = req.get('x-forwarded-proto');
    const proto = (protoHeader ? protoHeader.split(',')[0].trim() : req.protocol) === 'https' ? 'https' : 'http';
    const host = req.get('host') || `localhost:${PORT}`;
    return `${proto}://${host}/spots/${encodeURIComponent(slug)}`;
  };

  // --- Vite Middleware (Dev) or Static Assets (Production) ---
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    app.get('/spots/:slug', async (req: Request, res: Response, next: NextFunction) => {
      try {
        const slug = typeof req.params.slug === 'string' ? req.params.slug.trim() : '';
        if (!slug) {
          next();
          return;
        }
        const spot = await getSpotBySlug(slug);
        if (!spot) {
          next();
          return;
        }
        const rawHtml = await fs.readFile(path.resolve(__dirname, 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const withMeta = injectSpotMetaTags(transformed, spot, buildRequestPageUrl(req, slug));
        res.status(200).set({ 'Content-Type': 'text/html' }).send(withMeta);
      } catch (err) {
        console.warn('[og meta dev fallback]', err instanceof Error ? err.message : err);
        next();
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.get('/spots/:slug', async (req: Request, res: Response) => {
      const indexPath = path.join(distDir, 'index.html');
      try {
        const slug = typeof req.params.slug === 'string' ? req.params.slug.trim() : '';
        const [rawHtml, spot] = await Promise.all([
          fs.readFile(indexPath, 'utf-8'),
          slug ? getSpotBySlug(slug) : Promise.resolve(null),
        ]);
        const withMeta = spot
          ? injectSpotMetaTags(rawHtml, spot, buildRequestPageUrl(req, slug))
          : rawHtml;
        res.status(200).set({ 'Content-Type': 'text/html' }).send(withMeta);
      } catch (err) {
        console.warn('[og meta prod fallback]', err instanceof Error ? err.message : err);
        res.sendFile(indexPath);
      }
    });

    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Spot Discovery server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
