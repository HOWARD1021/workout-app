import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  achievements: [
    {
      id: "volume-900",
      name: "Volume 900",
      nameEn: "Volume 900",
      description: "Lift 900 kg",
      descriptionEn: "Lift 900 kg",
      icon: "dumbbell",
      category: "volume",
      conditionType: "total_volume",
      conditionValue: 900,
    },
    {
      id: "volume-1400",
      name: "Volume 1400",
      nameEn: "Volume 1400",
      description: "Lift 1400 kg",
      descriptionEn: "Lift 1400 kg",
      icon: "dumbbell",
      category: "volume",
      conditionType: "total_volume",
      conditionValue: 1400,
    },
  ],
  workouts: [
    {
      id: "workout-1",
      userId: "user-1",
      templateId: null,
      startedAt: "2026-11-14T10:00:00.000Z",
      deletedAt: null,
    },
    {
      id: "workout-2",
      userId: "user-1",
      templateId: null,
      startedAt: "2026-11-15T10:00:00.000Z",
      deletedAt: null,
    },
    {
      id: "workout-deleted",
      userId: "user-1",
      templateId: null,
      startedAt: "2026-11-16T10:00:00.000Z",
      deletedAt: "2026-11-16T11:00:00.000Z",
    },
    {
      id: "workout-other-user",
      userId: "user-2",
      templateId: null,
      startedAt: "2026-11-16T10:00:00.000Z",
      deletedAt: null,
    },
  ],
  logs: [
    {
      id: "log-1",
      workoutId: "workout-1",
      exerciseId: "bench",
      weight: 80,
      reps: 10,
    },
    {
      id: "log-2",
      workoutId: "workout-2",
      exerciseId: "squat",
      weight: 100,
      reps: 5,
    },
    {
      id: "log-deleted",
      workoutId: "workout-deleted",
      exerciseId: "bench",
      weight: 900,
      reps: 10,
    },
    {
      id: "log-other-user",
      workoutId: "workout-other-user",
      exerciseId: "bench",
      weight: 1000,
      reps: 10,
    },
  ],
  unlocks: [] as Array<{ userId: string; achievementId: string }>,
  metrics: {
    perWorkoutLogQueries: 0,
    totalVolumeQueries: 0,
  },
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => ({ id: "user-1" })),
}));

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: vi.fn(() => ({ env: { DB: {} } })),
}));

vi.mock("drizzle-orm", () => ({
  eq:
    (key: string, value: unknown) =>
    (row: Record<string, unknown>) =>
      row[key] === value,
  isNull:
    (key: string) =>
    (row: Record<string, unknown>) =>
      row[key] === null,
  and:
    (...checks: Array<(row: Record<string, unknown>) => boolean>) =>
    (row: Record<string, unknown>) =>
      checks.every((check) => check(row)),
  sql: (...parts: unknown[]) => ({ parts }),
}));

vi.mock("@/lib/db", () => {
  type Row = Record<string, unknown>;
  type Predicate = (row: Row) => boolean;

  const tables = {
    achievements: {
      id: "id",
      category: "category",
      conditionType: "conditionType",
      conditionValue: "conditionValue",
    },
    userAchievements: {
      userId: "userId",
      achievementId: "achievementId",
    },
    workouts: {
      id: "id",
      userId: "userId",
      templateId: "templateId",
      startedAt: "startedAt",
      deletedAt: "deletedAt",
    },
    workoutLogs: {
      id: "id",
      workoutId: "workoutId",
      exerciseId: "exerciseId",
      weight: "weight",
      reps: "reps",
    },
    exercises: {
      id: "id",
      muscleGroup: "muscleGroup",
    },
  };

  class Query {
    private joinedTables: unknown[] = [];
    private predicate: Predicate = () => true;

    constructor(
      private readonly table: unknown,
      private readonly selection?: Record<string, unknown>,
      private readonly distinct = false
    ) {}

    innerJoin(table: unknown) {
      this.joinedTables.push(table);
      return this;
    }

    where(predicate: Predicate) {
      this.predicate = predicate;
      return this;
    }

    groupBy() {
      return Promise.resolve(this.rows());
    }

    then<TResult1 = unknown[], TResult2 = never>(
      onfulfilled?:
        | ((value: unknown[]) => TResult1 | PromiseLike<TResult1>)
        | null,
      onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      return Promise.resolve(this.rows()).then(onfulfilled, onrejected);
    }

    private rows(): Row[] {
      if (this.table === tables.achievements) {
        return state.achievements;
      }

      if (this.table === tables.userAchievements) {
        return state.unlocks.filter(this.predicate);
      }

      if (this.table === tables.workouts) {
        return state.workouts.filter(this.predicate);
      }

      if (this.table !== tables.workoutLogs) {
        return [];
      }

      if (this.joinedTables.includes(tables.workouts)) {
        const scopedWorkoutIds = new Set(
          state.workouts.filter(this.predicate).map((workout) => workout.id)
        );
        const scopedLogs = state.logs.filter((log) =>
          scopedWorkoutIds.has(log.workoutId)
        );

        if (this.selection?.totalVolume) {
          state.metrics.totalVolumeQueries++;
          return [
            {
              totalVolume: scopedLogs.reduce(
                (total, log) =>
                  total + Number(log.weight ?? 0) * Number(log.reps ?? 0),
                0
              ),
            },
          ];
        }

        if (this.selection?.maxWeight) {
          const maxByExercise = new Map<string, number>();
          for (const log of scopedLogs) {
            maxByExercise.set(
              log.exerciseId,
              Math.max(
                maxByExercise.get(log.exerciseId) ?? 0,
                Number(log.weight ?? 0)
              )
            );
          }
          return Array.from(maxByExercise, ([exerciseId, maxWeight]) => ({
            exerciseId,
            maxWeight,
          }));
        }

        return Array.from(
          new Set(scopedLogs.map((log) => log.exerciseId))
        ).map((exerciseId) => ({
          muscleGroup: exerciseId === "bench" ? "Chest" : "Legs",
        }));
      }

      state.metrics.perWorkoutLogQueries++;
      return state.logs.filter(this.predicate);
    }
  }

  const db = {
    select: vi.fn(
      (selection?: Record<string, unknown>) =>
        ({
          from: (table: unknown) => new Query(table, selection),
        }) as const
    ),
    selectDistinct: vi.fn(
      (selection: Record<string, unknown>) =>
        ({
          from: (table: unknown) => new Query(table, selection, true),
        }) as const
    ),
    insert: vi.fn(() => ({
      values: vi.fn(async (unlock: { userId: string; achievementId: string }) => {
        state.unlocks.push(unlock);
      }),
    })),
  };

  return {
    getDb: () => db,
    ...tables,
  };
});

describe("achievements API", () => {
  beforeEach(() => {
    state.unlocks = [];
    state.metrics.perWorkoutLogQueries = 0;
    state.metrics.totalVolumeQueries = 0;
  });

  it("uses one user-scoped aggregate for total volume instead of reading logs per workout", async () => {
    const { POST } = await import("@/app/api/achievements/route");

    const response = await POST(
      new Request("https://example.com/api/achievements", { method: "POST" })
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      newUnlocks: [{ id: "volume-900" }],
    });
    expect(state.metrics.totalVolumeQueries).toBe(1);
    expect(state.metrics.perWorkoutLogQueries).toBe(0);
  });
});
