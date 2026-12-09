import { describe, expect, test } from "bun:test";

import { makeAppContext } from "@/testing/fixtures/appContext.fixture.ts";

import { makeSharedUnits } from "./appUnit.base.ts";
import { Projection } from "./projection.base.ts";
import { Repository } from "./repository.base.ts";
import { Service } from "./service.base.ts";
import { UseCase } from "./useCase.base.ts";

class TestRepository extends Repository {
  kind(): string {
    return "repository";
  }
}

class TestProjection extends Projection {
  kind(): string {
    return "projection";
  }
}

class InnerService extends Service {
  answer(): number {
    return 42;
  }
}

class TestService extends Service {
  private readonly repository = this.makeRepository(TestRepository);
  private readonly projection = this.makeProjection(TestProjection);
  private readonly inner = this.makeService(InnerService);

  kinds(): string {
    return `${this.repository.kind()}+${this.projection.kind()}`;
  }

  innerAnswer(): number {
    return this.inner.answer();
  }
}

class TestUseCase extends UseCase<string, number> {
  private readonly service = this.makeService(TestService);

  async execute(input: string): Promise<number> {
    return this.service.kinds().length + input.length;
  }
}

describe("core/base DI", () => {
  const ctx = makeAppContext();

  test("a use case composes a service via makeService", async () => {
    expect(await new TestUseCase(ctx).execute("test")).toBe(25);
  });

  test("a service composes a repository and a projection via make*", () => {
    expect(new TestService(ctx).kinds()).toBe("repository+projection");
  });

  test("a service composes another service via makeService", () => {
    expect(new TestService(ctx).innerAnswer()).toBe(42);
  });
});

test("the first get makes the value, every later get returns the same one", () => {
  const shared = makeSharedUnits();
  let made = 0;
  const make = () => {
    made += 1;
    return new TestService(makeAppContext());
  };

  const first = shared.get(TestService, make);
  const second = shared.get(TestService, make);

  expect(second).toBe(first);
  expect(made).toBe(1);
  expect(
    shared.get(TestRepository, () => new TestRepository(makeAppContext())),
  ).toBeInstanceOf(TestRepository);
});
