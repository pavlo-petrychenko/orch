import type { ZodType } from "zod";

import type {
  CALLER_SCOPES,
  ERROR_CODES,
  SURFACES,
} from "@/core/constants/protocol.constants.ts";
import type { JsonValue } from "@/core/types/json.typedefs.ts";
import type { Result } from "@/core/types/result.typedefs.ts";

import type { UseCaseConstructor } from "./constructor.typedefs.ts";

export type CallerScope = (typeof CALLER_SCOPES)[number];
export type Surface = (typeof SURFACES)[number];
export type ErrorCode = (typeof ERROR_CODES)[number];

/** What a use case returns instead of throwing; the transport maps `code` to its own
 * error vocabulary (an exit code, a JSON-RPC code, an MCP `isError`). */
export type OperationError = {
  readonly code: ErrorCode;
  readonly message: string;
};

export type ArgsError = { readonly message: string };

/** A flag a command accepts. `takesValue` says whether the next token belongs to it. */
export interface CliFlag {
  readonly name: string;
  readonly takesValue: boolean;
}

/** How an operation appears as a CLI command: its token path, how its arguments map
 * to the input, and how its output prints. */
export interface CliBinding<Input, Output> {
  readonly path: readonly string[];
  /** Other command names for the same operation: a session whose tools it has not got
   * is told one by name in typed text, and that name need not be the shorter one. */
  readonly aliases?: readonly (readonly string[])[];
  /** Set for a command that blocks on purpose: it gets the long call timeout. */
  readonly longRunning?: true;
  readonly usage: string;
  /** Every flag the command reads; any other flag is refused before `mapArgs` runs. */
  readonly flags: readonly CliFlag[];
  readonly hidden: boolean;
  readonly mapArgs: (tokens: readonly string[]) => Result<Input, ArgsError>;
  readonly render: (output: Output) => readonly string[];
}

/** How an operation appears as an MCP tool. */
export interface McpBinding {
  readonly toolName: string;
  readonly description: string;
  /** Set for a tool that blocks on purpose (waiting for a person): the MCP server gives
   * its call the long timeout instead of the ordinary one. */
  readonly longRunning?: true;
}

/** The single declaration `@Operation` attaches to a class. `cli` is set exactly
 * when `surfaces` has `cli`, and `mcp` exactly when it has `mcp`. */
export interface OperationParams<Input, Output> {
  readonly name: string;
  readonly summary: string;
  readonly surfaces: readonly Surface[];
  readonly scopes: readonly CallerScope[];
  readonly input: ZodType<Input>;
  readonly output: ZodType<Output>;
  readonly Handler: UseCaseConstructor<Input, Result<Output, OperationError>>;
  readonly cli: CliBinding<Input, Output> | null;
  readonly mcp: McpBinding | null;
}

/** `CliBinding` with the types erased through the operation's own schemas. */
export interface CliDescriptor {
  readonly path: readonly string[];
  readonly aliases: readonly (readonly string[])[];
  readonly longRunning: boolean;
  readonly usage: string;
  readonly flags: readonly CliFlag[];
  readonly hidden: boolean;
  readonly parseArgs: (tokens: readonly string[]) => Result<JsonValue, ArgsError>;
  readonly render: (output: JsonValue) => Result<readonly string[], string>;
}

/** The static, context-free view of an operation: enough to list it, route to it and
 * describe it, without constructing its use case. */
export interface OperationDescriptor {
  readonly name: string;
  readonly summary: string;
  readonly surfaces: readonly Surface[];
  readonly scopes: readonly CallerScope[];
  readonly input: ZodType;
  readonly output: ZodType;
  readonly cli: CliDescriptor | null;
  readonly mcp: McpBinding | null;
}
