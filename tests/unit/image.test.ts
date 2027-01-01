import { describe, expect, it } from "vitest";
import { checkImage, MAX_IMAGE_BYTES } from "@/lib/image";

const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

describe("image check", () => {
  it("recognises the three allowed types by their bytes", () => {
    expect(checkImage(new Uint8Array(png))).toBe("image/png");
    expect(checkImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(checkImage(Buffer.from("RIFF1234WEBP"))).toBe("image/webp");
  });

  it.each(["<svg></svg>", "GIF89a", "%PDF-1.7", "RIFF1234WAVE"])("refuses %s", (text) => {
    expect(() => checkImage(Buffer.from(text))).toThrow(/wrong_type/);
  });

  it("refuses an empty file", () => {
    expect(() => checkImage(new Uint8Array())).toThrow(/empty/);
  });

  it("accepts exactly 4 MB and refuses one byte more", () => {
    const image = (size: number) => {
      const bytes = new Uint8Array(size);
      bytes.set(png);
      return bytes;
    };
    expect(checkImage(image(MAX_IMAGE_BYTES))).toBe("image/png");
    expect(() => checkImage(image(MAX_IMAGE_BYTES + 1))).toThrow(/too_large/);
  });
});
