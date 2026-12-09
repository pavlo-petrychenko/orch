const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TIME_CHARS = 10;
const RANDOM_CHARS = 16;
const RANDOM_BYTES = 10;
const ULID_PATTERN = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/** A ULID: 48 bits of millisecond time then 80 bits of randomness, Crockford base32,
 * so ids sort by the time they are made. The caller supplies both inputs (a `Clock` and a
 * random source), which keeps this pure. */
export function encodeUlid(timeMs: number, random: Uint8Array): string {
  if (random.length !== RANDOM_BYTES) {
    throw new Error(`a ULID needs ${RANDOM_BYTES} random bytes, got ${random.length}`);
  }
  let time = "";
  let remaining = timeMs;
  for (let index = 0; index < TIME_CHARS; index += 1) {
    time = `${CROCKFORD.charAt(remaining % 32)}${time}`;
    remaining = Math.floor(remaining / 32);
  }
  let bits = 0n;
  for (const byte of random) bits = (bits << 8n) | BigInt(byte);
  let tail = "";
  for (let index = 0; index < RANDOM_CHARS; index += 1) {
    tail = `${CROCKFORD.charAt(Number(bits & 31n))}${tail}`;
    bits >>= 5n;
  }
  return `${time}${tail}`;
}

export function isUlid(candidate: string): boolean {
  return ULID_PATTERN.test(candidate);
}
