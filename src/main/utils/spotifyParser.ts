import { URL } from "url";
import { Playlist, Track } from "../../shared/types";

export type SpotifyEntityType = "playlist" | "album" | "track";

export interface SpotifyEntityInfo {
  type: SpotifyEntityType;
  id: string;
}

// ==========================================
// 1. Payload Schemas & Internal Interfaces
// ==========================================

export interface SpotifyOpenCoverSource {
  url: string;
  width?: number | null;
  height?: number | null;
}

export interface SpotifyOpenArtistItem {
  uri?: string;
  profile?: {
    name?: string;
  };
  name?: string;
  id?: string;
}

export interface SpotifyOpenAlbumOfTrack {
  uri?: string;
  name?: string;
  coverArt?: {
    sources?: SpotifyOpenCoverSource[];
  };
}

export interface SpotifyOpenTrackData {
  __typename?: string;
  uri?: string;
  id?: string;
  name?: string;
  trackNumber?: number;
  discNumber?: number;
  duration?: {
    totalMilliseconds?: number;
  };
  duration_ms?: number;
  artists?:
    | {
        items?: SpotifyOpenArtistItem[];
      }
    | Array<{ name: string; id?: string }>;
  albumOfTrack?: SpotifyOpenAlbumOfTrack;
  album?:
    | {
        name?: string;
        id?: string;
        images?: Array<{ url: string }>;
      }
    | string;
  image?: string;
}

export interface SpotifyOpenContentItem {
  itemV2?: {
    __typename?: string;
    data?: SpotifyOpenTrackData;
  };
  track?: SpotifyOpenTrackData;
  [key: string]: unknown;
}

export interface SpotifyOpenPlaylistItem {
  id?: string;
  name?: string;
  description?: string;
  uri?: string;
  images?:
    | {
        items?: Array<{
          sources?: SpotifyOpenCoverSource[];
        }>;
      }
    | Array<{ url: string }>;
  ownerV2?: {
    data?: {
      name?: string;
      username?: string;
      uri?: string;
    };
  };
  owner?: {
    display_name?: string;
    name?: string;
  };
  content?: {
    __typename?: string;
    totalCount?: number;
    pagingInfo?: {
      nextOffset?: number;
    };
    items?: SpotifyOpenContentItem[];
  };
  [key: string]: unknown;
}

export interface SpotifyOpenInitialState {
  entities?: {
    items?: Record<string, SpotifyOpenPlaylistItem>;
  };
  [key: string]: unknown;
}

export interface SpotifyEmbedTrackItem {
  id?: string;
  uri?: string;
  name?: string;
  title?: string;
  subtitle?: string;
  artists?: Array<{ name: string; id?: string; uri?: string }> | string;
  album?:
    | {
        name?: string;
        id?: string;
        images?: Array<{ url: string }>;
      }
    | string;
  duration?: number;
  duration_ms?: number;
  image?: string;
  images?: Array<{ url: string }>;
  coverArt?: {
    sources?: SpotifyOpenCoverSource[];
  };
  track?: SpotifyEmbedTrackItem;
  [key: string]: unknown;
}

export interface SpotifyEmbedResource {
  id?: string;
  uri?: string;
  name?: string;
  title?: string;
  description?: string;
  type?: string;
  subtitle?: string;
  owner?: {
    display_name?: string;
    name?: string;
  };
  images?:
    | Array<{ url: string }>
    | { items?: Array<{ sources?: SpotifyOpenCoverSource[] }> };
  coverArt?: {
    sources?: SpotifyOpenCoverSource[];
  };
  image?: string;
  duration?: number;
  duration_ms?: number;
  tracks?: {
    items?: SpotifyEmbedTrackItem[];
    total?: number;
  };
  trackList?: SpotifyEmbedTrackItem[];
  [key: string]: unknown;
}

export interface SpotifyNextData {
  props?: {
    pageProps?: {
      state?: {
        data?: {
          entity?: SpotifyEmbedResource;
          [key: string]: unknown;
        };
      };
      entity?: SpotifyEmbedResource;
      playlist?: SpotifyEmbedResource;
      data?: {
        playlist?: SpotifyEmbedResource;
        entity?: SpotifyEmbedResource;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };
  };
  [key: string]: unknown;
}

export interface ParsedPlaylistResult {
  playlist: Partial<Playlist>;
  tracks: Track[];
}

// ==========================================
// 2. Utility & Shared Extraction Helpers
// ==========================================

export function decodeHtmlEntities(text: string): string {
  if (!text) return "";
  let current = text;
  let prev = "";
  let iterations = 0;
  while (current !== prev && iterations < 5) {
    prev = current;
    iterations++;
    current = current
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;|&#39;|&#x27;/g, "'")
      .replace(/&lsquo;|&rsquo;/g, "'")
      .replace(/&ldquo;|&rdquo;/g, '"')
      .replace(/&ndash;/g, "–")
      .replace(/&mdash;/g, "—")
      .replace(/&hellip;/g, "...")
      .replace(/&nbsp;/g, " ")
      .replace(/&eacute;/g, "é")
      .replace(/&#(\d+);/g, (_, dec: string) => {
        const code = parseInt(dec, 10);
        return !isNaN(code) ? String.fromCharCode(code) : _;
      })
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
        const code = parseInt(hex, 16);
        return !isNaN(code) ? String.fromCharCode(code) : _;
      });
  }
  return current;
}

export function cleanTrackText(text: string): string {
  if (!text) return "";
  const decoded = decodeHtmlEntities(text);
  return decoded
    .replace(/\u00a0/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanSpotifyId(val: string | undefined): string {
  if (!val) return "";
  if (val.startsWith("spotify:")) {
    const parts = val.split(":");
    return parts[parts.length - 1];
  }
  return val;
}

function decodeInitialStateHtml(html: string): SpotifyOpenInitialState | null {
  const scriptMatch = html.match(
    /<script\b[^>]*\bid=["']initialState["'][^>]*>([\s\S]*?)<\/script>/i,
  );
  if (!scriptMatch || !scriptMatch[1]) {
    return null;
  }

  const rawContent = scriptMatch[1].trim();
  try {
    let jsonStr: string;
    try {
      jsonStr = Buffer.from(rawContent, "base64").toString("utf-8");
      if (!jsonStr.startsWith("{") && !jsonStr.startsWith("[")) {
        jsonStr = rawContent;
      }
    } catch {
      jsonStr = rawContent;
    }
    const parsed = JSON.parse(jsonStr) as SpotifyOpenInitialState;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

function* iterateEmbedEntities(html: string): Generator<SpotifyEmbedResource> {
  const scriptRegex =
    /<script\b[^>]*\bid=["'](resource|initial-state|__NEXT_DATA__)["'][^>]*>([\s\S]*?)<\/script>/gi;

  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const raw = match[2].trim();
    if (!raw) continue;

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(raw);
    } catch {
      try {
        const decoded = Buffer.from(raw, "base64").toString("utf-8");
        parsedJson = JSON.parse(decoded);
      } catch {
        continue;
      }
    }

    if (!parsedJson || typeof parsedJson !== "object") continue;

    const entity = locateEmbedEntity(parsedJson as Record<string, unknown>);
    if (entity) {
      yield entity;
    }
  }
}

function extractSpotifyImages(source: {
  images?: unknown;
  coverArt?: { sources?: SpotifyOpenCoverSource[] };
  image?: string;
}): Array<{ url: string }> {
  const images: Array<{ url: string }> = [];
  if (Array.isArray(source.images)) {
    for (const img of source.images) {
      if (typeof img === "string") {
        images.push({ url: img });
      } else if (
        img &&
        typeof img === "object" &&
        "url" in img &&
        typeof (img as { url?: unknown }).url === "string"
      ) {
        images.push({ url: (img as { url: string }).url });
      }
    }
  } else if (
    source.images &&
    typeof source.images === "object" &&
    "items" in source.images
  ) {
    const items = (
      source.images as { items?: Array<{ sources?: SpotifyOpenCoverSource[] }> }
    ).items;
    if (Array.isArray(items)) {
      for (const it of items) {
        if (it?.sources) {
          for (const s of it.sources) {
            if (s?.url) images.push({ url: s.url });
          }
        }
      }
    }
  } else if (source.coverArt?.sources) {
    for (const s of source.coverArt.sources) {
      if (s?.url) images.push({ url: s.url });
    }
  } else if (source.image) {
    images.push({ url: source.image });
  }
  return images;
}

function extractOpenArtists(
  rawArtists: unknown,
  defaultEmptyArtistName?: string,
): Array<{ name: string; id?: string }> {
  const artists: Array<{ name: string; id?: string }> = [];
  if (
    rawArtists &&
    typeof rawArtists === "object" &&
    "items" in rawArtists &&
    Array.isArray((rawArtists as { items: unknown[] }).items)
  ) {
    const artistItems = (rawArtists as { items: SpotifyOpenArtistItem[] })
      .items;
    for (const a of artistItems) {
      const artName = cleanTrackText(
        a.profile?.name || a.name || defaultEmptyArtistName || "",
      );
      const artId = a.uri ? cleanSpotifyId(a.uri) : a.id;
      if (artName) artists.push({ name: artName, id: artId });
    }
  } else if (Array.isArray(rawArtists)) {
    for (const a of rawArtists) {
      if (typeof a === "string") {
        artists.push({ name: cleanTrackText(a) });
      } else if (a && typeof a === "object") {
        const obj = a as { name?: string; id?: string };
        const artName = cleanTrackText(
          obj.name || defaultEmptyArtistName || "",
        );
        if (artName || defaultEmptyArtistName) {
          artists.push({
            name: artName || defaultEmptyArtistName || "Unknown",
            id: obj.id ? cleanSpotifyId(obj.id) : undefined,
          });
        }
      }
    }
  }
  return artists;
}

function extractEmbedArtists(
  rawArtists: unknown,
  subtitle?: string,
  includeUriFallback: boolean = true,
): Array<{ name: string; id?: string }> {
  const artists: Array<{ name: string; id?: string }> = [];
  if (Array.isArray(rawArtists)) {
    for (const a of rawArtists) {
      if (typeof a === "string") {
        artists.push({ name: cleanTrackText(a) });
      } else if (a && typeof a === "object") {
        const obj = a as { name?: string; id?: string; uri?: string };
        artists.push({
          name: cleanTrackText(obj.name || "Unknown"),
          id: obj.id
            ? cleanSpotifyId(obj.id)
            : includeUriFallback && obj.uri
              ? cleanSpotifyId(obj.uri)
              : undefined,
        });
      }
    }
  } else if (typeof rawArtists === "string") {
    artists.push({ name: cleanTrackText(rawArtists) });
  } else if (subtitle) {
    artists.push({ name: cleanTrackText(subtitle) });
  }
  return artists;
}

function extractAlbumMetadata(source: {
  albumOfTrack?: SpotifyOpenAlbumOfTrack;
  album?: unknown;
}): {
  albumName: string;
  albumId?: string;
  albumImages: Array<{ url: string }>;
} {
  let albumName = "Unknown";
  let albumId: string | undefined;
  const albumImages: Array<{ url: string }> = [];

  if (source.albumOfTrack) {
    albumName = cleanTrackText(source.albumOfTrack.name || "Unknown");
    if (source.albumOfTrack.uri) {
      albumId = cleanSpotifyId(source.albumOfTrack.uri);
    }
    if (source.albumOfTrack.coverArt?.sources) {
      for (const s of source.albumOfTrack.coverArt.sources) {
        if (s?.url) albumImages.push({ url: s.url });
      }
    }
  } else if (source.album) {
    if (typeof source.album === "string") {
      albumName = cleanTrackText(source.album);
    } else if (typeof source.album === "object") {
      const albObj = source.album as {
        name?: string;
        id?: string;
        images?: Array<{ url: string } | string>;
      };
      albumName = cleanTrackText(albObj.name || "Unknown");
      albumId = albObj.id ? cleanSpotifyId(albObj.id) : undefined;
      if (Array.isArray(albObj.images)) {
        for (const img of albObj.images) {
          if (typeof img === "string") albumImages.push({ url: img });
          else if (img?.url) albumImages.push({ url: img.url });
        }
      }
    }
  }

  return { albumName, albumId, albumImages };
}

/**
 * Normalizes and extracts Spotify entity info (playlist, album, track) from URLs, URIs, or IDs.
 */
export function extractSpotifyEntity(idOrUrl: string): SpotifyEntityInfo {
  if (!idOrUrl || typeof idOrUrl !== "string") {
    throw new Error("Invalid Spotify playlist URL or ID");
  }

  const trimmed = idOrUrl.trim();
  if (!trimmed) {
    throw new Error("Invalid Spotify playlist URL or ID");
  }

  if (trimmed.startsWith("spotify:")) {
    const uriMatch = trimmed.match(
      /^spotify:(playlist|album|track):+([a-zA-Z0-9]+)/,
    );
    if (uriMatch && uriMatch[1] && uriMatch[2]) {
      return {
        type: uriMatch[1] as SpotifyEntityType,
        id: uriMatch[2],
      };
    }
    throw new Error(`Invalid Spotify URI: ${idOrUrl}`);
  }

  const prefixMatch = trimmed.match(/^(playlist|album|track):([a-zA-Z0-9]+)$/);
  if (prefixMatch && prefixMatch[1] && prefixMatch[2]) {
    return {
      type: prefixMatch[1] as SpotifyEntityType,
      id: prefixMatch[2],
    };
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const parsedUrl = new URL(trimmed);
      const host = parsedUrl.hostname.toLowerCase();
      if (host !== "spotify.com" && !host.endsWith(".spotify.com")) {
        throw new Error(`Not a Spotify URL: ${idOrUrl}`);
      }
      const match = parsedUrl.pathname.match(
        /\/(playlist|album|track)\/([a-zA-Z0-9]+)/,
      );
      if (match && match[1] && match[2]) {
        return {
          type: match[1] as SpotifyEntityType,
          id: match[2],
        };
      }
      throw new Error(
        `Spotify URL does not contain a valid playlist, album, or track ID: ${idOrUrl}`,
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes("Spotify")) {
        throw err;
      }
      throw new Error(`Invalid Spotify URL: ${idOrUrl}`);
    }
  }

  const cleanId = trimmed.split("?")[0].split("#")[0].trim();
  if (/^[a-zA-Z0-9]+$/.test(cleanId)) {
    return {
      type: "playlist",
      id: cleanId,
    };
  }

  throw new Error(`Invalid Spotify URL, URI, or ID: ${idOrUrl}`);
}

/**
 * Normalizes and extracts base62 identifier from Spotify URLs, URIs, or raw IDs.
 */
export function extractPlaylistId(idOrUrl: string): string {
  return extractSpotifyEntity(idOrUrl).id;
}

// ==========================================
// 3. Parser Functions
// ==========================================

/**
 * Parses Spotify Open Web Player HTML payload (open.spotify.com/playlist/:id).
 * Decodes the base64 initialState script and extracts playlist info and tracklist.
 */
export function parseOpenPageHtml(
  html: string,
  playlistId: string,
): ParsedPlaylistResult | null {
  if (!html) return null;

  const state = decodeInitialStateHtml(html);
  if (!state?.entities?.items) {
    return null;
  }

  const itemsMap = state.entities.items;
  const targetUri = `spotify:playlist:${playlistId}`;

  let playlistEntity: SpotifyOpenPlaylistItem | undefined =
    itemsMap[targetUri] || itemsMap[playlistId];

  if (!playlistEntity) {
    playlistEntity = Object.values(itemsMap).find(
      (it) =>
        it.id === playlistId ||
        it.uri === targetUri ||
        (it.uri && cleanSpotifyId(it.uri) === playlistId),
    );
  }

  if (!playlistEntity) {
    return null;
  }

  const images = extractSpotifyImages({ images: playlistEntity.images });
  const totalTracks =
    playlistEntity.content?.totalCount ??
    playlistEntity.content?.items?.length ??
    0;

  const playlist: Partial<Playlist> = {
    id: playlistEntity.id || playlistId,
    name: cleanTrackText(playlistEntity.name || ""),
    description: playlistEntity.description
      ? cleanTrackText(playlistEntity.description)
      : undefined,
    images,
    tracks: { total: totalTracks },
    owner: {
      display_name: cleanTrackText(
        playlistEntity.ownerV2?.data?.name ||
          playlistEntity.owner?.display_name ||
          playlistEntity.owner?.name ||
          "Spotify",
      ),
    },
    public: true,
    type: "spotify",
  };

  const tracks: Track[] = [];
  const rawItems = playlistEntity.content?.items ?? [];

  for (const entry of rawItems) {
    const trackData: SpotifyOpenTrackData | undefined =
      entry.itemV2?.data ?? entry.track;

    if (!trackData) continue;

    const id = cleanSpotifyId(trackData.uri || trackData.id);
    const name = cleanTrackText(trackData.name || "");
    if (!id && !name) continue;

    const duration_ms =
      trackData.duration?.totalMilliseconds ?? trackData.duration_ms ?? 0;

    const artists = extractOpenArtists(trackData.artists, "Unknown");
    if (artists.length === 0) {
      artists.push({ name: "Unknown" });
    }

    const { albumName, albumId, albumImages } = extractAlbumMetadata(trackData);
    const firstImage = albumImages[0]?.url || trackData.image || images[0]?.url;

    tracks.push({
      id: id || `track_${tracks.length + 1}`,
      name,
      artists,
      album: {
        name: albumName,
        id: albumId,
        images: albumImages,
      },
      duration_ms,
      image: firstImage,
      is_youtube: false,
    });
  }

  return { playlist, tracks };
}

/**
 * Parses Spotify Embed HTML payload (open.spotify.com/embed/playlist/:id).
 * Evaluates <script id="resource">, <script id="initial-state">, or <script id="__NEXT_DATA__">.
 */
export function parseEmbedHtml(html: string): ParsedPlaylistResult | null {
  if (!html) return null;

  for (const entity of iterateEmbedEntities(html)) {
    const result = extractEmbedResult(entity);
    if (result) {
      return result;
    }
  }

  return null;
}

function locateEmbedEntity(
  data: Record<string, unknown>,
): SpotifyEmbedResource | null {
  const nextData = data as SpotifyNextData;
  const pageProps = nextData.props?.pageProps;
  if (pageProps) {
    if (pageProps.state?.data?.entity) return pageProps.state.data.entity;
    if (pageProps.entity) return pageProps.entity;
    if (pageProps.playlist) return pageProps.playlist;
    if ((pageProps as Record<string, unknown>).album) {
      return (pageProps as Record<string, unknown>)
        .album as SpotifyEmbedResource;
    }
    if ((pageProps as Record<string, unknown>).track) {
      return (pageProps as Record<string, unknown>)
        .track as SpotifyEmbedResource;
    }
    if (pageProps.data?.entity) return pageProps.data.entity;
    if (pageProps.data?.playlist) return pageProps.data.playlist;
    if ((pageProps.data as Record<string, unknown> | undefined)?.album) {
      return (pageProps.data as Record<string, unknown>)
        .album as SpotifyEmbedResource;
    }
    if ((pageProps.data as Record<string, unknown> | undefined)?.track) {
      return (pageProps.data as Record<string, unknown>)
        .track as SpotifyEmbedResource;
    }
  }

  if (data.data && typeof data.data === "object") {
    const nested = data.data as Record<string, unknown>;
    for (const key of ["entity", "playlist", "album", "track"] as const) {
      if (nested[key] && typeof nested[key] === "object") {
        return nested[key] as SpotifyEmbedResource;
      }
    }
  }

  if (
    data.trackList ||
    data.tracks ||
    data.type === "playlist" ||
    data.type === "album" ||
    data.type === "track" ||
    (data.name && (data.id || data.uri))
  ) {
    return data as SpotifyEmbedResource;
  }

  return null;
}

function extractEmbedResult(
  entity: SpotifyEmbedResource,
): ParsedPlaylistResult | null {
  const playlistId = cleanSpotifyId(entity.id || entity.uri) || "playlist";
  const playlistName = cleanTrackText(entity.name || entity.title || "");
  const images = extractSpotifyImages(entity);

  const rawTracks: SpotifyEmbedTrackItem[] = Array.isArray(entity.trackList)
    ? entity.trackList
    : entity.tracks && Array.isArray(entity.tracks.items)
      ? entity.tracks.items
      : [];

  const tracks: Track[] = [];

  for (const item of rawTracks) {
    const t = item.track ?? item;
    const trackId =
      cleanSpotifyId(t.id || t.uri) || `track_${tracks.length + 1}`;
    const trackName = cleanTrackText(t.name || t.title || "");
    if (!trackName && !t.id && !t.uri) continue;

    const duration_ms = t.duration_ms ?? t.duration ?? 0;

    const artists = extractEmbedArtists(t.artists, t.subtitle, true);
    if (artists.length === 0) {
      artists.push({ name: "Unknown" });
    }

    const { albumName, albumId, albumImages } = extractAlbumMetadata({
      album: t.album,
    });

    const trackImage =
      t.image ??
      albumImages[0]?.url ??
      t.images?.[0]?.url ??
      t.coverArt?.sources?.[0]?.url ??
      images[0]?.url;

    tracks.push({
      id: trackId,
      name: trackName,
      artists,
      album: {
        name: albumName,
        id: albumId,
        images: albumImages,
      },
      duration_ms,
      image: trackImage,
      is_youtube: false,
    });
  }

  const totalTracks = entity.tracks?.total ?? tracks.length;

  const playlist: Partial<Playlist> = {
    id: playlistId,
    name: playlistName,
    description: entity.description
      ? cleanTrackText(entity.description)
      : undefined,
    images,
    tracks: { total: totalTracks },
    owner: {
      display_name: cleanTrackText(
        entity.owner?.display_name ||
          entity.owner?.name ||
          entity.subtitle ||
          "Spotify",
      ),
    },
    public: true,
    type: "spotify",
  };

  return { playlist, tracks };
}

/**
 * Fallback metadata extractor from Spotify oEmbed JSON (open.spotify.com/oembed).
 */
export function parseOembedJson(
  json: Record<string, unknown>,
  playlistId: string,
): Partial<Playlist> {
  const title = json.title
    ? cleanTrackText(String(json.title))
    : "Spotify Playlist";
  const author = json.author_name
    ? cleanTrackText(String(json.author_name))
    : "Spotify";
  const images: Array<{ url: string }> = [];

  if (json.thumbnail_url) {
    images.push({ url: String(json.thumbnail_url) });
  }

  const totalTracks =
    typeof json.tracks_count === "number" ? json.tracks_count : 0;

  return {
    id: playlistId,
    name: title,
    description: undefined,
    images,
    tracks: { total: totalTracks },
    owner: { display_name: author },
    public: true,
    type: "spotify",
  };
}

/**
 * Parses Spotify Album HTML payloads from either Open Page or Embed scripts.
 * Returns collection metadata and all track items.
 */
export function parseAlbumHtml(
  html: string,
  albumId?: string,
): ParsedPlaylistResult | null {
  if (!html) return null;

  // Try 1: Open Page <script id="initialState">
  const state = decodeInitialStateHtml(html);
  if (state?.entities?.items) {
    const itemsMap = state.entities.items;
    let albumEntity: SpotifyOpenPlaylistItem | undefined = albumId
      ? itemsMap[`spotify:album:${albumId}`] || itemsMap[albumId]
      : undefined;

    if (!albumEntity) {
      albumEntity = Object.values(itemsMap).find(
        (it) =>
          (albumId &&
            (it.id === albumId ||
              (it.uri && cleanSpotifyId(it.uri) === albumId))) ||
          (it.uri && it.uri.includes(":album:")) ||
          it.__typename === "Album",
      );
    }

    if (albumEntity) {
      const resolvedId =
        albumEntity.id ||
        (albumEntity.uri ? cleanSpotifyId(albumEntity.uri) : albumId) ||
        "album";
      const albumName = cleanTrackText(albumEntity.name || "");
      const images = extractSpotifyImages({ images: albumEntity.images });

      const albumArtists = extractOpenArtists(
        (albumEntity as Record<string, unknown>).artists,
      );
      const artistNames =
        albumArtists.map((a) => a.name).join(", ") ||
        cleanTrackText(
          albumEntity.ownerV2?.data?.name ||
            albumEntity.owner?.display_name ||
            albumEntity.owner?.name ||
            "Spotify",
        );

      const tracks: Track[] = [];
      const rawItems = albumEntity.content?.items ?? [];

      for (const entry of rawItems) {
        const rawRecord = entry as Record<string, unknown>;
        const trackData: SpotifyOpenTrackData | undefined =
          entry.itemV2?.data ??
          entry.track ??
          (rawRecord.data as SpotifyOpenTrackData | undefined);

        if (!trackData) continue;

        const trackId = cleanSpotifyId(trackData.uri || trackData.id);
        const trackTitle = cleanTrackText(trackData.name || "");
        if (!trackId && !trackTitle) continue;

        const duration_ms =
          trackData.duration?.totalMilliseconds ?? trackData.duration_ms ?? 0;

        const trackArtists = extractOpenArtists(trackData.artists);
        if (trackArtists.length === 0) {
          if (albumArtists.length > 0) {
            trackArtists.push(...albumArtists);
          } else {
            trackArtists.push({ name: artistNames || "Unknown" });
          }
        }

        tracks.push({
          id: trackId || `track_${tracks.length + 1}`,
          name: trackTitle,
          artists: trackArtists,
          album: {
            name: albumName,
            id: resolvedId,
            images,
          },
          duration_ms,
          image: images[0]?.url,
          is_youtube: false,
        });
      }

      const totalTracks = albumEntity.content?.totalCount ?? tracks.length;
      const collection: Partial<Playlist> = {
        id: resolvedId,
        name: albumName,
        description: `Album by ${artistNames}`,
        images,
        tracks: { total: totalTracks },
        owner: { display_name: artistNames },
        public: true,
        type: "spotify",
      };

      return { playlist: collection, tracks };
    }
  }

  // Try 2: Embed HTML
  for (const entity of iterateEmbedEntities(html)) {
    const resolvedId =
      cleanSpotifyId(entity.id || entity.uri) || albumId || "album";
    const albumName = cleanTrackText(entity.name || entity.title || "");
    const images = extractSpotifyImages(entity);

    let albumArtist = cleanTrackText(entity.subtitle || "");
    if (!albumArtist && Array.isArray(entity.artists)) {
      albumArtist = entity.artists
        .map((a) => cleanTrackText(typeof a === "string" ? a : a.name))
        .filter(Boolean)
        .join(", ");
    }
    if (!albumArtist) {
      albumArtist = cleanTrackText(
        entity.owner?.display_name || entity.owner?.name || "Spotify",
      );
    }

    const rawTracks: SpotifyEmbedTrackItem[] = Array.isArray(entity.trackList)
      ? entity.trackList
      : entity.tracks && Array.isArray(entity.tracks.items)
        ? entity.tracks.items
        : [];

    const tracks: Track[] = [];

    for (const item of rawTracks) {
      const t = item.track ?? item;
      const trackId =
        cleanSpotifyId(t.id || t.uri) || `track_${tracks.length + 1}`;
      const trackName = cleanTrackText(t.name || t.title || "");
      if (!trackName && !t.id && !t.uri) continue;

      const duration_ms = t.duration_ms ?? t.duration ?? 0;
      const trackArtists = extractEmbedArtists(t.artists, t.subtitle, true);
      if (trackArtists.length === 0) {
        trackArtists.push({ name: albumArtist || "Unknown" });
      }

      tracks.push({
        id: trackId,
        name: trackName,
        artists: trackArtists,
        album: {
          name: albumName,
          id: resolvedId,
          images,
        },
        duration_ms,
        image: images[0]?.url,
        is_youtube: false,
      });
    }

    const totalTracks = entity.tracks?.total ?? tracks.length;
    const collection: Partial<Playlist> = {
      id: resolvedId,
      name: albumName,
      description: `Album by ${albumArtist}`,
      images,
      tracks: { total: totalTracks },
      owner: { display_name: albumArtist },
      public: true,
      type: "spotify",
    };

    return { playlist: collection, tracks };
  }

  return null;
}

/**
 * Parses Spotify single track HTML payloads from either Open Page or Embed scripts.
 * Returns a 1-item review collection and the single track.
 */
export function parseTrackHtml(
  html: string,
  trackId?: string,
): ParsedPlaylistResult | null {
  if (!html) return null;

  // Try 1: Open Page <script id="initialState">
  const state = decodeInitialStateHtml(html);
  if (state?.entities?.items) {
    const itemsMap = state.entities.items;
    let trackEntity: SpotifyOpenPlaylistItem | undefined = trackId
      ? itemsMap[`spotify:track:${trackId}`] || itemsMap[trackId]
      : undefined;

    if (!trackEntity) {
      trackEntity = Object.values(itemsMap).find(
        (it) =>
          (trackId &&
            (it.id === trackId ||
              (it.uri && cleanSpotifyId(it.uri) === trackId))) ||
          (it.uri && it.uri.includes(":track:")) ||
          it.__typename === "Track",
      );
    }

    if (trackEntity) {
      const resolvedId =
        trackEntity.id ||
        (trackEntity.uri ? cleanSpotifyId(trackEntity.uri) : trackId) ||
        "track";
      const trackName = cleanTrackText(trackEntity.name || "");

      const rawEntity = trackEntity as Record<string, unknown>;
      const durationObj = rawEntity.duration as
        | { totalMilliseconds?: number }
        | undefined;
      const duration_ms =
        durationObj?.totalMilliseconds ??
        (typeof rawEntity.duration_ms === "number" ? rawEntity.duration_ms : 0);

      const trackArtists = extractOpenArtists(rawEntity.artists);
      if (trackArtists.length === 0) {
        trackArtists.push({ name: "Unknown" });
      }
      const artistNames = trackArtists.map((a) => a.name).join(", ");

      const { albumName, albumId, albumImages } = extractAlbumMetadata({
        albumOfTrack: rawEntity.albumOfTrack as
          | SpotifyOpenAlbumOfTrack
          | undefined,
        album: rawEntity.album,
      });

      const singleTrack: Track = {
        id: resolvedId,
        name: trackName,
        artists: trackArtists,
        album: {
          name: albumName,
          id: albumId,
          images: albumImages,
        },
        duration_ms,
        image: albumImages[0]?.url,
        is_youtube: false,
      };

      const collection: Partial<Playlist> = {
        id: resolvedId,
        name: trackName,
        description: `Track by ${artistNames}`,
        images: albumImages,
        tracks: { total: 1 },
        owner: { display_name: artistNames },
        public: true,
        type: "spotify",
      };

      return { playlist: collection, tracks: [singleTrack] };
    }
  }

  // Try 2: Embed HTML
  for (const entity of iterateEmbedEntities(html)) {
    const resolvedId =
      cleanSpotifyId(entity.id || entity.uri) || trackId || "track";
    const trackName = cleanTrackText(entity.name || entity.title || "");

    const rawEntity = entity as Record<string, unknown>;
    const duration_ms: number =
      entity.duration_ms ??
      (typeof rawEntity.duration === "number" ? rawEntity.duration : 0);

    const trackArtists = extractEmbedArtists(
      entity.artists,
      entity.subtitle,
      false,
    );
    if (trackArtists.length === 0) {
      trackArtists.push({ name: "Unknown" });
    }
    const artistNames = trackArtists.map((a) => a.name).join(", ");

    const { albumName, albumId, albumImages } = extractAlbumMetadata({
      album: rawEntity.album,
    });

    if (albumImages.length === 0) {
      albumImages.push(...extractSpotifyImages(entity));
    }

    const firstImage = albumImages[0]?.url || entity.image;

    const singleTrack: Track = {
      id: resolvedId,
      name: trackName,
      artists: trackArtists,
      album: {
        name: albumName,
        id: albumId,
        images: albumImages,
      },
      duration_ms,
      image: firstImage,
      is_youtube: false,
    };

    const collection: Partial<Playlist> = {
      id: resolvedId,
      name: trackName,
      description: `Track by ${artistNames}`,
      images: albumImages,
      tracks: { total: 1 },
      owner: { display_name: artistNames },
      public: true,
      type: "spotify",
    };

    return { playlist: collection, tracks: [singleTrack] };
  }

  return null;
}
