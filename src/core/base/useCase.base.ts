import { AppUnit } from "./appUnit.base.ts";

/** One application step: validated input in, a `Result` out. */
export abstract class UseCase<Input, Output> extends AppUnit {
  abstract execute(input: Input): Promise<Output>;
}
