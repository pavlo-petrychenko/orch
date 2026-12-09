import { Operation } from "@/core/decorators/operation.decorator.ts";
import { noArgs } from "@/core/utils/args.utils.ts";
import { formatRunDaemon } from "@/modules/daemon/formatters/runDaemon.formatter.ts";
import {
  RunDaemonInputSchema,
  RunDaemonOutputSchema,
} from "@/modules/daemon/schemas/runDaemon.schema.ts";
import { RunDaemonUseCase } from "@/modules/daemon/useCases/runDaemon.useCase.ts";

@Operation({
  name: "daemon.run",
  summary: "run the daemon in the foreground until it is stopped",
  surfaces: ["cli"],
  scopes: ["person"],
  input: RunDaemonInputSchema,
  output: RunDaemonOutputSchema,
  Handler: RunDaemonUseCase,
  cli: {
    path: ["daemon", "run"],
    usage: "daemon run",
    flags: [],
    hidden: false,
    mapArgs: noArgs,
    render: formatRunDaemon,
  },
  mcp: null,
})
export class RunDaemonOperation {}
