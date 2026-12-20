import { useEffect } from 'react';
import { TrainFront, TrainTrack, TramFront, X } from 'lucide-react';
import {
  BUDGET_LABELS,
  TRAVEL_MODE_LABELS,
  type BudgetTier,
  type SpotFilters,
  type SpotSortOption,
  type TransitFilterValue,
  type TravelMode,
} from '../../types/spot';
import { DEFAULT_FILTERS } from '../../utils/filters';
import { toggleTransitFilterValue } from '../../utils/transit';

interface FilterDrawerProps {
  open: boolean;
  filters: SpotFilters;
  resultCount: number;
  onChange: (next: SpotFilters) => void;
  onClose: () => void;
}

const DISTANCE_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: 'Any distance', value: null },
  { label: 'Within 5 km', value: 5 },
  { label: 'Within 15 km', value: 15 },
  { label: 'Within 30 km', value: 30 },
  { label: 'Within 80 km', value: 80 },
];

const SORT_OPTIONS: Array<{ label: string; value: SpotSortOption }> = [
  { label: 'Nearest', value: 'nearest' },
  { label: 'Trending', value: 'trending' },
  { label: 'Newest', value: 'newest' },
  { label: 'Lowest Budget', value: 'budget' },
];

const TRANSIT_OPTIONS: Array<{
  value: TransitFilterValue;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'any',
    label: 'Any Transit',
    activeClass: 'border-[#B8FF2C] bg-[#B8FF2C] text-[#0B0D0E]',
  },
  {
    value: 'metro',
    label: 'Metro',
    activeClass: 'border-[#38BDF8] bg-[#38BDF8] text-[#0B0D0E]',
  },
  {
    value: 'suburban_train',
    label: 'Local Train',
    activeClass: 'border-[#A78BFA] bg-[#A78BFA] text-[#0B0D0E]',
  },
  {
    value: 'railway',
    label: 'Railway',
    activeClass: 'border-[#F59E0B] bg-[#F59E0B] text-[#0B0D0E]',
  },
];

function TransitChipIcon({ value }: { value: TransitFilterValue }) {
  if (value === 'metro') return <TrainFront className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (value === 'suburban_train') return <TramFront className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  if (value === 'railway') return <TrainTrack className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  return null;
}

export function FilterDrawer({
  open,
  filters,
  resultCount,
  onChange,
  onClose,
}: FilterDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Filter discovery feed"
      className="fixed inset-0 z-50 flex items-end justify-center md:items-stretch md:justify-end"
    >
      <button
        type="button"
        aria-label="Close filters"
        onClick={onClose}
        className="absolute inset-0 bg-[#0B0D0E]/75 backdrop-blur-sm cursor-pointer"
      />

      <div className="relative flex max-h-[88vh] w-full flex-col rounded-t-3xl border border-[#23282E] bg-[#15181B] md:h-full md:max-h-full md:max-w-md md:rounded-none md:rounded-l-2xl">
        {/* Grab handle on mobile */}
        <div className="mx-auto mt-3 h-1.5 w-10 rounded-full bg-[#323942] md:hidden" aria-hidden="true" />

        <div className="flex items-center justify-between border-b border-[#23282E] px-6 py-4">
          <h2 className="font-display text-xl font-semibold text-[#F3F5F7]">Filters</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close filter drawer"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-[#A8B1BC] hover:bg-[#1C2024] hover:text-[#F3F5F7] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-6 space-y-7">
          {/* Sort */}
          <div>
            <p className="text-sm font-medium text-[#F3F5F7] mb-3">Sort by</p>
            <div className="grid grid-cols-2 gap-2">
              {SORT_OPTIONS.map((opt) => {
                const active = filters.sortBy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChange({ ...filters, sortBy: opt.value })}
                    className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                        : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:text-[#F3F5F7]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Distance */}
          <div>
            <p className="text-sm font-medium text-[#F3F5F7] mb-3">Distance from anchor</p>
            <div className="flex flex-wrap gap-2">
              {DISTANCE_OPTIONS.map((opt) => {
                const active = filters.maxDistanceKm === opt.value;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => onChange({ ...filters, maxDistanceKm: opt.value })}
                    className={`min-h-[40px] rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                        : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:text-[#F3F5F7]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Budget */}
          <div>
            <p className="text-sm font-medium text-[#F3F5F7] mb-3">Budget per person</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...filters, budgetTier: 'all' })}
                className={`min-h-[40px] rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  filters.budgetTier === 'all'
                    ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                    : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:text-[#F3F5F7]'
                }`}
              >
                Any budget
              </button>
              {(Object.keys(BUDGET_LABELS) as BudgetTier[]).map((tier) => {
                const active = filters.budgetTier === tier;
                return (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => onChange({ ...filters, budgetTier: tier })}
                    className={`min-h-[40px] rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                        : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:text-[#F3F5F7]'
                    }`}
                  >
                    {BUDGET_LABELS[tier]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Travel Mode */}
          <div>
            <p className="text-sm font-medium text-[#F3F5F7] mb-3">Travel mode</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onChange({ ...filters, travelMode: 'all' })}
                className={`min-h-[40px] rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                  filters.travelMode === 'all'
                    ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                    : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:text-[#F3F5F7]'
                }`}
              >
                Any mode
              </button>
              {(Object.keys(TRAVEL_MODE_LABELS) as TravelMode[]).map((mode) => {
                const active = filters.travelMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChange({ ...filters, travelMode: mode })}
                    className={`min-h-[40px] rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#B8FF2C] text-[#0B0D0E]'
                        : 'border border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:text-[#F3F5F7]'
                    }`}
                  >
                    {TRAVEL_MODE_LABELS[mode]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Public Transport Access (<= 2 km) */}
          <div>
            <p className="text-sm font-medium text-[#F3F5F7]">Public Transport Access (≤ 2 km)</p>
            <p className="mt-1 mb-3 text-xs text-[#848E9A]">
              Matches cached OpenStreetMap stations within 2 km. Select multiple types freely.
            </p>
            <div className="flex flex-wrap gap-2">
              {TRANSIT_OPTIONS.map((opt) => {
                const active = filters.transitTypes.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChange({
                        ...filters,
                        transitTypes: toggleTransitFilterValue(filters.transitTypes, opt.value),
                      })
                    }
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? opt.activeClass
                        : 'border-[#23282E] bg-[#0B0D0E] text-[#A8B1BC] hover:border-[#323942] hover:text-[#F3F5F7]'
                    }`}
                  >
                    <TransitChipIcon value={opt.value} />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-3 border-t border-[#23282E] pt-5">
            <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-[#F3F5F7]">Golden Hour spots only</p>
                <p className="text-xs text-[#848E9A]">Sunrise, sunset, and moody dusk spots</p>
              </div>
              <input
                type="checkbox"
                checked={filters.goldenHourOnly}
                onChange={(e) => onChange({ ...filters, goldenHourOnly: e.target.checked })}
                className="h-5 w-5 accent-[#FF5E3A] cursor-pointer"
              />
            </label>

            <label
              className="flex min-h-[44px] cursor-pointer items-center justify-between gap-4"
              title="TAR: Team Approved Recommendation"
            >
              <div>
                <p className="text-sm font-medium text-[#F3F5F7]">TAR Verified only</p>
                <p className="text-xs text-[#848E9A]">
                  Team Approved Recommendations only — hide unverified entries
                </p>
              </div>
              <input
                type="checkbox"
                checked={filters.verifiedOnly}
                onChange={(e) => onChange({ ...filters, verifiedOnly: e.target.checked })}
                className="h-5 w-5 accent-[#B8FF2C] cursor-pointer"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-[#23282E] bg-[#0B0D0E] px-6 py-4">
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_FILTERS, query: filters.query })}
            className="min-h-[44px] rounded-lg border border-[#323942] px-4 py-2 text-sm font-medium text-[#F3F5F7] hover:bg-[#1C2024] cursor-pointer"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-lg bg-[#B8FF2C] px-4 py-2 text-sm font-semibold text-[#0B0D0E] hover:bg-[#C9FF59] cursor-pointer font-mono-tabular"
          >
            Show {resultCount} {resultCount === 1 ? 'Spot' : 'Spots'}
          </button>
        </div>
      </div>
    </div>
  );
}
