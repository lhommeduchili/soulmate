import { FormatInfo } from "../../../shared/types";

export function formatSampleRateKhz(sampleRate: number): string {
  return (sampleRate / 1000).toFixed(sampleRate % 1000 === 0 ? 0 : 1);
}

export function formatAudioSpecBadge(formatInfo: FormatInfo): string {
  if (formatInfo.format === "FLAC") {
    return `[${formatInfo.bitDepth || 16}-BIT / ${formatSampleRateKhz(formatInfo.sampleRate)}kHz]`;
  }
  if (formatInfo.isVbr) {
    return `[VBR ~${formatInfo.bitrate}K]`;
  }
  return `[${formatInfo.bitrate} KBPS]`;
}

export function formatAudioSpecTitle(formatInfo: FormatInfo): string {
  if (formatInfo.format === "FLAC") {
    return `${formatInfo.bitDepth}-bit / ${formatSampleRateKhz(formatInfo.sampleRate)}kHz FLAC`;
  }
  return `${formatInfo.bitrate} kbps MP3`;
}

export function formatCamelotBadge(formatInfo: FormatInfo): string {
  if (formatInfo.camelotKey && formatInfo.bpm) {
    return `[${formatInfo.camelotKey} / ${formatInfo.bpm} BPM]`;
  }
  if (formatInfo.camelotKey) {
    return `[${formatInfo.camelotKey}]`;
  }
  return `[${formatInfo.bpm} BPM]`;
}
