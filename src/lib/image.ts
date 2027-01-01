/** Also set on the storage bucket, in 0004_upload_limit.sql. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export type ImageType = "image/jpeg" | "image/png" | "image/webp";

export class InvalidImageError extends Error {
  constructor(readonly reason: "empty" | "too_large" | "wrong_type") {
    super(`Invalid image: ${reason}`);
    this.name = "InvalidImageError";
  }
}

/** Looks at the first bytes, because a file name can lie. */
function sniff(bytes: Uint8Array): ImageType | null {
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((byte, index) => bytes[offset + index] === byte);

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // "RIFF", four size bytes, then "WEBP"
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return "image/webp";
  }
  return null;
}

/** Returns the real type, or throws InvalidImageError. */
export function checkImage(bytes: Uint8Array): ImageType {
  if (bytes.length === 0) throw new InvalidImageError("empty");
  if (bytes.length > MAX_IMAGE_BYTES) throw new InvalidImageError("too_large");
  const type = sniff(bytes);
  if (!type) throw new InvalidImageError("wrong_type");
  return type;
}
