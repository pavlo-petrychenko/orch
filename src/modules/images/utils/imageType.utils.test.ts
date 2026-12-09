import { expect, test } from "bun:test";

import { sniffImageType } from "./imageType.utils.ts";

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

test.each([
  ["png", [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0], "image/png"],
  ["jpg", [0xff, 0xd8, 0xff, 0xe0], "image/jpeg"],
  ["gif", ascii("GIF89a"), "image/gif"],
  ["webp", [...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WEBPVP8 ")], "image/webp"],
] as const)("%s is told by its first bytes", (extension, bytes, mimeType) => {
  expect(sniffImageType(new Uint8Array(bytes))).toEqual({ extension, mimeType });
});

test("a script, an svg, an empty file and a short one are not images", () => {
  expect(sniffImageType(new TextEncoder().encode("<svg xmlns='x'></svg>"))).toBeNull();
  expect(sniffImageType(new TextEncoder().encode("<?php echo 1;"))).toBeNull();
  expect(sniffImageType(new Uint8Array([]))).toBeNull();
  expect(sniffImageType(new Uint8Array([0x89, 0x50]))).toBeNull();
  expect(
    sniffImageType(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WAVE")])),
  ).toBeNull();
});
