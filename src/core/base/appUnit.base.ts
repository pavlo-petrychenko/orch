import type {
  ProjectionConstructor,
  RepositoryConstructor,
  ServiceConstructor,
} from "@/core/types/constructor.typedefs.ts";
import type {
  AppContext,
  SharedKey,
  SharedUnits,
} from "@/core/types/context.typedefs.ts";
import type { Sqlite } from "@/gateways/sqlite/sqlite.typedefs.ts";

import type { Projection } from "./projection.base.ts";
import type { Repository } from "./repository.base.ts";
import type { Service } from "./service.base.ts";

/** A `SharedUnits` over one map: the first `get` for a key makes the value, every
 * later one returns it. */
export function makeSharedUnits(): SharedUnits {
  const instances = new Map<SharedKey<unknown>, { value: unknown }>();
  return {
    get: <T>(key: SharedKey<T>, make: () => T): T => {
      if (!instances.has(key)) instances.set(key, { value: make() });
      const boxed = instances.get(key);
      // SAFETY: the box under `key` was made by `make` of this same key, which returns T.
      return (boxed as { value: T }).value;
    },
  };
}

/** What every unit that receives the `AppContext` shares: the context itself, the
 * pieces of it units read most, and `make*` to build collaborators from the same
 * context. The concrete bases below only name the role. */
export abstract class AppUnit {
  protected readonly ctx: AppContext;
  protected readonly gateways: AppContext["gateways"];

  constructor(ctx: AppContext) {
    this.ctx = ctx;
    this.gateways = ctx.gateways;
  }

  protected get config(): AppContext["config"] {
    return this.ctx.config;
  }

  /** The daemon's one database handle; `openDatabase` memoizes it per path. */
  protected get database(): Sqlite {
    return this.gateways.openDatabase(this.ctx.paths.db);
  }

  protected makeService<T extends Service>(Ctor: ServiceConstructor<T>): T {
    return new Ctor(this.ctx);
  }

  /** The one instance of `Ctor` in this process, built from the first context that
   * asks. A shared service must not read `ctx.caller`: it is the first caller's. */
  protected makeShared<T extends Service>(Ctor: ServiceConstructor<T>): T {
    return this.ctx.shared.get(Ctor, () => new Ctor(this.ctx));
  }

  protected makeRepository<T extends Repository>(Ctor: RepositoryConstructor<T>): T {
    return new Ctor(this.ctx);
  }

  protected makeProjection<T extends Projection>(Ctor: ProjectionConstructor<T>): T {
    return new Ctor(this.ctx);
  }
}
