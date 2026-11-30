import { useState, useEffect } from "react";
import { MatrixText } from "./MatrixText";
import { useI18n } from "../context/I18nContext";
import { Playlist, Track } from "../../../shared/types";
import { SetlistImportModal } from "./SetlistImportModal";

interface Props {
  onSelect: (playlistId: string) => void;
  isAuthenticated?: boolean;
  onLoginRequested?: () => void;
  searchResults?: Playlist[] | null;
  isSearching?: boolean;
  addedPlaylists?: Playlist[];
  onClearAdded?: () => void;
  onRemoveAdded?: (playlistId: string) => void;
  onImportSetlist?: (playlist: Playlist, tracks: Track[]) => void;
}

export function PlaylistSelector({
  onSelect,
  isAuthenticated = false,
  searchResults,
  isSearching,
  addedPlaylists = [],
  onClearAdded,
  onRemoveAdded,
  onImportSetlist,
}: Props): JSX.Element {
  const { t } = useI18n();
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [isSetlistModalOpen, setIsSetlistModalOpen] = useState(false);

  if (
    typeof window !== "undefined" &&
    (window as unknown as { __simulateComponentCrash?: string })
      .__simulateComponentCrash === "playlists"
  ) {
    throw new Error("Simulated PlaylistSelector subsystem fault");
  }

  // Fetch library on mount (only if authenticated)
  useEffect(() => {
    let cancelled = false;

    if (!isAuthenticated) {
      setLoading(false);
      setPlaylists([]);
      setError("");
      return;
    }

    setLoading(true);
    window.api.spotify
      .getPlaylists()
      .then((data: Playlist[]) => {
        if (!cancelled) {
          setPlaylists(data);
          setLoading(false);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) {
          console.error(err);
          setError(t("playlist.loadingError"));
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, t]);

  // Prefer search results if active (even if empty array), otherwise show library
  const displayPlaylists =
    searchResults !== null && typeof searchResults !== "undefined"
      ? searchResults
      : playlists;
  const isShowingSearch =
    searchResults !== null && typeof searchResults !== "undefined";

  if (loading && !isShowingSearch)
    return (
      <div className="fixed inset-0 z-50 bg-app-bg nocturne-ground flex flex-col items-center justify-center p-8 text-center font-mono">
        <div
          aria-hidden="true"
          className="contour-seal px-2.5 py-0.5 text-[11px] text-app-text-main tracking-[0.25em] mb-4"
        >
          魂侶 ✥ 電脳茶樓
        </div>
        <div className="text-xl text-soul-green mb-2 lowercase tracking-tight flex items-center">
          <style>{`
            @keyframes blink-cursor {
              0%, 100% { opacity: 1; }
              50% { opacity: 0; }
            }
            .blink-cursor {
              animation: blink-cursor 1s step-end infinite;
            }
          `}</style>
          <MatrixText text={t("loading.loadingLibrary")} />
          <span className="ml-2 w-2.5 h-5 bg-soul-green inline-block blink-cursor"></span>
        </div>
      </div>
    );

  if (isSearching)
    return (
      <div
        className="flex flex-col items-center justify-center min-h-[50vh] text-app-text-dim font-mono p-8"
        role="status"
        aria-live="polite"
        aria-label={t("loading.decryptingPlaylist")}
      >
        <div
          aria-hidden="true"
          className="contour-seal px-2.5 py-0.5 text-[11px] text-app-text-main tracking-[0.25em] mb-4"
        >
          検索 ✥ 攻殻音響
        </div>
        <div className="text-xl text-soul-green mb-2 lowercase tracking-tight flex items-center">
          <style>{`
            @keyframes blink-cursor {
              0%, 100% { opacity: 1; }
              50% { opacity: 0; }
            }
            .blink-cursor {
              animation: blink-cursor 1s step-end infinite;
            }
          `}</style>
          <MatrixText text={t("loading.decryptingPlaylist")} />
          <span className="ml-2 w-2.5 h-5 bg-soul-green inline-block blink-cursor"></span>
        </div>
        <p className="text-xs text-app-text-muted lowercase tracking-widest mt-2">
          {t("sidebar.searching")}
        </p>
      </div>
    );

  if (error)
    return <div className="p-8 text-soul-red font-mono lowercase">{error}</div>;

  return (
    <div className="px-8 pt-2 pb-8 relative">
      {/* Top Action Bar for DJ Setlist Import */}
      <div className="flex items-center justify-between mb-6">
        <div
          aria-hidden="true"
          className="hidden sm:flex items-center gap-2.5 text-[10px] font-mono tracking-[0.2em] text-app-text-dim uppercase select-none"
        >
          <span className="contour-seal px-1.5 py-0.5 text-[10px] text-soul-cyan">
            品目
          </span>
          <span>✥ SEC-09 AUDIO MENU</span>
        </div>
        <button
          type="button"
          onClick={() => setIsSetlistModalOpen(true)}
          data-testid="import-setlist-trigger"
          aria-label={t("setlist.triggerAria")}
          className="contour-card ml-auto inline-flex items-center gap-2 px-3.5 py-1.5 rounded-none text-soul-green hover:text-app-text-main text-xs font-mono lowercase tracking-wider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soul-green cursor-pointer"
        >
          <span>[{t("setlist.trigger")}]</span>
        </button>
      </div>

      {/* Added Playlists Section */}
      {addedPlaylists.length > 0 && !isShowingSearch && (
        <section className="mb-12" aria-labelledby="added-playlists-heading">
          <div className="mb-6">
            <div className="flex items-center justify-between pb-2.5 border-b border-app-line group/header">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="contour-seal px-1.5 py-0.5 text-[11px] text-soul-cyan leading-none"
                >
                  特選
                </span>
                <h2
                  id="added-playlists-heading"
                  className="contour-heading text-xl md:text-2xl tracking-wider lowercase"
                >
                  {t("playlist.added")}
                </h2>
              </div>
              {onClearAdded && (
                <button
                  onClick={onClearAdded}
                  className="text-xs font-mono text-app-text-dim hover:text-soul-magenta transition-colors lowercase focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soul-green px-2 py-1 border border-transparent hover:border-soul-magenta/50"
                  aria-label={t("playlist.clearAll")}
                >
                  [{t("playlist.clearAll")}]
                </button>
              )}
            </div>
            <div aria-hidden="true" className="cyber-slash-bar w-28 mt-1" />
          </div>
          <div
            className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5"
            role="list"
            aria-label={t("playlist.addedList")}
          >
            {addedPlaylists.map((pl) => (
              <div key={pl.id} role="listitem" className="relative group">
                <button
                  onClick={() => onSelect(pl.id)}
                  className="contour-card w-full text-left p-3 rounded-none cursor-pointer flex flex-col items-start relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soul-green"
                  aria-label={t("playlist.selectAdded", { name: pl.name })}
                >
                  <div className="w-full aspect-square bg-app-surface border border-app-border mb-3 relative rounded-none overflow-hidden">
                    {pl.images && pl.images[0] ? (
                      <img
                        src={pl.images[0].url}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center bg-app-surface text-app-text-dim font-mono"
                        aria-hidden="true"
                      >
                        <span className="contour-kanji text-3xl">音</span>
                      </div>
                    )}
                  </div>
                  <h3 className="text-app-text-main font-mono font-medium text-xs truncate w-full mb-1 lowercase">
                    {pl.name}
                  </h3>
                  <span className="text-app-text-dim font-mono text-[11px] lowercase tabular-nums">
                    {t("playlist.tracksCount", {
                      count: pl.tracks?.total || 0,
                    })}
                  </span>
                </button>
                {/* Remove Button */}
                {onRemoveAdded && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemoveAdded(pl.id);
                    }}
                    className="absolute top-2 right-2 text-app-text-dim hover:text-soul-magenta opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity z-10 px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soul-green bg-app-bg/95 border border-app-line rounded-none font-mono text-[11px]"
                    aria-label={t("playlist.remove", { name: pl.name })}
                    title={t("playlist.remove", { name: pl.name })}
                  >
                    x
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Welcoming Zero-Login Workspace (Shown when no playlists added and not searching) */}
      {!isAuthenticated && !isShowingSearch && addedPlaylists.length === 0 && (
        <div
          className="relative flex flex-col items-start justify-center min-h-[58vh] max-w-4xl mx-auto px-4 py-8 font-mono overflow-hidden"
          role="region"
          aria-labelledby="welcome-workspace-title"
        >
          {/* Ghost in the Shell × Chinatown Seal Contour Watermark */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none hidden md:flex items-center gap-4 absolute right-2 top-6 opacity-85"
          >
            {/* Vertical Circular Hanko Seals (Reference 1 motif) */}
            <div className="flex flex-col gap-2">
              {["魂", "侶", "音", "響"].map((glyph, i) => (
                <span
                  key={glyph}
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-cjk border bg-app-bg ${
                    i % 2 === 0
                      ? "border-soul-cyan/60 text-soul-cyan shadow-[-1.5px_0_0_#d6336c,1.5px_0_0_#65d685]"
                      : "border-soul-crimson/80 text-soul-red shadow-[-1.5px_0_0_#65d685,1.5px_0_0_#d6336c]"
                  }`}
                >
                  {glyph}
                </span>
              ))}
            </div>

            {/* Stepped Chromatic Contour Prism & Octagonal Seal */}
            <svg
              width="148"
              height="148"
              viewBox="0 0 160 160"
              fill="none"
              className="opacity-75"
            >
              {/* Outer octagonal Chinese restaurant frame */}
              <polygon
                points="48,10 112,10 150,48 150,112 112,150 48,150 10,112 10,48"
                stroke="#d6336c"
                strokeWidth="1.25"
                transform="translate(-2.5, 1.5)"
              />
              <polygon
                points="48,10 112,10 150,48 150,112 112,150 48,150 10,112 10,48"
                stroke="#65d685"
                strokeWidth="1.25"
                transform="translate(2.5, -1.5)"
              />
              <polygon
                points="48,10 112,10 150,48 150,112 112,150 48,150 10,112 10,48"
                fill="#000000"
                fillOpacity="0.7"
                stroke="#d7d0c3"
                strokeWidth="1"
              />
              {/* Ghost in the Shell Reference 3 Triangle with Magenta/Black/Green Contours */}
              <polygon
                points="80,28 130,118 30,118"
                stroke="#d6336c"
                strokeWidth="2"
                transform="translate(-3, 1)"
              />
              <polygon
                points="80,28 130,118 30,118"
                stroke="#65d685"
                strokeWidth="2"
                transform="translate(3, -1)"
              />
              <polygon
                points="80,28 130,118 30,118"
                fill="#000000"
                stroke="#d7d0c3"
                strokeWidth="1.5"
              />
              {/* Glitch registration slices */}
              <line
                x1="20"
                y1="72"
                x2="140"
                y2="72"
                stroke="#000000"
                strokeWidth="3"
              />
              <line
                x1="44"
                y1="72"
                x2="116"
                y2="72"
                stroke="#65d685"
                strokeWidth="1"
              />
              <line
                x1="36"
                y1="96"
                x2="124"
                y2="96"
                stroke="#d6336c"
                strokeWidth="1"
              />
            </svg>
          </div>

          {/* Top Spec Header (Reference 1 & 2 Cyber-Menu Callout) */}
          <div className="flex flex-wrap items-center gap-3 mb-3 z-10">
            <span
              aria-hidden="true"
              className="contour-seal px-2 py-0.5 text-[11px] text-app-text-main tracking-[0.2em]"
            >
              電脳茶樓
            </span>
            <p className="text-[11px] text-soul-cyan uppercase tracking-[0.2em]">
              soulmate ✥ p2p audio substrate
            </p>
            <span
              aria-hidden="true"
              className="hidden sm:inline-block text-[10px] text-soul-magenta tracking-[0.22em]"
            >
              [九龍 ✥ 極上無損]
            </span>
          </div>

          <div aria-hidden="true" className="cyber-slash-bar w-48 mb-4 z-10" />

          <h2
            id="welcome-workspace-title"
            className="contour-hero text-3xl sm:text-4xl md:text-[2.5rem] md:max-w-[74%] leading-tight mb-4 z-10 lowercase"
          >
            <MatrixText text={t("workspace.welcomeTitle")} />
          </h2>

          <p className="text-app-text-muted text-xs max-w-xl mb-8 leading-relaxed lowercase pl-3.5 py-0.5 border-l-2 border-soul-magenta shadow-[-3px_0_0_0_#000,-4px_0_0_0_#65d685] z-10">
            {t("workspace.welcomeSubtitle")}
          </p>

          {/* Cyber-Restaurant Menu Guidance Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 w-full mb-8 text-left z-10">
            <div className="contour-card rounded-none p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span
                  aria-hidden="true"
                  className="px-1.5 py-0.5 text-[10px] font-cjk border border-soul-magenta/60 text-soul-red bg-app-bg leading-none"
                >
                  壱
                </span>
                <span aria-hidden="true" className="menu-leader flex-1 h-1" />
                <span
                  aria-hidden="true"
                  className="text-[9px] text-soul-cyan/70 tracking-widest"
                >
                  NO.01
                </span>
              </div>
              <div className="text-[11px] font-semibold text-soul-green lowercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span>+</span>
                <span>{t("workspace.spotifyGuidance")}</span>
              </div>
              <p className="text-[11px] text-app-text-dim font-mono break-all lowercase">
                {t("workspace.spotifyExample")}
              </p>
            </div>

            <div className="contour-card rounded-none p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span
                  aria-hidden="true"
                  className="px-1.5 py-0.5 text-[10px] font-cjk border border-soul-green/60 text-soul-green bg-app-bg leading-none"
                >
                  弐
                </span>
                <span aria-hidden="true" className="menu-leader flex-1 h-1" />
                <span
                  aria-hidden="true"
                  className="text-[9px] text-soul-cyan/70 tracking-widest"
                >
                  NO.02
                </span>
              </div>
              <div className="text-[11px] font-semibold text-soul-green lowercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span>+</span>
                <span>{t("workspace.youtubeGuidance")}</span>
              </div>
              <p className="text-[11px] text-app-text-dim font-mono break-all lowercase">
                {t("workspace.youtubeExample")}
              </p>
            </div>

            <div className="contour-card rounded-none p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span
                  aria-hidden="true"
                  className="px-1.5 py-0.5 text-[10px] font-cjk border border-soul-magenta/60 text-soul-red bg-app-bg leading-none"
                >
                  参
                </span>
                <span aria-hidden="true" className="menu-leader flex-1 h-1" />
                <span
                  aria-hidden="true"
                  className="text-[9px] text-soul-cyan/70 tracking-widest"
                >
                  NO.03
                </span>
              </div>
              <div className="text-[11px] font-semibold text-soul-green lowercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span>+</span>
                <span>{t("workspace.soundCloudGuidance")}</span>
              </div>
              <p className="text-[11px] text-app-text-dim font-mono break-all lowercase">
                {t("workspace.soundCloudExample")}
              </p>
            </div>

            <div className="contour-card rounded-none p-3.5">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span
                  aria-hidden="true"
                  className="px-1.5 py-0.5 text-[10px] font-cjk border border-soul-green/60 text-soul-green bg-app-bg leading-none"
                >
                  肆
                </span>
                <span aria-hidden="true" className="menu-leader flex-1 h-1" />
                <span
                  aria-hidden="true"
                  className="text-[9px] text-soul-cyan/70 tracking-widest"
                >
                  NO.04
                </span>
              </div>
              <div className="text-[11px] font-semibold text-soul-green lowercase tracking-wider mb-1.5 flex items-center gap-1.5">
                <span>+</span>
                <span>{t("workspace.bandcampGuidance")}</span>
              </div>
              <p className="text-[11px] text-app-text-dim font-mono break-all lowercase">
                {t("workspace.bandcampExample")}
              </p>
            </div>
          </div>

          {/* Action Prompt & DJ Setlist Trigger */}
          <div className="flex flex-wrap items-center gap-4 z-10">
            <div className="flex items-center gap-2.5 text-xs text-soul-cyan bg-app-bg border border-app-line px-3.5 py-2 rounded-none lowercase shadow-[-2px_2px_0_#000,-3px_3px_0_rgba(214,51,108,0.45),2px_-2px_0_#000,3px_-3px_0_rgba(101,214,133,0.45)]">
              <span className="w-1.5 h-1.5 rounded-none bg-soul-green animate-pulse shadow-[-2px_0_0_#d6336c]" />
              <span>{t("workspace.pasteHint")}</span>
            </div>
            <button
              type="button"
              onClick={() => setIsSetlistModalOpen(true)}
              data-testid="import-setlist-trigger-hero"
              aria-label={t("setlist.triggerAria")}
              className="contour-cta inline-flex items-center gap-1.5 text-xs px-4 py-2 rounded-none font-semibold lowercase tracking-wider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soul-green cursor-pointer"
            >
              <span>[{t("setlist.trigger")}]</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Playlists Section (Search Results or Authenticated Library) */}
      {(isShowingSearch || isAuthenticated) && (
        <section aria-labelledby="main-playlists-heading">
          <div className="mb-6">
            <div className="flex items-center gap-3 pb-2.5 border-b border-app-line">
              <span
                aria-hidden="true"
                className="contour-seal px-1.5 py-0.5 text-[11px] text-soul-cyan leading-none"
              >
                {isShowingSearch ? "検索" : "音盤"}
              </span>
              <h2
                id="main-playlists-heading"
                className="contour-heading text-xl md:text-2xl tracking-wider lowercase"
              >
                {isShowingSearch
                  ? t("playlist.searchResults")
                  : t("playlist.yours")}
                {isShowingSearch && (
                  <span
                    className="ml-3 text-xs text-app-text-dim font-normal font-mono not-italic [text-shadow:none]"
                    aria-label={t("playlist.foundAria", {
                      count: displayPlaylists.length,
                    })}
                  >
                    {t("playlist.foundCount", {
                      count: displayPlaylists.length,
                    })}
                  </span>
                )}
              </h2>
            </div>
            <div aria-hidden="true" className="cyber-slash-bar w-28 mt-1" />
          </div>

          <div
            className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-5"
            role="list"
            aria-labelledby="main-playlists-heading"
          >
            {isAuthenticated &&
              !isShowingSearch &&
              displayPlaylists.length === 0 && (
                <div
                  className="col-span-full text-app-text-dim font-mono lowercase text-center py-12"
                  role="status"
                >
                  {t("playlist.noPlaylists")}
                </div>
              )}

            {isShowingSearch && displayPlaylists.length === 0 && (
              <div
                className="col-span-full text-app-text-dim font-mono lowercase text-center py-12"
                role="status"
              >
                {t("playlist.noResults")}
              </div>
            )}

            {displayPlaylists.map((pl) => (
              <button
                key={pl.id}
                role="listitem"
                onClick={() => onSelect(pl.id)}
                className="contour-card w-full text-left group p-3 rounded-none cursor-pointer flex flex-col items-start relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-soul-green"
                aria-label={t("playlist.selectAdded", { name: pl.name })}
              >
                <div
                  className="w-full aspect-square bg-app-surface border border-app-border mb-3 relative rounded-none overflow-hidden"
                  aria-hidden="true"
                >
                  {pl.images && pl.images[0] ? (
                    <img
                      src={pl.images[0].url}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-app-surface text-app-text-dim font-mono">
                      <span className="contour-kanji text-3xl">音</span>
                    </div>
                  )}
                </div>
                <h3 className="text-app-text-main font-mono font-medium text-xs truncate w-full mb-1 lowercase">
                  {pl.name}
                </h3>
                <span className="text-app-text-dim font-mono text-[11px] lowercase tabular-nums">
                  {t("playlist.tracksCount", { count: pl.tracks?.total || 0 })}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      <SetlistImportModal
        isOpen={isSetlistModalOpen}
        onClose={() => setIsSetlistModalOpen(false)}
        onImportSuccess={(playlist, tracks) => {
          if (onImportSetlist) {
            onImportSetlist(playlist, tracks);
          }
        }}
      />
    </div>
  );
}
