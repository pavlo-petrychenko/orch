import type { AbsPath } from "@/core/types/paths.typedefs.ts";

import { RpcClientAdapter } from "./rpcClient.adapter.ts";
import { RpcServerAdapter } from "./rpcServer.adapter.ts";
import type { RpcHandlers, RpcSocket } from "./rpcSocket.typedefs.ts";

/** The real `RpcSocket`: the server and client halves behind one port. */
export class RpcSocketAdapter implements RpcSocket {
  private readonly server = new RpcServerAdapter();
  private readonly client = new RpcClientAdapter();

  serve(socketPath: AbsPath, handlers: RpcHandlers): ReturnType<RpcSocket["serve"]> {
    return this.server.serve(socketPath, handlers);
  }

  connect(socketPath: AbsPath, timeoutMs: number): ReturnType<RpcSocket["connect"]> {
    return this.client.connect(socketPath, timeoutMs);
  }
}
