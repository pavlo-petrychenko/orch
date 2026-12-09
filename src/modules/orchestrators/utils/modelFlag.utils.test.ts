import { expect, test } from "bun:test";

import { isOrchestratorModel, modelOf, withModel } from "./modelFlag.utils.ts";

test("a model replaces the --model of the args in the same place and keeps the rest", () => {
  expect(withModel(["--model", "opus", "--effort", "high"], "fable")).toEqual([
    "--model",
    "fable",
    "--effort",
    "high",
  ]);
  expect(withModel(["--effort", "high", "--model=opus", "--verbose"], "fable")).toEqual([
    "--effort",
    "high",
    "--model",
    "fable",
    "--verbose",
  ]);
});

test("args that name no model get the model at the end; none stays one pair", () => {
  expect(withModel(["--effort", "high"], "opus")).toEqual([
    "--effort",
    "high",
    "--model",
    "opus",
  ]);
  expect(withModel([], "opus")).toEqual(["--model", "opus"]);
  expect(withModel(["--model", "a", "--model", "b"], "fable")).toEqual([
    "--model",
    "fable",
  ]);
});

test("the model of a command line is its last --model, as written, or null", () => {
  expect(modelOf(["--add-dir", "/h", "--model", "opus", "--effort", "high"])).toBe(
    "opus",
  );
  expect(modelOf(["--model=fable"])).toBe("fable");
  expect(modelOf(["--model", "opus", "--model", "fable"])).toBe("fable");
  expect(modelOf(["--effort", "high"])).toBeNull();
  expect(modelOf(["--model"])).toBeNull();
});

test("only the two aliases are models", () => {
  expect(isOrchestratorModel("opus")).toBe(true);
  expect(isOrchestratorModel("fable")).toBe(true);
  expect(isOrchestratorModel("haiku")).toBe(false);
});
