import { act, fireEvent, render, screen } from "@testing-library/react";
import { createElement, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkoutProvider, useWorkout } from "@/contexts/WorkoutContext";
import * as api from "@/lib/api";

const state = vi.hoisted(() => ({
  userId: "user-1" as string | null,
  template: null as Record<string, unknown> | null,
  rows: [] as Array<Record<string, unknown>>,
  statements: [] as Array<{
    table: string;
    values: Record<string, unknown>;
    where: unknown[];
  }>,
  templates: [] as Array<Record<string, unknown>>,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () =>
    state.userId ? { id: state.userId } : null,
}));

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({ env: { DB: {} } }),
}));

vi.mock("drizzle-orm", () => ({
  eq: (key: string, value: unknown) => ({ key, value }),
  and: (...conditions: unknown[]) => conditions,
  or: (...conditions: unknown[]) => conditions,
  isNull: (key: string) => ({ key, value: null }),
}));

vi.mock("@/lib/db", () => {
  const workoutTemplates = {
    table: "workoutTemplates",
    id: "id",
    userId: "userId",
  };
  const workoutTemplateExercises = {
    table: "workoutTemplateExercises",
    id: "id",
    templateId: "templateId",
    exerciseId: "exerciseId",
    orderIndex: "orderIndex",
  };
  const exercises = { table: "exercises" };

  return {
    workoutTemplates,
    workoutTemplateExercises,
    exercises,
    getDb: () => ({
      select: () => ({
        from: (table: { table: string }) => ({
          where: (...where: unknown[]) => {
            if (table === workoutTemplates) {
              const conditions = where.flat(Infinity) as Array<{
                key?: string;
                value?: unknown;
              }>;
              const matchesTemplate =
                state.template !== null &&
                conditions.every((condition) =>
                  condition.key
                    ? state.template?.[condition.key] === condition.value
                    : true
                );
              return {
                limit: async () => (matchesTemplate ? [state.template] : []),
              };
            }

            return Promise.resolve(state.rows);
          },
        }),
      }),
      update: (table: { table: string }) => ({
        set: (values: Record<string, unknown>) => ({
          where: async (...where: unknown[]) => {
            state.statements.push({ table: table.table, values, where });
            return { success: true };
          },
        }),
      }),
      batch: async (statements: Array<Promise<unknown>>) =>
        Promise.all(statements),
    }),
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/log",
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/hooks/usePreviousExerciseData", () => ({
  usePreviousExerciseData: () => ({
    getPrevious: () => "--",
    fetchForExercise: vi.fn(),
  }),
}));

vi.mock("@/hooks/useWorkoutTemplates", () => ({
  useWorkoutTemplates: () => ({
    templates: state.templates,
    updateTemplateUsage: vi.fn(),
  }),
}));

function reorderRequest(body: unknown) {
  return new Request("https://example.com/api/templates/template-1", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

function updatedRowId(where: unknown[]) {
  const conditions = where.flat(Infinity) as Array<{
    key?: string;
    value?: unknown;
  }>;
  return conditions.find((condition) => condition.key === "id")?.value;
}

describe("template exercise reorder API", () => {
  beforeEach(() => {
    state.userId = "user-1";
    state.template = { id: "template-1", userId: "user-1" };
    state.rows = [
      { id: "row-a", exerciseId: "exercise-a", orderIndex: 0 },
      { id: "row-b", exerciseId: "exercise-b", orderIndex: 1 },
    ];
    state.statements = [];
  });

  it("rejects unauthenticated writes", async () => {
    state.userId = null;
    const { PATCH } = await import("@/app/api/templates/[id]/route");

    const response = await PATCH(
      reorderRequest({ exercise_order: ["exercise-b", "exercise-a"] }),
      { params: Promise.resolve({ id: "template-1" }) }
    );

    expect(response.status).toBe(401);
    expect(state.statements).toEqual([]);
  });

  it.each(["foreign", "public"])(
    "rejects a %s template without changing exercise order",
    async visibility => {
      state.template = {
        id: "template-1",
        userId: visibility === "foreign" ? "user-2" : null,
      };
      const { PATCH } = await import("@/app/api/templates/[id]/route");

      const response = await PATCH(
        reorderRequest({ exercise_order: ["exercise-b", "exercise-a"] }),
        { params: Promise.resolve({ id: "template-1" }) }
      );

      expect(response.status).toBe(404);
      expect(state.statements).toEqual([]);
    }
  );

  it("updates orderIndex only for the owner's template", async () => {
    const { PATCH } = await import("@/app/api/templates/[id]/route");

    const response = await PATCH(
      reorderRequest({ exercise_order: ["exercise-b", "exercise-a"] }),
      { params: Promise.resolve({ id: "template-1" }) }
    );

    expect(response.status).toBe(200);
    expect(
      state.statements.map(({ table, values, where }) => ({
        table,
        values,
        rowId: updatedRowId(where),
      }))
    ).toEqual([
      {
        table: "workoutTemplateExercises",
        values: { orderIndex: 0 },
        rowId: "row-b",
      },
      {
        table: "workoutTemplateExercises",
        values: { orderIndex: 1 },
        rowId: "row-a",
      },
    ]);
  });

  it("ignores extra workout exercises and reorders template members in place", async () => {
    state.rows = [
      { id: "row-a", exerciseId: "exercise-a", orderIndex: 0 },
      { id: "row-b", exerciseId: "exercise-b", orderIndex: 1 },
      { id: "row-c", exerciseId: "exercise-c", orderIndex: 2 },
    ];
    const { PATCH } = await import("@/app/api/templates/[id]/route");

    const response = await PATCH(
      reorderRequest({
        exercise_order: ["exercise-c", "added-exercise", "exercise-a"],
      }),
      { params: Promise.resolve({ id: "template-1" }) }
    );

    expect(response.status).toBe(200);
    expect(
      state.statements.map(({ values, where }) => ({
        rowId: updatedRowId(where),
        orderIndex: values.orderIndex,
      }))
    ).toEqual([
      { rowId: "row-c", orderIndex: 0 },
      { rowId: "row-b", orderIndex: 1 },
      { rowId: "row-a", orderIndex: 2 },
    ]);
  });

  it("silently skips write-back when exercise_order contains duplicates", async () => {
    state.rows = [
      { id: "row-a-1", exerciseId: "exercise-a", orderIndex: 0 },
      { id: "row-b", exerciseId: "exercise-b", orderIndex: 1 },
      { id: "row-a-2", exerciseId: "exercise-a", orderIndex: 2 },
    ];
    const { PATCH } = await import("@/app/api/templates/[id]/route");

    const response = await PATCH(
      reorderRequest({
        exercise_order: [
          "exercise-a",
          "exercise-a",
          "added-exercise",
          "exercise-b",
        ],
      }),
      { params: Promise.resolve({ id: "template-1" }) }
    );

    expect(response.status).toBe(200);
    expect(state.statements).toEqual([]);
  });

  it.each([
    { exercise_order: "exercise-b" },
    { exercise_order: [1] },
    { exercise_order: ["unknown"] },
    { exercise_order: [] },
  ])("rejects an invalid exercise_order %j", async body => {
    const { PATCH } = await import("@/app/api/templates/[id]/route");

    const response = await PATCH(reorderRequest(body), {
      params: Promise.resolve({ id: "template-1" }),
    });

    expect(response.status).toBe(400);
    expect(state.statements).toEqual([]);
  });

  it("preserves existing PATCH fields and behavior", async () => {
    state.template = null;
    const { PATCH } = await import("@/app/api/templates/[id]/route");

    const response = await PATCH(reorderRequest({ use_count: 7 }), {
      params: Promise.resolve({ id: "template-1" }),
    });

    expect(response.status).toBe(200);
    expect(state.statements).toHaveLength(1);
    expect(state.statements[0]).toMatchObject({
      table: "workoutTemplates",
      values: { useCount: 7 },
    });
  });
});

function ReorderProbe() {
  const { exerciseBlocks, reorderBlocks } = useWorkout();

  return createElement(
    "div",
    null,
    createElement(
      "span",
      { "data-testid": "order" },
      exerciseBlocks.map(block => block.exercise.id).join(",")
    ),
    createElement(
      "button",
      { onClick: () => reorderBlocks("block-a", "block-b") },
      "reorder"
    )
  );
}

function storedBlock(id: string, exerciseId: string) {
  return {
    id,
    exercise: {
      id: exerciseId,
      name: exerciseId,
      nameZh: null,
      type: "Strength",
      muscleGroup: "Chest",
      imageUrl: null,
      gifUrl: null,
      isCustom: false,
      createdAt: null,
      deletedAt: null,
    },
    sets: [],
  };
}

describe("workout template reorder write-back", () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    state.templates = [
      { id: "template-1", name: "Chest", userId: "user-1" },
    ];
    storage.clear();
    storage.set(
      "workout-active-session:user-1",
      JSON.stringify({
        exerciseBlocks: [
          storedBlock("block-a", "exercise-a"),
          storedBlock("block-b", "exercise-b"),
        ],
        startTimeISO: "2026-11-16T00:00:00.000Z",
        templateId: "template-1",
      })
    );
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    vi.spyOn(api.exercisesApi, "list").mockResolvedValue([]);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps the current workout order when template write-back fails", async () => {
    const update = vi
      .spyOn(api.templatesApi, "update")
      .mockRejectedValue(new Error("write failed"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      createElement(
        WorkoutProvider,
        { userId: "user-1" } as ComponentProps<typeof WorkoutProvider>,
        createElement(ReorderProbe)
      )
    );
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("button", { name: "reorder" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(update).toHaveBeenCalledWith("template-1", {
      exercise_order: ["exercise-b", "exercise-a"],
    });
    expect(screen.getByTestId("order")).toHaveTextContent(
      "exercise-b,exercise-a"
    );
  });

  it("serializes rapid reorders so the latest visible order is written last", async () => {
    let resolveFirst!: (value: unknown) => void;
    const firstWrite = new Promise<unknown>((resolve) => {
      resolveFirst = resolve;
    });
    const update = vi
      .spyOn(api.templatesApi, "update")
      .mockImplementationOnce(() => firstWrite)
      .mockResolvedValue(undefined);

    render(
      createElement(
        WorkoutProvider,
        { userId: "user-1" } as ComponentProps<typeof WorkoutProvider>,
        createElement(ReorderProbe)
      )
    );
    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.click(screen.getByRole("button", { name: "reorder" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("order")).toHaveTextContent(
      "exercise-b,exercise-a"
    );

    fireEvent.click(screen.getByRole("button", { name: "reorder" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(update).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirst(undefined);
      await firstWrite;
      await Promise.resolve();
    });

    expect(update).toHaveBeenCalledTimes(2);
    expect(update).toHaveBeenLastCalledWith("template-1", {
      exercise_order: ["exercise-a", "exercise-b"],
    });
    expect(screen.getByTestId("order")).toHaveTextContent(
      "exercise-a,exercise-b"
    );
  });
});
