import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { createRequire } from "node:module";
import * as api from "@/lib/api";
import * as membershipLib from "@/lib/membership";

type SqliteStatement = {
  all: (...params: unknown[]) => unknown[];
};

type SqliteDatabase = {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
};

const { DatabaseSync } = createRequire(import.meta.url)(
  "node:sqlite"
) as {
  DatabaseSync: new (location: string) => SqliteDatabase;
};

const authState = vi.hoisted(() => ({
  user: { id: "user-1" } as { id: string } | null,
}));

const dbState = vi.hoisted(() => ({
  db: {} as D1Database,
  summaryRow: {
    total_sessions: 4,
    total_volume_kg: 12345.5,
    this_week_workouts: 2,
    this_month_workouts: 3,
    workouts_since_membership: 1,
    last_workout_unix: 1_763_000_000,
  },
  recentDates: ["2026-11-16", "2026-11-15", "2026-11-13"],
}));

const startWorkout = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => authState.user),
}));

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: vi.fn(() => ({ env: { DB: dbState.db } })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/i18n", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
  useI18n: () => ({ locale: "zh-TW" }),
}));

vi.mock("@/contexts/WorkoutContext", () => ({
  useWorkout: () => ({ startWorkout }),
}));

vi.mock("@/components/TemplateSelector", () => ({
  default: () => null,
}));

vi.mock("@/components/UserMenu", () => ({
  default: () => null,
}));

vi.mock("@/components/InactivityReminder", async () => {
  const React = await import("react");
  return {
    default: (props: { daysSinceLastWorkout: number }) =>
      React.createElement("div", {
        "data-testid": "inactivity-reminder",
        "data-days": String(props.daysSinceLastWorkout),
      }),
  };
});

vi.mock("@lottiefiles/dotlottie-react", () => ({
  DotLottieReact: () => null,
}));

vi.mock("@/lib/sfx", () => ({
  playRewardSfx: vi.fn(),
}));

vi.mock("canvas-confetti", () => ({
  default: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

const summaryResult = {
  totalSessions: 4,
  totalVolumeKg: 12345.5,
  thisWeekWorkouts: 2,
  thisMonthWorkouts: 3,
  workoutsSinceMembership: 1,
  lastWorkoutAt: "2026-11-15T10:00:00.000Z",
  recentWorkoutDates: ["2026-11-16", "2026-11-15", "2026-11-13"],
};

const emptyAchievements = { newUnlocks: [] };
const emptyMonthlyRecap = {
  month: "2026-11",
  start: "2026-11-01T00:00:00.000Z",
  end: "2026-12-01T00:00:00.000Z",
  workoutCount: 0,
  exerciseCount: 0,
  totalSets: 0,
  totalReps: 0,
  totalVolume: 0,
  totalDurationMinutes: 0,
  averageDurationMinutes: 0,
  exercises: [],
  muscleGroups: [],
};

const baseWorkoutSummary = {
  exerciseCount: 1,
  totalSets: 3,
  totalVolume: 1000,
  duration: 1800,
  exercises: [],
  muscleGroups: [],
  newPRs: [],
};

function createDbMock() {
  const prepared: Array<{ sql: string; values: unknown[] }> = [];
  const prepare = vi.fn((sql: string) => ({
    bind: vi.fn((...values: unknown[]) => {
      prepared.push({ sql, values });
      return {
        all: vi.fn(async () => ({
          success: true,
          results: sql.includes("DISTINCT strftime")
            ? dbState.recentDates.map((workout_date) => ({ workout_date }))
            : [dbState.summaryRow],
        })),
      };
    }),
  }));

  return {
    db: { prepare } as unknown as D1Database,
    prepared,
    prepare,
  };
}

function createSqliteSummaryDb(sqlite: SqliteDatabase) {
  return {
    prepare: vi.fn((sql: string) => ({
      bind: vi.fn((...values: unknown[]) => ({
        all: vi.fn(async () => ({
          success: true,
          results: sqlite.prepare(sql).all(...values),
        })),
      })),
    })),
  } as unknown as D1Database;
}

function installLocalStorage(values: Record<string, string>) {
  const storage = new Map(Object.entries(values));
  vi.stubGlobal("localStorage", {
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      storage.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      storage.delete(key);
    }),
    clear: vi.fn(() => storage.clear()),
  });
}

describe("workout summary API", () => {
  beforeEach(() => {
    authState.user = { id: "user-1" };
    vi.restoreAllMocks();
  });

  it("returns only aggregate workout data for the requested local ranges", async () => {
    const mock = createDbMock();
    dbState.db = mock.db;

    const { GET } = await import("@/app/api/workouts/summary/route");
    const response = await GET(
      new Request(
        "https://example.com/api/workouts/summary?weekStart=2026-11-16T00%3A00%3A00.000Z&monthStart=2026-11-01T00%3A00%3A00.000Z&recentStart=2025-11-17T00%3A00%3A00.000Z&membershipStart=2025-01-01T00%3A00%3A00.000Z"
      )
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      totalSessions: 4,
      totalVolumeKg: 12345.5,
      thisWeekWorkouts: 2,
      thisMonthWorkouts: 3,
      workoutsSinceMembership: 1,
      lastWorkoutAt: new Date(1_763_000_000_000).toISOString(),
      recentWorkoutDates: dbState.recentDates,
    });

    expect(mock.prepare).toHaveBeenCalledTimes(2);
    expect(mock.prepared[0].values).toEqual([
      "2026-11-16T00:00:00.000Z",
      "2026-11-01T00:00:00.000Z",
      "2025-01-01T00:00:00.000Z",
      "2025-01-01T00:00:00.000Z",
      "user-1",
    ]);
    expect(mock.prepared[1].values).toEqual([
      "user-1",
      "2025-11-17T00:00:00.000Z",
    ]);
    expect(mock.prepared[0].sql).not.toMatch(/select\s+w\.\*/i);
    expect(mock.prepared[0].sql).not.toMatch(/select\s+workout_logs\.\*/i);
    expect(mock.prepared[1].sql).toContain("DISTINCT strftime");
  });

  it("computes the summary with SQLite aggregate and user-isolation semantics", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(`
      CREATE TABLE workouts (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        started_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE TABLE workout_logs (
        id TEXT PRIMARY KEY,
        workout_id TEXT NOT NULL,
        weight REAL,
        reps INTEGER
      );
      INSERT INTO workouts VALUES
        ('w1', 'user-1', '2026-11-16T00:30:00+08:00', NULL),
        ('w2', 'user-1', '2026-11-10T10:00:00.000Z', NULL),
        ('w3', 'user-1', '2026-11-02T10:00:00.000Z', NULL),
        ('w4', 'user-1', '2026-10-31T10:00:00.000Z', NULL),
        ('deleted', 'user-1', '2026-11-14T10:00:00.000Z', '2026-11-15T00:00:00.000Z'),
        ('foreign', 'user-2', '2026-11-15T10:00:00.000Z', NULL);
      INSERT INTO workout_logs VALUES
        ('l1', 'w1', 50, 8),
        ('l2', 'w1', 25, 4),
        ('l3', 'w2', 100, 2),
        ('l4', 'w4', 10, 5),
        ('l5', 'deleted', 1000, 1),
        ('l6', 'foreign', 1000, 1);
    `);
    const mock = createDbMock();
    dbState.db = mock.db;

    try {
      const { GET } = await import("@/app/api/workouts/summary/route");
      await GET(
        new Request(
          "https://example.com/api/workouts/summary?weekStart=2026-11-09T00%3A00%3A00.000Z&monthStart=2026-11-01T00%3A00%3A00.000Z&recentStart=2026-11-01T00%3A00%3A00.000Z&membershipStart=2026-11-01T00%3A00%3A00.000Z"
        )
      );

      const summaryRows = sqlite
        .prepare(mock.prepared[0].sql)
        .all(...mock.prepared[0].values) as Array<Record<string, number>>;
      const recentRows = sqlite
        .prepare(mock.prepared[1].sql)
        .all(...mock.prepared[1].values) as Array<{ workout_date: string }>;

      expect(summaryRows[0]).toMatchObject({
        total_sessions: 4,
        total_volume_kg: 750,
        this_week_workouts: 2,
        this_month_workouts: 3,
        workouts_since_membership: 3,
      });
      expect(recentRows.map((row) => row.workout_date)).toEqual([
        "2026-11-15",
        "2026-11-10",
        "2026-11-02",
      ]);
    } finally {
      sqlite.close();
    }
  });

  it("drops a record from summary counts after it is soft-deleted", async () => {
    const sqlite = new DatabaseSync(":memory:");
    sqlite.exec(`
      CREATE TABLE workouts (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        started_at TEXT NOT NULL,
        deleted_at TEXT
      );
      CREATE TABLE workout_logs (
        id TEXT PRIMARY KEY,
        workout_id TEXT NOT NULL,
        weight REAL,
        reps INTEGER
      );
      INSERT INTO workouts VALUES
        ('w1', 'user-1', '2026-11-16T00:30:00+08:00', NULL),
        ('foreign', 'user-2', '2026-11-16T10:00:00.000Z', NULL);
      INSERT INTO workout_logs VALUES
        ('l1', 'w1', 50, 8),
        ('l2', 'foreign', 1000, 1);
    `);
    dbState.db = createSqliteSummaryDb(sqlite);

    try {
      const { GET } = await import("@/app/api/workouts/summary/route");
      const beforeResponse = await GET(
        new Request(
          "https://example.com/api/workouts/summary?weekStart=2026-11-16T00%3A00%3A00.000Z&monthStart=2026-11-01T00%3A00%3A00.000Z&recentStart=2026-11-01T00%3A00%3A00.000Z"
        )
      );
      await expect(beforeResponse.json()).resolves.toMatchObject({
        totalSessions: 1,
        totalVolumeKg: 400,
        recentWorkoutDates: ["2026-11-15"],
      });

      sqlite.exec(
        "UPDATE workouts SET deleted_at = '2026-11-17T00:00:00.000Z' WHERE id = 'w1'"
      );

      const afterResponse = await GET(
        new Request(
          "https://example.com/api/workouts/summary?weekStart=2026-11-16T00%3A00%3A00.000Z&monthStart=2026-11-01T00%3A00%3A00.000Z&recentStart=2026-11-01T00%3A00%3A00.000Z"
        )
      );
      await expect(afterResponse.json()).resolves.toMatchObject({
        totalSessions: 0,
        totalVolumeKg: 0,
        recentWorkoutDates: [],
      });
    } finally {
      sqlite.close();
    }
  });

  it("covers the oldest UTC streak date for a positive-offset local timezone", async () => {
    const previousTimezone = process.env.TZ;
    process.env.TZ = "Asia/Taipei";
    const sqlite = new DatabaseSync(":memory:");

    try {
      sqlite.exec(`
        CREATE TABLE workouts (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          started_at TEXT NOT NULL,
          deleted_at TEXT
        );
        CREATE TABLE workout_logs (
          id TEXT PRIMARY KEY,
          workout_id TEXT NOT NULL,
          weight REAL,
          reps INTEGER
        );
        INSERT INTO workouts VALUES
          ('boundary', 'user-1', '2025-11-17T10:00:00.000Z', NULL);
      `);
      const params = api.getWorkoutSummaryDateParams(
        new Date("2026-11-17T04:00:00.000Z")
      );
      expect(params.recentStart).toBe("2025-11-17T00:00:00.000Z");

      const mock = createDbMock();
      dbState.db = mock.db;
      const { GET } = await import("@/app/api/workouts/summary/route");
      const search = new URLSearchParams({
        weekStart: params.weekStart,
        monthStart: params.monthStart,
        recentStart: params.recentStart,
      });
      await GET(
        new Request(`https://example.com/api/workouts/summary?${search}`)
      );

      const recentRows = sqlite
        .prepare(mock.prepared[1].sql)
        .all(...mock.prepared[1].values) as Array<{ workout_date: string }>;
      expect(recentRows.map((row) => row.workout_date)).toEqual([
        "2025-11-17",
      ]);
    } finally {
      sqlite.close();
      if (previousTimezone === undefined) {
        delete process.env.TZ;
      } else {
        process.env.TZ = previousTimezone;
      }
    }
  });

  it("requires a signed-in user", async () => {
    const mock = createDbMock();
    dbState.db = mock.db;
    authState.user = null;

    const { GET } = await import("@/app/api/workouts/summary/route");
    const response = await GET(
      new Request(
        "https://example.com/api/workouts/summary?weekStart=2026-11-16T00%3A00%3A00.000Z&monthStart=2026-11-01T00%3A00%3A00.000Z&recentStart=2025-11-17T00%3A00%3A00.000Z"
      )
    );

    expect(response.status).toBe(401);
    expect(mock.prepare).not.toHaveBeenCalled();
  });

  it("rejects missing or invalid date ranges before querying the database", async () => {
    const mock = createDbMock();
    dbState.db = mock.db;

    const { GET } = await import("@/app/api/workouts/summary/route");
    const missing = await GET(
      new Request(
        "https://example.com/api/workouts/summary?weekStart=2026-11-16T00%3A00%3A00.000Z&monthStart=not-a-date&recentStart=2025-11-17T00%3A00%3A00.000Z"
      )
    );
    const incomplete = await GET(
      new Request(
        "https://example.com/api/workouts/summary?weekStart=2026-11-16T00%3A00%3A00.000Z"
      )
    );

    expect(missing.status).toBe(400);
    expect(incomplete.status).toBe(400);
    expect(mock.prepare).not.toHaveBeenCalled();
  });

  it("sends summary ranges from the browser client", async () => {
    let requestedUrl = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        requestedUrl = String(input);
        return new Response(JSON.stringify(summaryResult), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );

    await expect(
      api.workoutsApi.summary({
        weekStart: "2026-11-16T00:00:00.000Z",
        monthStart: "2026-11-01T00:00:00.000Z",
        recentStart: "2025-11-17T00:00:00.000Z",
        membershipStart: "2025-01-01T00:00:00.000Z",
      })
    ).resolves.toEqual(summaryResult);

    expect(requestedUrl).toBe(
      "/api/workouts/summary?weekStart=2026-11-16T00%3A00%3A00.000Z&monthStart=2026-11-01T00%3A00%3A00.000Z&recentStart=2025-11-17T00%3A00%3A00.000Z&membershipStart=2025-01-01T00%3A00%3A00.000Z"
    );
  });
});

describe("workout summary consumers", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    installLocalStorage({});
    vi.spyOn(api.workoutsApi, "summary").mockResolvedValue(summaryResult);
    vi.spyOn(api.workoutsApi, "list").mockResolvedValue([]);
    vi.spyOn(api.achievementsApi, "check").mockResolvedValue(
      emptyAchievements
    );
    vi.spyOn(api.analyticsApi, "monthlyRecap").mockResolvedValue(
      emptyMonthlyRecap
    );
  });

  it("uses the summary endpoint for dashboard statistics", async () => {
    const WorkoutDashboard = (await import("@/components/WorkoutDashboard"))
      .default;

    render(createElement(WorkoutDashboard));

    expect(
      await screen.findByText(
        (_content, element) =>
          element?.tagName === "P" &&
          element.textContent === "4 home.workouts"
      )
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(api.workoutsApi.summary).toHaveBeenCalledWith(
        expect.objectContaining({
          weekStart: expect.any(String),
          monthStart: expect.any(String),
          recentStart: expect.any(String),
        })
      );
    });
    expect(api.workoutsApi.list).not.toHaveBeenCalled();
  });

  it("keeps days since last workout when no workout falls in the streak window", async () => {
    vi.mocked(api.workoutsApi.summary).mockResolvedValue({
      ...summaryResult,
      lastWorkoutAt: "2026-11-01T10:00:00.000Z",
      recentWorkoutDates: [],
    });
    const WorkoutDashboard = (await import("@/components/WorkoutDashboard"))
      .default;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const lastWorkout = new Date("2026-11-01T10:00:00.000Z");
    lastWorkout.setHours(0, 0, 0, 0);
    const expectedDays = Math.floor(
      (today.getTime() - lastWorkout.getTime()) / (1000 * 60 * 60 * 24)
    );

    render(createElement(WorkoutDashboard));

    expect(await screen.findByTestId("inactivity-reminder")).toHaveAttribute(
      "data-days",
      String(expectedDays)
    );
  });

  it("uses the summary endpoint for membership visit counts", async () => {
    const membership = {
      cost: 1500,
      period: "monthly" as const,
      startDate: "2025-01-01",
    };
    installLocalStorage({
      "workout-membership": JSON.stringify(membership),
    });
    vi.mocked(api.workoutsApi.summary).mockResolvedValue({
      ...summaryResult,
      workoutsSinceMembership: 3,
    });
    const MembershipPage = (await import("@/app/membership/page")).default;

    render(createElement(MembershipPage));

    expect(await screen.findByText("3")).toBeInTheDocument();
    expect(api.workoutsApi.summary).toHaveBeenCalledWith(
      expect.objectContaining({
        membershipStart: "2025-01-01T00:00:00.000Z",
      })
    );
    expect(api.workoutsApi.list).not.toHaveBeenCalled();
  });

  it("uses the summary endpoint for completion cost efficiency", async () => {
    const membership = {
      cost: 1500,
      period: "monthly" as const,
      startDate: "2025-01-01",
    };
    installLocalStorage({
      "workout-membership": JSON.stringify(membership),
    });
    vi.mocked(api.workoutsApi.summary).mockResolvedValue({
      ...summaryResult,
      workoutsSinceMembership: 2,
    });
    vi.spyOn(membershipLib, "loadMembership").mockReturnValue(membership);
    vi.spyOn(membershipLib, "calculateMembershipStats").mockReturnValue({
      daysSinceStart: 45,
      totalCostSoFar: 3000,
      costPerVisit: 300,
      costPerDay: 67,
      nextVisitCost: 273,
    });
    const WorkoutComplete = (await import("@/components/WorkoutComplete"))
      .default;

    render(createElement(WorkoutComplete, { summary: baseWorkoutSummary }));

    expect(await screen.findByText("會費效率")).toBeInTheDocument();
    expect(api.workoutsApi.summary).toHaveBeenCalledWith(
      expect.objectContaining({
        membershipStart: "2025-01-01T00:00:00.000Z",
      })
    );
    expect(api.workoutsApi.list).not.toHaveBeenCalled();
  });
});
