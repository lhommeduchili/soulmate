import type { Track } from "../../shared/types";

const MAX_METADATA_LENGTH = 512;
const MAX_PATH_LENGTH = 4096;
const MAX_ARTISTS = 16;
const MAX_QUERY_TIERS = 3;
const UNKNOWN_ARTISTS = new Set(["unknown", "unknown artist"]);
const UNKNOWN_ALBUMS = new Set(["unknown", "unknown album"]);
const BASENAME_SCORE = 420;
const FOLDER_SCORE = 300;
const ACCENT_PENALTY = 12;
const OPTIONAL_TAG_PENALTY = 36;
const ALBUM_BONUS = 4;
const CREDIT_CONNECTORS = new Set([
  "and",
  "feat",
  "ft",
  "featuring",
  "with",
  "x",
  "vs",
]);
const FEATURE_PREFIX = /^(?:feat|ft|featuring)\s+/u;
const GROUP = /\(([^()]*)\)|\[([^\[\]]*)\]/gu;
const OPTIONAL_TAG =
  /^(?:original mix|remaster(?:ed)?(?: \d{4})?|\d{4} remaster(?:ed)?|hq|official(?: audio| video)?|(?:audio|video)|bonus track|deluxe edition|\d{4})$/u;
const VERSION_TAG =
  /(?:\b(?:remix|mix|edit|version|dub|instrumental|acapella|vip|demo|live|cover)\b$|^(?:live|remaster(?:ed)?|feat|ft|featuring|radio edit|extended mix|club mix)\b)/u;

/** Keep letters and marks from every script. Accent folding is a secondary
 * equivalence for Latin names only, not a transliteration or substring test. */
export function normalizeMetadata(value: string, foldAccents = true): string {
  if (value.length > MAX_PATH_LENGTH) return "";
  let normalized = value.normalize("NFKC").toLowerCase();
  if (foldAccents) {
    normalized = normalized
      .normalize("NFD")
      .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
      .normalize("NFC")
      .replace(/ß/gu, "ss");
  }
  return normalized
    .replace(/[ʼ’']/gu, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

const rawText = (value: string): string =>
  value.length <= MAX_METADATA_LENGTH
    ? value
        .normalize("NFC")
        .replace(/[\p{Cc}\p{Cf}]/gu, " ")
        .replace(/\s+/gu, " ")
        .trim()
    : "";

const tokens = (value: string): string[] => (value ? value.split(" ") : []);
const equal = (a: string[], b: string[]): boolean =>
  a.length === b.length && a.every((token, i) => token === b[i]);
const startsAt = (value: string[], pattern: string[], index: number): boolean =>
  pattern.length > 0 &&
  index >= 0 &&
  index + pattern.length <= value.length &&
  pattern.every((token, i) => value[index + i] === token);

/** Credit must contain actual complete artist names; no edit-distance guess or
 * partial-token inclusion. Unknown collaborators are not silently ignored. */
type CreditMatcher = (value: string[], requirePrimary?: boolean) => boolean;
function createCreditMatcher(artists: string[][]): CreditMatcher {
  const entries = artists
    .map((artist, index) => ({ artist, index }))
    .filter(({ artist }) => artist.length > 0)
    .sort((a, b) => b.artist.length - a.artist.length || a.index - b.index);
  return (value, requirePrimary = true) => {
    let primary = false;
    let credit = false;
    let position = 0;
    while (position < value.length) {
      const found = entries.find(({ artist }) =>
        startsAt(value, artist, position),
      );
      if (found) {
        primary ||= found.index === 0;
        credit = true;
        position += found.artist.length;
        continue;
      }
      // Connector tokens are only valid between credits, not on their own.
      if (
        !credit ||
        !CREDIT_CONNECTORS.has(value[position]) ||
        position + 1 >= value.length ||
        !entries.some(({ artist }) => startsAt(value, artist, position + 1))
      )
        return false;
      position++;
    }
    return credit && (!requirePrimary || primary);
  };
}

function stripTags(value: string, removable: (tag: string) => boolean): string {
  // Only recognized bracketed labels or a clearly separated trailing tag.
  // Preserve ordinary title words and meaningful parentheticals.
  let result = value.replace(
    GROUP,
    (match, parens: string | undefined, brackets: string | undefined) =>
      removable(normalizeMetadata(parens ?? brackets ?? "")) ? " " : match,
  );
  const suffix = result.match(/\s+[-–—]\s+([^–—]+)$/u);
  if (suffix && removable(normalizeMetadata(suffix[1])))
    result = result.slice(0, suffix.index);
  const featuring = result.match(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/iu);
  if (featuring && removable(normalizeMetadata(featuring[0])))
    result = result.slice(0, featuring.index);
  return result.replace(/\s+/gu, " ").trim() || value;
}

function queryCore(value: string): string {
  return stripTags(
    value,
    (tag) =>
      OPTIONAL_TAG.test(tag) ||
      VERSION_TAG.test(tag) ||
      FEATURE_PREFIX.test(tag),
  );
}

/** At most the existing three identity-bearing query forms. No title-only,
 * wildcard, excluded-phrase or peer-protocol workarounds are introduced. */
export function metadataQueryCascade(track: Track): string[] {
  const artist = rawText(track.artists[0]?.name ?? "") || "Unknown";
  const title = rawText(track.name);
  if (!title || !normalizeMetadata(title, false)) return [];
  const cleaned = queryCore(title);
  const variants = [`${artist} ${title}`, `${artist} ${cleaned}`];
  const foldedArtist = normalizeMetadata(artist);
  const foldedTitle = normalizeMetadata(cleaned);
  if (foldedArtist && foldedTitle)
    variants.push(`${foldedArtist} ${foldedTitle}`);
  const seen = new Set<string>();
  return variants
    .filter((query) => {
      // Case/spacing alone isn't a distinct query. Accents and punctuation are,
      // because peer clients can tokenize their metadata differently.
      const key = query
        .normalize("NFC")
        .toLowerCase()
        .replace(/\s+/gu, " ")
        .trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_QUERY_TIERS);
}

type Variant = { value: string; penalty: number };
function variants(value: string, cleaned: string): Variant[] {
  return value === cleaned
    ? [{ value, penalty: 0 }]
    : [
        { value, penalty: 0 },
        { value: cleaned, penalty: OPTIONAL_TAG_PENALTY },
      ];
}

function removeTrackNumber(value: string): string {
  return (
    value
      .replace(
        /^\s*(?:(?:cd|disc)\s*\d{1,2}\s*[-._ ]+)?(?:[a-z]\d{1,3}|\d{1,3})\s*[-._ ]+\s*/iu,
        "",
      )
      .trim() || value
  );
}

function fileVariants(
  stem: string,
  optional: (tag: string) => boolean,
): Variant[] {
  const cleaned = stripTags(stem, optional);
  const forms = [
    stem,
    removeTrackNumber(stem),
    cleaned,
    removeTrackNumber(cleaned),
  ];
  return forms
    .map((value, index) => ({
      value,
      penalty: index >= 2 ? OPTIONAL_TAG_PENALTY : 0,
    }))
    .filter(
      (item, index, all) =>
        all.findIndex((other) => other.value === item.value) === index,
    );
}

function isArtistAlbumFolder(
  folder: string[],
  album: string[],
  credit: CreditMatcher,
): boolean {
  if (!album.length) return false;
  return (
    (startsAt(folder, album, 0) && credit(folder.slice(album.length))) ||
    (startsAt(folder, album, folder.length - album.length) &&
      credit(folder.slice(0, folder.length - album.length)))
  );
}

function albumEvidence(
  folders: string[][],
  album: string[],
  credit: CreditMatcher,
): boolean {
  return (
    album.length > 0 &&
    folders.some(
      (folder) =>
        equal(folder, album) || isArtistAlbumFolder(folder, album, credit),
    )
  );
}

/** A title-only basename needs a nearby, unambiguous artist folder. Do not
 * treat a distant root or arbitrary collection directory as artist evidence. */
function folderCredit(
  folders: string[][],
  album: string[],
  credit: CreditMatcher,
): boolean {
  let index = folders.length - 1;
  if (
    index >= 0 &&
    /^(?:cd|disc|disk) ?\d{1,2}$/u.test(folders[index].join(" "))
  )
    index--;
  const parent = folders[index];
  if (!parent) return false;
  if (credit(parent) || isArtistAlbumFolder(parent, album, credit)) return true;
  return (
    album.length > 0 &&
    equal(parent, album) &&
    index > 0 &&
    credit(folders[index - 1])
  );
}

/** Precompute playlist metadata once for a batch. Scoring is evidence-tiered:
 * native full title+credit > folded full title+credit > title-only filename
 * with an exact artist folder. Album evidence is only a small tie-breaker. */
export function createMetadataMatcher(
  track: Track,
): (filename: string) => number {
  const primary = rawText(track.artists[0]?.name ?? "");
  const title = rawText(track.name);
  if (!primary || !title || UNKNOWN_ARTISTS.has(normalizeMetadata(primary)))
    return () => 0;
  const artistNames = track.artists
    .slice(0, MAX_ARTISTS)
    .map((artist) => rawText(artist.name));
  const foldedCredit = createCreditMatcher(
    artistNames.map((name) => tokens(normalizeMetadata(name))),
  );
  const targetOptional = (tag: string) =>
    OPTIONAL_TAG.test(tag) || FEATURE_PREFIX.test(tag);
  const candidateOptional = (tag: string) =>
    OPTIONAL_TAG.test(tag) ||
    (FEATURE_PREFIX.test(tag) &&
      foldedCredit(tokens(tag.replace(FEATURE_PREFIX, "")), false));
  const targetVariants = variants(title, stripTags(title, targetOptional));
  const modes = [false, true].map((fold) => ({
    fold,
    credit: createCreditMatcher(
      artistNames.map((name) => tokens(normalizeMetadata(name, fold))),
    ),
    titleVariants: targetVariants.map((item) => ({
      pattern: tokens(normalizeMetadata(item.value, fold)),
      penalty: item.penalty,
    })),
    album: UNKNOWN_ALBUMS.has(normalizeMetadata(track.album?.name ?? "", fold))
      ? []
      : tokens(normalizeMetadata(track.album?.name ?? "", fold)),
  }));
  return (filename) => {
    if (
      typeof filename !== "string" ||
      !filename ||
      filename.length > MAX_PATH_LENGTH
    )
      return 0;
    const parts = filename.split(/[\\/]/u).filter(Boolean);
    const basename = parts.pop();
    if (!basename || basename.length > MAX_METADATA_LENGTH) return 0;
    const stem = basename.replace(/\.[^.]+$/u, "");
    const files = fileVariants(stem, candidateOptional);
    let best = 0;
    for (const mode of modes) {
      const folders = parts
        .slice(-4)
        .map((part) => tokens(normalizeMetadata(part, mode.fold)));
      const creditedFolder = folderCredit(folders, mode.album, mode.credit);
      const albumBonus = albumEvidence(folders, mode.album, mode.credit)
        ? ALBUM_BONUS
        : 0;
      const accentPenalty = mode.fold ? ACCENT_PENALTY : 0;
      for (const file of files) {
        const name = tokens(normalizeMetadata(file.value, mode.fold));
        for (const target of mode.titleVariants) {
          if (!target.pattern.length) continue;
          const penalty = target.penalty + file.penalty;
          if (equal(name, target.pattern) && creditedFolder) {
            best = Math.max(
              best,
              FOLDER_SCORE - accentPenalty - penalty + albumBonus,
            );
          }
          for (let i = 0; i <= name.length - target.pattern.length; i++) {
            if (!startsAt(name, target.pattern, i)) continue;
            const credit = [
              ...name.slice(0, i),
              ...name.slice(i + target.pattern.length),
            ];
            if (!mode.credit(credit)) continue;
            best = Math.max(
              best,
              BASENAME_SCORE - accentPenalty - penalty + albumBonus,
            );
          }
        }
      }
    }
    return best;
  };
}
