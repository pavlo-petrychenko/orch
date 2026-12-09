import {
  GIF_SIGNATURE,
  JPEG_SIGNATURE,
  PNG_SIGNATURE,
  WEBP_MARK,
  WEBP_RIFF,
} from "@/modules/images/constants/images.constants.ts";

export type ImageType = {
  readonly extension: "png" | "jpg" | "gif" | "webp";
  readonly mimeType: string;
};

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function asciiAt(bytes: Uint8Array, from: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(from, from + length));
}

/** What an image is, from its first bytes: a file's name or an agent's word for it is
 * never trusted, so a script dressed up as a PNG is refused. SVG is left out on
 * purpose: it can carry script, and the UI would show it. */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  if (startsWith(bytes, PNG_SIGNATURE))
    return { extension: "png", mimeType: "image/png" };
  if (startsWith(bytes, JPEG_SIGNATURE))
    return { extension: "jpg", mimeType: "image/jpeg" };
  if (asciiAt(bytes, 0, GIF_SIGNATURE.length) === GIF_SIGNATURE) {
    return { extension: "gif", mimeType: "image/gif" };
  }
  if (
    asciiAt(bytes, 0, WEBP_RIFF.length) === WEBP_RIFF &&
    asciiAt(bytes, 8, WEBP_MARK.length) === WEBP_MARK
  ) {
    return { extension: "webp", mimeType: "image/webp" };
  }
  return null;
}
