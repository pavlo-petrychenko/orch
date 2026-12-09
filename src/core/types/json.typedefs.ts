export type JsonValue =
  | string
  | number
  | boolean
  | null
  | readonly JsonValue[]
  | JsonRecord;

export type JsonRecord = { readonly [key: string]: JsonValue };
