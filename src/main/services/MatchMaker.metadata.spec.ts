import { describe, expect, it, vi } from "vitest";
import { MatchMaker } from "./MatchMaker";
import type { SlskdFile, Track } from "../../shared/types";

vi.mock("../utils/logger", () => ({ default: { info: vi.fn() } }));

const matcher = new MatchMaker(["flac", "wav", "aiff", "mp3"]);
const track = (
  name: string,
  artists = ["Éloïse Núñez"],
  album = "Glass Planet",
): Track => ({
  id: "synthetic-track",
  name,
  artists: artists.map((artist) => ({ name: artist })),
  album: { name: album },
  duration_ms: 200000,
});
const file = (
  filename: string,
  username = "synthetic-peer",
  bitRate = 1411,
): SlskdFile => ({
  filename,
  username,
  bitRate,
  size: 30000000,
  speed: 100000,
  slotsFree: true,
  queueLength: 0,
});

describe("metadata-only matching (synthetic fixtures)", () => {
  it("matches NFC/NFD accents, punctuation and simple labels; native exact outranks folded and folder-only evidence", () => {
    const expected = track("Luz de Cristál");
    const simple = file(
      "Éloïse Núñez\\Glass Planet\\01 - Luz de Cristal.flac",
      "folder",
    );
    const folded = file("eloise_nunez - luz-de-cristal.flac", "folded");
    const native = file(
      "Éloïse Núñez - Luz de Cristál.mp3".normalize("NFD"),
      "native",
      320,
    );
    expect(matcher.calculateRelevance(expected, simple)).toBeGreaterThanOrEqual(
      150,
    );
    expect(matcher.calculateRelevance(expected, folded)).toBeGreaterThan(
      matcher.calculateRelevance(expected, simple),
    );
    expect(
      matcher.findBestMatch(expected, [simple, folded, native])?.username,
    ).toBe("native");
  });

  it("does not erase non-Latin names or meaningful combining marks", () => {
    const expected = track("ガラスノ星", ["月の庭"]);
    expect(
      matcher.findBestMatch(expected, [file("月の庭 - ガラスノ星.flac")]),
    ).not.toBeNull();
    expect(
      matcher.findBestMatch(expected, [file("月の庭 - カラスノ星.flac")]),
    ).toBeNull();
    const queries = matcher.buildQueryCascade(
      track("ガラスノ星 (Original Mix)", ["月の庭"]),
    );
    expect(
      queries.every(
        (query) => query.includes("月の庭") && query.includes("ガラスノ星"),
      ),
    ).toBe(true);
  });

  it("rejects token collisions, unrelated filename titles, and artist evidence only in unrelated directories", () => {
    const expected = track("Echo", ["Arc"]);
    expect(
      matcher.findBestMatch(expected, [
        file("Arcade - Echo.flac"),
        file("Arc - Echoes.flac"),
        file("Arc - Blue Echo.flac"),
        file("Arc/Echo/Other Artist - Other Title.flac"),
        file("Arc/Glass Planet/Other Artist - Echo.flac"),
        file("Arcade/Glass Planet/Echo.flac"),
        file("Arc/Unrelated Collection/Echo.flac"),
      ]),
    ).toBeNull();
    expect(
      matcher.findBestMatch(expected, [file("Arc/Glass Planet/01 Echo.flac")]),
    ).not.toBeNull();
    expect(
      matcher.findBestMatch(track("Echo", ["Echo"]), [file("Echo.flac")]),
    ).toBeNull();
    expect(
      matcher.findBestMatch(track("Echo", ["Unknown Artist"]), [
        file("Unknown Artist - Echo.flac"),
      ]),
    ).toBeNull();
  });

  it("preserves meaningful parentheticals and exact requested versions; original and remaster labels are optional", () => {
    const remix = track("Blue Thread (Vela Remix)");
    const exact = file("Eloise Nunez - Blue Thread (Vela Remix).flac", "exact");
    expect(
      matcher.findBestMatch(remix, [
        file("Eloise Nunez - Blue Thread.flac"),
        file("Eloise Nunez - Blue Thread (Orca Remix).flac"),
        exact,
      ])?.username,
    ).toBe("exact");
    expect(
      matcher.findBestMatch(remix, [file("Eloise Nunez - Blue Thread.flac")]),
    ).toBeNull();
    expect(
      matcher.findBestMatch(track("Blue Thread"), [
        file("Eloise Nunez - Blue Thread (Vela Remix).flac"),
      ]),
    ).toBeNull();
    expect(
      matcher.findBestMatch(track("Blue Thread"), [
        file("[HQ] Eloise Nunez - Blue Thread [Original Mix] (1975).flac"),
      ]),
    ).not.toBeNull();
    expect(
      matcher.findBestMatch(track("Blue Thread (Northern Door)"), [
        file("Eloise Nunez - Blue Thread.flac"),
      ]),
    ).toBeNull();
    expect(
      matcher.findBestMatch(track("Blue Thread - Extended Mix"), [
        file("Eloise Nunez - Blue Thread (Radio Edit).flac"),
      ]),
    ).toBeNull();
  });

  it("ranks complete folded title above a stripped label and album-only tie evidence", () => {
    const expected = track("Blue Thread (Original Mix)");
    const shorter = file(
      "Éloïse Núñez/Glass Planet/Éloïse Núñez - Blue Thread.flac",
      "shorter",
    );
    const full = file(
      "eloise nunez - blue thread (original mix).mp3",
      "full",
      320,
    );
    expect(matcher.findBestMatch(expected, [shorter, full])?.username).toBe(
      "full",
    );
  });

  it("handles credited featured artists and reverse artist/title order without inventing identity", () => {
    const expected = track("Neon Loom (feat. Tor Arin)", [
      "Éloïse Núñez",
      "Tor Arin",
    ]);
    expect(
      matcher.findBestMatch(expected, [
        file("Neon Loom - Eloise Nunez & Tor Arin.flac"),
      ]),
    ).not.toBeNull();
    expect(
      matcher.findBestMatch(expected, [file("Eloise Nunez - Neon Loom.flac")]),
    ).not.toBeNull();
    expect(
      matcher.findBestMatch(expected, [file("Tor Arin - Neon Loom.flac")]),
    ).toBeNull();
    expect(
      matcher.findBestMatch(expected, [
        file("Eloise Nunez - Neon Loom (feat. Stranger).flac"),
      ]),
    ).toBeNull();
  });

  it("keeps a bounded deduplicated identity-bearing query cascade and does not drop significant title words", () => {
    const expected = track("Luz de Cristál (Original Mix)");
    const cascade = matcher.buildQueryCascade(expected);
    expect(cascade).toHaveLength(3);
    expect(cascade[0]).toContain("Cristál");
    expect(cascade[1]).toBe("Éloïse Núñez Luz de Cristál");
    expect(cascade[2]).toBe("eloise nunez luz de cristal");
    expect(
      matcher
        .buildQueryCascade(track("Blue Thread (Northern Door)", ["Arc"]))
        .every((q) => q.toLowerCase().includes("northern door")),
    ).toBe(true);
    expect(matcher.buildQueryCascade(track("Plain Title", ["Arc"]))).toEqual([
      "Arc Plain Title",
    ]);
  });

  it("requires a nearby artist folder or explicit matching artist/album hierarchy", () => {
    const expected = track("Echo", ["Arc"]);
    expect(
      matcher.findBestMatch(expected, [
        file("Arc/Glass Planet/CD 1/A1 - Echo.flac"),
      ]),
    ).not.toBeNull();
    expect(
      matcher.findBestMatch(expected, [
        file("Arc - Glass Planet/02 Echo.flac"),
      ]),
    ).not.toBeNull();
    expect(
      matcher.findBestMatch(expected, [
        file("Arc/Unrelated Collection/02 Echo.flac"),
      ]),
    ).toBeNull();
  });

  it("ranks a large synthetic batch without altering rows or ties", () => {
    const expected = track("Luz de Cristál");
    const unrelated = Array.from({ length: 1000 }, (_, index) =>
      file(
        `Unknown Creator ${index} - Unrelated Label.flac`,
        `synthetic-${index}`,
      ),
    );
    const folded = file("Eloise Nunez - Luz de Cristal.flac", "folded");
    const native = file("Éloïse Núñez - Luz de Cristál.flac", "native");
    const input = [...unrelated, folded, native];
    const result = matcher.rankSearchResults(expected, input);
    expect(result.slice(0, 2)).toEqual([native, folded]);
    expect(result.slice(2)).toEqual(unrelated);
    expect(input[input.length - 1]).toBe(native);
    expect(matcher.calculateRelevance(expected, file("x".repeat(5000)))).toBe(
      0,
    );
  });

  it("never relaxes format/bitrate constraints and keeps ties stable", () => {
    const expected = track("Luz de Cristál");
    expect(
      matcher.findBestMatch(expected, [
        file("Éloïse Núñez - Luz de Cristál.mp3", "low", 192),
      ]),
    ).toBeNull();
    expect(
      matcher.findBestMatch(expected, [
        file("Éloïse Núñez - Luz de Cristál.txt"),
      ]),
    ).toBeNull();
    const first = file("Éloïse Núñez - Luz de Cristál.flac", "first");
    const second = file("Éloïse Núñez - Luz de Cristál.flac", "second");
    expect(matcher.findBestMatch(expected, [first, second])?.username).toBe(
      "first",
    );
  });
});
