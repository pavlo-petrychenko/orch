/** SQL migrations are embedded as text, so the compiled binary carries them. */
declare module "*.sql" {
  const text: string;
  export default text;
}

/** The Herdr mod and layout (`herdr/`) are embedded as text, so `orch ui install` can
 * copy them from the compiled binary. */
declare module "@herdr/*" {
  const text: string;
  export default text;
}
