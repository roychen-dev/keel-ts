import { expect, it, vi } from "vitest";
import { DeterministicIdGenerator, FakeClock, MemoryTraceSink } from "../../src/foundation/index.js";
import { runTask } from "../../src/features/sample-workflow/index.js";

function setup(execute = vi.fn<() => void>()) {
  return { clock: new FakeClock(), ids: new DeterministicIdGenerator(), trace: new MemoryTraceSink(), execute };
}

it("trims titles and executes once under one operation ID", () => {
  const deps = setup();
  const result = runTask({ title: "  Review  " }, deps);
  expect(result).toMatchObject({ ok: true, value: {
    opId: "op-0001", snapshot: { id: "task-0001", title: "Review", state: "completed" }
  } });
  expect(deps.execute).toHaveBeenCalledTimes(1);
  expect(deps.trace.events().map(e => [e.opId, e.decision])).toEqual([
    ["op-0001", "pending"], ["op-0001", "running"], ["op-0001", "completed"]
  ]);
});

it.each([
  ["", "Review", "VALIDATION_EMPTY_ID"],
  ["task", " ", "VALIDATION_EMPTY_TITLE"],
  ["task", "x".repeat(121), "VALIDATION_TITLE_TOO_LONG"]
])("rejects invalid input before execution (%s, %s)", (id, title, code) => {
  const deps = setup();
  expect(runTask({ id, title }, deps)).toMatchObject({ ok: false, error: { code, category: "user" } });
  expect(deps.execute).not.toHaveBeenCalled();
  expect(deps.trace.events()).toMatchObject([{ outcome: "rejected" }]);
});

it("records a failure even if the executor throws an empty error", () => {
  const deps = setup();
  deps.execute.mockImplementation(() => { throw new Error(); });
  expect(runTask({ title: "Review" }, deps)).toMatchObject({
    ok: true, value: { snapshot: { state: "failed", failureReason: "Execution failed" } }
  });
  expect(deps.trace.events().at(-1)?.outcome).toBe("error");
});
