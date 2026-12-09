import { AppUnit } from "./appUnit.base.ts";

/** Reads and writes one store. Writes go through the daemon only. */
export abstract class Repository extends AppUnit {}
