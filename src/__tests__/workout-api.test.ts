import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: vi.fn(() => ({ env: { DB: {} } })),
}));

vi.mock("drizzle-orm", () => ({
  eq: (column: unknown, value: unknown) => ({
    operator: "eq",
    column,
    value,
  }),
  isNull: (column: unknown) => ({ operator: "isNull", column }),
  desc: (column: unknown) => ({ operator: "desc", column }),
  and: (...conditions: unknown[]) => ({ operator: "and", conditions }),
  inArray: (column: unknown, values: unknown[]) => ({
    operator: "inArray",
    column,
    values,
  }),
}));

const tables = {
  exercises: "exercises",
  workoutTemplates: "workout_templates",
  workouts: "workouts",
  workoutLogs: "workout_logs",
};

const workoutRow = {
  id: "submission-1",
  userId: "user-1",
  startedAt: "2026-07-26T10:00:00.000Z",
  endedAt: "2026-07-26T11:00:00.000Z",
  templateId: null,
  note: null,
};

vi.mock("@/lib/db", () => {
  type MockColumn = { table: string };
  type MockCondition = {
    operator?: string;
    value?: unknown;
    values?: unknown[];
  };
  type MockLogRow = Record<string, unknown> & { workoutId: string };

  const state = {
    workoutRows: [] as unknown[],
    logRows: [] as MockLogRow[],
    logBatches: [] as string[][],
    findWorkoutResults: [] as unknown[][],
    exerciseRows: [] as unknown[],
  };
  const batch = vi.fn(async (queries: unknown[]) =>
    queries.map(() => ({ success: true }))
  );

  const projectRow = (
    selection: Record<string, unknown> | undefined,
    row: Record<string, unknown>
  ): Record<string, unknown> => {
    if (!selection) return row;
    return Object.fromEntries(
      Object.entries(selection).map(([key, value]) => {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          return [
            key,
            projectRow(
              value as Record<string, unknown>,
              (row[key] ?? {}) as Record<string, unknown>
            ),
          ];
        }
        return [key, row[key]];
      })
    );
  };

  const select = vi.fn((selection?: Record<string, unknown>) => ({
    from(table: MockColumn) {
      const tableName = table.table;
      const chain = {
        leftJoin: () => chain,
        where: (condition?: MockCondition) => {
          if (tableName === tables.workoutLogs) {
            const candidateIds =
              condition?.operator === "inArray"
                ? condition.values ?? []
                : condition?.operator === "eq"
                  ? [condition.value]
                  : [];
            const ids = candidateIds.filter(
              (value): value is string => typeof value === "string"
            );
            state.logBatches.push(ids);
            const idSet = new Set(ids);
            return Promise.resolve(
              state.logRows
                .filter((row) => idSet.has(row.workoutId))
                .map((row) => projectRow(selection, row))
            );
          }

          if (tableName === tables.exercises) {
            return Promise.resolve(
              selection?.id === "exercises.id"
                ? state.exerciseRows
                : [{ id: "exercise-1" }]
            );
          }

          if (tableName === tables.workoutTemplates) {
            return Promise.resolve([]);
          }

          return chain;
        },
        orderBy: async () => state.workoutRows,
        limit: async () => state.findWorkoutResults.shift() ?? [],
      };
      return chain;
    },
  }));

  const db = {
    select,
    insert: vi.fn((table: { table?: string } | string) => ({
      values: vi.fn((values: unknown) => ({
        table: typeof table === "string" ? table : table.table,
        values,
      })),
    })),
    batch,
  };

  return {
    getDb: () => db,
    __mockState: state,
    exercises: {
      table: tables.exercises,
      id: "exercises.id",
      muscleGroup: "exercises.muscle_group",
    },
    workoutTemplates: {
      table: tables.workoutTemplates,
      id: "workout_templates.id",
    },
    workouts: {
      table: tables.workouts,
      id: "workouts.id",
      userId: "workouts.user_id",
      deletedAt: "workouts.deleted_at",
      startedAt: "workouts.started_at",
    },
    workoutLogs: {
      table: tables.workoutLogs,
      id: "workout_logs.id",
      workoutId: "workout_logs.workout_id",
      exerciseId: "workout_logs.exercise_id",
      weight: "workout_logs.weight",
      reps: "workout_logs.reps",
    },
    workoutSaveEvents: "workout_save_events",
  };
});

async function getMockState() {
  const dbModule = await import("@/lib/db");
  return (
    dbModule as typeof dbModule & {
      __mockState: {
        workoutRows: unknown[];
        logRows: Array<Record<string, unknown> & { workoutId: string }>;
        logBatches: string[][];
        findWorkoutResults: unknown[][];
        exerciseRows: unknown[];
      };
    }
  ).__mockState;
}

async function getBatchMock() {
  const dbModule = await import("@/lib/db");
  return dbModule.getDb({} as D1Database)
    .batch as unknown as ReturnType<typeof vi.fn>;
}

function makeWorkout(index: number) {
  return {
    id: `workout-${index}`,
    userId: "user-1",
    startedAt: `2026-07-${String((index % 28) + 1).padStart(2, "0")}T10:00:00.000Z`,
    endedAt: `2026-07-${String((index % 28) + 1).padStart(2, "0")}T11:00:00.000Z`,
    templateId: null,
    note: null,
  };
}

describe("workouts API", () => {
  beforeEach(async () => {
    const state = await getMockState();
    state.workoutRows = [];
    state.logRows = [];
    state.logBatches = [];
    state.findWorkoutResults = [];
    state.exerciseRows = [{ id: "exercise-1" }];
    (await getBatchMock()).mockClear();
  });

  it("keeps multi-row log inserts below the D1 parameter limit", async () => {
    const state = await getMockState();
    state.findWorkoutResults = [[], [workoutRow]];
    const { POST } = await import("@/app/api/workouts/route");
    const batch = await getBatchMock();

    const response = await POST(
      new Request("https://example.com/api/workouts", {
        method: "POST",
        body: JSON.stringify({
          id: "submission-1",
          started_at: workoutRow.startedAt,
          ended_at: workoutRow.endedAt,
          logs: Array.from({ length: 15 }, (_, index) => ({
            exercise_id: "exercise-1",
            set_order: index + 1,
            weight: 50,
            reps: 8,
          })),
        }),
      })
    );

    expect(response.status).toBe(200);
    expect(batch).toHaveBeenCalledTimes(2);
    expect(batch.mock.calls[0][0]).toHaveLength(3);
    expect(batch.mock.calls[0][0]).toEqual([
      expect.objectContaining({ table: tables.workouts }),
      expect.objectContaining({
        table: tables.workoutLogs,
        values: expect.arrayContaining([expect.any(Object)]),
      }),
      expect.objectContaining({
        table: tables.workoutLogs,
        values: [expect.any(Object)],
      }),
    ]);
    expect(
      (batch.mock.calls[0][0][1] as { values: unknown[] }).values
    ).toHaveLength(14);
    await expect(response.json()).resolves.toEqual({
      ...workoutRow,
      skippedLogs: 0,
    });
  });

  it("returns workout logs under the original response shape", async () => {
    const state = await getMockState();
    const firstWorkout = makeWorkout(1);
    const secondWorkout = makeWorkout(2);
    state.workoutRows = [firstWorkout, secondWorkout];
    state.logRows = [
      {
        workoutId: firstWorkout.id,
        id: "log-1",
        weight: 50,
        reps: 8,
        exerciseId: "exercise-1",
        exercise: { muscleGroup: "Chest" },
      },
      {
        workoutId: secondWorkout.id,
        id: "log-2",
        weight: 70,
        reps: 5,
        exerciseId: "exercise-2",
        exercise: { muscleGroup: "Back" },
      },
    ];

    const { GET } = await import("@/app/api/workouts/route");
    const response = await GET(
      new Request("https://example.com/api/workouts")
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual([
      {
        ...firstWorkout,
        workout_logs: [
          {
            id: "log-1",
            weight: 50,
            reps: 8,
            exerciseId: "exercise-1",
            exercise: { muscleGroup: "Chest" },
          },
        ],
      },
      {
        ...secondWorkout,
        workout_logs: [
          {
            id: "log-2",
            weight: 70,
            reps: 5,
            exerciseId: "exercise-2",
            exercise: { muscleGroup: "Back" },
          },
        ],
      },
    ]);
    expect(state.logBatches).toEqual([
      [firstWorkout.id, secondWorkout.id],
    ]);
  });

  it("loads workout logs in batches of at most 90 workout IDs", async () => {
    const state = await getMockState();
    const workoutRows = Array.from({ length: 181 }, (_, index) =>
      makeWorkout(index)
    );
    state.workoutRows = workoutRows;
    state.logRows = workoutRows.map((workout, index) => ({
      workoutId: workout.id,
      id: `log-${index}`,
      weight: index,
      reps: 10,
      exerciseId: "exercise-1",
      exercise: { muscleGroup: "Chest" },
    }));

    const { GET } = await import("@/app/api/workouts/route");
    const response = await GET(
      new Request("https://example.com/api/workouts")
    );
    const body = (await response.json()) as Array<{
      id: string;
      workout_logs: Array<Record<string, unknown>>;
    }>;

    expect(response.status).toBe(200);
    expect(state.logBatches.map((batch) => batch.length)).toEqual([
      90, 90, 1,
    ]);
    expect(state.logBatches.flat()).toEqual(
      workoutRows.map((workout) => workout.id)
    );
    expect(body).toHaveLength(181);
    expect(body[0].workout_logs).toEqual([
      {
        id: "log-0",
        weight: 0,
        reps: 10,
        exerciseId: "exercise-1",
        exercise: { muscleGroup: "Chest" },
      },
    ]);
    expect(body[90].workout_logs).toEqual([
      {
        id: "log-90",
        weight: 90,
        reps: 10,
        exerciseId: "exercise-1",
        exercise: { muscleGroup: "Chest" },
      },
    ]);
  });
});
