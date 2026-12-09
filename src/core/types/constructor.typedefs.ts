import type { AppContext } from "./context.typedefs.ts";

export interface UseCaseConstructor<Input, Output> {
  new (ctx: AppContext): { execute(input: Input): Promise<Output> };
}

export interface ServiceConstructor<T> {
  new (ctx: AppContext): T;
}

export interface RepositoryConstructor<T> {
  new (ctx: AppContext): T;
}

export interface ProjectionConstructor<T> {
  new (ctx: AppContext): T;
}
