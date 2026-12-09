/** An image over this is refused: the store is for diagrams and screenshots. */
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/** A rendered diagram is handed back to the agent only up to this size; a bigger one
 * is stored and named, and the agent is told to look at it another way. */
export const MAX_INLINE_BYTES = 3 * 1024 * 1024;

/** Where compilers write while a render runs, under the images folder. */
export const RENDER_DIRNAME = ".render";

export const MAX_DIAGRAM_SOURCE_CHARS = 20_000;

/** How much of a compiler's complaint the agent is shown. */
export const MAX_COMPILER_ERROR_CHARS = 1500;

export const DIAGRAM_KINDS = ["mermaid", "dot"] as const;

export const DIAGRAM_EXTENSIONS = { mermaid: "mmd", dot: "dot" } as const;

export const MISSING_BINARY_EXIT_CODE = 127;

/** The first bytes of each image type orch stores. */
export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
export const JPEG_SIGNATURE = [0xff, 0xd8, 0xff] as const;
export const GIF_SIGNATURE = "GIF8";
export const WEBP_RIFF = "RIFF";
export const WEBP_MARK = "WEBP";
