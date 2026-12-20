export function AboutView() {
  return (
    <div className="mx-auto max-w-4xl px-4 pb-12 pt-8 sm:px-6 lg:px-8 lg:pb-16 space-y-12">
      <section>
        <div className="flex items-center gap-3.5">
          <img
            src="/logo.png"
            alt="Spot Discovery logo"
            width={52}
            height={52}
            className="h-12 w-12 sm:h-[52px] sm:w-[52px] rounded-xl border border-[#23282E] bg-[#0B0D0E] object-cover shrink-0"
          />
          <div>
            <p className="text-sm font-medium text-[#FF5E3A]">About Spot Discovery</p>
            <p className="text-xs font-mono text-[#848E9A] tracking-[0.06em]">
              FAFO — By the Founders
            </p>
          </div>
        </div>
        <h1 className="mt-4 font-display text-3xl font-bold text-[#F3F5F7] sm:text-5xl leading-[1.08]">
          Built for curious students, not tourist checklists.
        </h1>
        <p className="mt-5 max-w-[65ch] text-base leading-relaxed text-[#A8B1BC] dark-copy">
          Spot Discovery helps students around SRM University, Kattankulathur (and future campuses)
          find underrated viewpoints, quiet cafes, lakes, heritage corners, and weekend escapes—with
          honest budgets, transit notes, and real safety context.
        </p>
      </section>

      <section className="rounded-2xl border border-[#23282E] bg-[#15181B] p-6 sm:p-8 space-y-5">
        <h2 className="font-display text-2xl font-semibold text-[#F3F5F7]">
          TAR — Team Approved Recommendation
        </h2>
        <p className="text-sm leading-relaxed text-[#A8B1BC] max-w-[65ch]">
          TAR stands for <strong className="font-semibold text-[#F3F5F7]">Team Approved Recommendation</strong>.
          Instead of inventing an opaque 0–100 score with small sample sizes, we show plain
          verification and freshness facts you can check yourself—and never blend student reviews
          with third-party ratings.
        </p>

        <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
          <div className="rounded-xl border border-[#B8FF2C]/40 bg-[#0B0D0E] p-4">
            <p className="text-sm font-semibold text-[#B8FF2C]">TAR Verified ✓</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A8B1BC]">
              Team Approved Recommendation — physically visited and photo-confirmed by the team or a trusted campus scout, with open status recorded.
            </p>
          </div>
          <div className="rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4">
            <p className="text-sm font-semibold text-[#F3F5F7]">Community Reviewed</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#A8B1BC]">
              Backed by reviews from two or more distinct student accounts with visit dates.
            </p>
          </div>
          <div className="rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4">
            <p className="text-sm font-semibold text-[#A8B1BC]">Unverified</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#848E9A]">
              Newly approved submission awaiting independent student or scout confirmation.
            </p>
          </div>
          <div className="rounded-xl border border-[#23282E] bg-[#0B0D0E] p-4">
            <p className="text-sm font-semibold text-[#848E9A]">Needs Field Photo</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#848E9A]">
              Real location published with verified coordinates while original campus photography is being collected.
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-4 border-t border-[#23282E] pt-10">
        <h2 className="font-display text-2xl font-semibold text-[#F3F5F7]">
          Safety, Copyright &amp; Data Commitments
        </h2>
        <ul className="space-y-3 text-sm leading-relaxed text-[#A8B1BC] list-disc pl-5">
          <li>
            No trespassing spots: private land, railway tracks, abandoned quarries, and restricted forest zones are rejected in moderation.
          </li>
          <li>
            No scraped third-party photos: Spot Discovery does not download or store Google Place Photos or reviews. Direction buttons open free outbound Google Maps links.
          </li>
          <li>
            Live catalog status: real SRM KTR &amp; Chennai launch spots are now published as Unverified until our team reviews and marks each as TAR Verified ✓. Original student photography is being added next.
          </li>
        </ul>
      </section>
    </div>
  );
}
