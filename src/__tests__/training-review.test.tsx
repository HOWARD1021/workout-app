import { createRequire } from "node:module";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TrainingReview from "@/components/TrainingReview";
import type {
  TrainingReviewData,
  Workout,
  WorkoutHistoryPage,
  WorkoutSummary,
} from "@/lib/api";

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

const review = vi.hoisted(() => ({
  current: null as TrainingReviewData | null,
  initial: {
    activeGoal: {
      id: "goal-1",
      type: "strength" as const,
      name: "臥推力量",
      exerciseId: "bench",
      baseline: 90,
      target: 110,
      windowWeeks: 8,
      startsAt: "2026-07-27",
      endsAt: "2026-09-21",
      status: "active" as const,
    },
    state: "goal-ready" as const,
    currentWeekStart: "2026-07-27",
    weeklyGoalSet: {
      id: "set-1",
      status: "accepted" as const,
      actions: [
        {
          id: "bench",
          label: "臥推",
          exerciseId: "bench",
          expectedSessions: 2,
        },
      ],
      acceptedAt: "2026-07-27T00:00:00.000Z",
    },
    weeklyProgress: [
      {
        id: "bench",
        label: "臥推",
        exerciseId: "bench",
        expectedSessions: 2,
        achievedSessions: 1,
        completed: false,
      },
    ],
    progressSummary: {
      completedActions: 0,
      expectedActions: 1,
      currentValue: 101,
      baseline: 90,
      delta: 11,
      hasObservation: true,
    },
    growthCurve: [
      {
        weekStart: "2026-07-27",
        value: 101,
        actualWeight: 85,
        reps: 6,
        setCount: 3,
        weeklyVolume: 2100,
        evidence: [],
      },
      {
        weekStart: "2026-08-03",
        value: null,
        actualWeight: null,
        reps: null,
        setCount: 0,
        weeklyVolume: 0,
        evidence: [],
      },
    ],
    milestones: [],
    timeline: [],
    supportingMetrics: {
      frequency: { value: 1, label: "本週訓練次數" },
      volume: { value: 2100, label: "本週訓練量" },
    },
  } satisfies TrainingReviewData,
}));

function workout(id: string, startedAt: string): Workout {
  return {
    id,
    templateId: null,
    startedAt,
    endedAt: "2026-11-16T11:00:00.000Z",
    note: null,
    createdAt: null,
    deletedAt: null,
    workout_logs: [
      {
        id: `log-${id}`,
        weight: 80,
        reps: 8,
        exerciseId: "bench",
        exercise: { muscleGroup: "Chest" },
      },
    ],
  };
}

const history = vi.hoisted(() => ({
  firstPage: null as WorkoutHistoryPage | null,
  secondPage: null as WorkoutHistoryPage | null,
  summary: null as WorkoutSummary | null,
  historyFn: vi.fn(),
  summaryFn: vi.fn(),
  listFn: vi.fn(),
  reviewFn: vi.fn(),
  deleteFn: vi.fn(),
}));

const authState = vi.hoisted(() => ({
  user: { id: "review-user" } as { id: string } | null,
}));

const dbState = vi.hoisted(() => ({
  db: {} as D1Database,
  prepareCalls: 0,
}));

const router = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => router,
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => authState.user),
}));

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: vi.fn(() => ({ env: { DB: dbState.db } })),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    goalsApi: {
      ...actual.goalsApi,
      review: history.reviewFn,
      create: vi.fn(),
      updateWeekly: vi.fn(),
      createWeekly: vi.fn(),
    },
    workoutsApi: {
      ...actual.workoutsApi,
      history: history.historyFn,
      summary: history.summaryFn,
      list: history.listFn,
      delete: history.deleteFn,
    },
    exercisesApi: {
      ...actual.exercisesApi,
      list: vi.fn(async () => [
        {
          id: "bench",
          name: "Bench Press",
          nameZh: "臥推",
          type: "Strength",
        },
      ]),
    },
  };
});

function createSqliteD1(sqlite: SqliteDatabase) {
  return {
    prepare: vi.fn((sql: string) => {
      dbState.prepareCalls += 1;
      return {
        bind: vi.fn((...values: unknown[]) => ({
          all: vi.fn(async () => ({
            success: true,
            results: sqlite.prepare(sql).all(...values),
          })),
        })),
      };
    }),
  } as unknown as D1Database;
}

function historyFixture() {
  return {
    firstPage: {
      workouts: [
        workout("workout-1", "2026-11-16T10:00:00.000Z"),
        workout("workout-2", "2026-11-15T10:00:00.000Z"),
        workout("workout-3", "2026-11-14T10:00:00.000Z"),
        workout("workout-4", "2026-11-13T10:00:00.000Z"),
        workout("tie-b", "2026-11-12T10:00:00.000Z"),
      ],
      nextCursor: "next-page",
    },
    secondPage: {
      workouts: [workout("tie-a", "2026-11-12T10:00:00.000Z")],
      nextCursor: null,
    },
    summary: {
      totalSessions: 9,
      totalVolumeKg: 12345,
      thisWeekWorkouts: 2,
      thisMonthWorkouts: 3,
      workoutsSinceMembership: 0,
      lastWorkoutAt: "2026-11-16T10:00:00.000Z",
      recentWorkoutDates: ["2026-11-16"],
    },
  };
}

describe("workout history API", () => {
  let sqlite: SqliteDatabase;

  beforeEach(() => {
    authState.user = { id: "review-user" };
    dbState.prepareCalls = 0;
    sqlite = new DatabaseSync(":memory:");
    sqlite.exec(`
      CREATE TABLE workouts (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        template_id TEXT,
        started_at TEXT NOT NULL,
        ended_at TEXT,
        note TEXT,
        created_at TEXT,
        deleted_at TEXT
      );
      CREATE TABLE workout_logs (
        id TEXT PRIMARY KEY,
        workout_id TEXT NOT NULL,
        exercise_id TEXT NOT NULL,
        set_order INTEGER,
        weight REAL,
        reps INTEGER,
        distance_km REAL,
        duration_minutes REAL,
        note TEXT
      );
      CREATE TABLE exercises (
        id TEXT PRIMARY KEY,
        muscle_group TEXT
      );
      INSERT INTO workouts VALUES
        ('workout-1', 'review-user', NULL, '2026-11-16T10:00:00.000Z', '2026-11-16T11:00:00.000Z', NULL, NULL, NULL),
        ('workout-2', 'review-user', NULL, '2026-11-15T10:00:00.000Z', '2026-11-15T11:00:00.000Z', NULL, NULL, NULL),
        ('workout-3', 'review-user', NULL, '2026-11-14T10:00:00.000Z', '2026-11-14T11:00:00.000Z', NULL, NULL, NULL),
        ('workout-4', 'review-user', NULL, '2026-11-13T10:00:00.000Z', '2026-11-13T11:00:00.000Z', NULL, NULL, NULL),
        ('tie-b', 'review-user', NULL, '2026-11-12T10:00:00.000Z', '2026-11-12T11:00:00.000Z', NULL, NULL, NULL),
        ('tie-a', 'review-user', NULL, '2026-11-12T10:00:00.000Z', '2026-11-12T11:00:00.000Z', NULL, NULL, NULL),
        ('deleted', 'review-user', NULL, '2026-11-17T10:00:00.000Z', NULL, NULL, NULL, '2026-11-17T11:00:00.000Z'),
        ('foreign', 'other-user', NULL, '2026-11-18T10:00:00.000Z', NULL, NULL, NULL, NULL);
      INSERT INTO exercises VALUES ('bench', 'Chest');
      INSERT INTO workout_logs VALUES
        ('log-1', 'workout-1', 'bench', 1, 80, 8, NULL, NULL, NULL),
        ('log-tie-a', 'tie-a', 'bench', 1, 70, 10, NULL, NULL, NULL),
        ('log-deleted', 'deleted', 'bench', 1, 100, 1, NULL, NULL, NULL),
        ('log-foreign', 'foreign', 'bench', 1, 100, 1, NULL, NULL, NULL);
    `);
    dbState.db = createSqliteD1(sqlite);
  });

  it("returns at most five workouts and resumes from the startedAt and ID cursor", async () => {
    const { GET } = await import("@/app/api/workouts/history/route");
    const firstResponse = await GET(
      new Request("https://example.com/api/workouts/history")
    );
    const firstPage = (await firstResponse.json()) as WorkoutHistoryPage;

    expect(firstResponse.status).toBe(200);
    expect(firstPage.workouts.map((item: Workout) => item.id)).toEqual([
      "workout-1",
      "workout-2",
      "workout-3",
      "workout-4",
      "tie-b",
    ]);
    expect(firstPage.workouts[0].workout_logs).toHaveLength(1);
    const nextCursor = firstPage.nextCursor;
    expect(nextCursor).toEqual(expect.any(String));
    if (!nextCursor) throw new Error("Expected a next-page cursor");

    const secondResponse = await GET(
      new Request(
        `https://example.com/api/workouts/history?cursor=${encodeURIComponent(
          nextCursor
        )}`
      )
    );
    const secondPage = (await secondResponse.json()) as WorkoutHistoryPage;

    expect(secondResponse.status).toBe(200);
    expect(secondPage.workouts.map((item: Workout) => item.id)).toEqual([
      "tie-a",
    ]);
    expect(secondPage.workouts[0].workout_logs?.[0]?.id).toBe("log-tie-a");
    expect(secondPage.nextCursor).toBeNull();
  });

  it("only reads logs for workouts in the current page", async () => {
    const { GET } = await import("@/app/api/workouts/history/route");
    const response = await GET(
      new Request("https://example.com/api/workouts/history")
    );
    const page = (await response.json()) as WorkoutHistoryPage;
    const pageIds = page.workouts.map((item: Workout) => item.id);

    expect(pageIds).not.toContain("tie-a");
    expect(
      page.workouts.flatMap((item: Workout) =>
        (item.workout_logs ?? []).map((log) => log.id)
      )
    ).toEqual(["log-1"]);
  });

  it("rejects unauthenticated and invalid-cursor requests before querying D1", async () => {
    const { GET } = await import("@/app/api/workouts/history/route");
    authState.user = null;

    const unauthorized = await GET(
      new Request("https://example.com/api/workouts/history")
    );
    expect(unauthorized.status).toBe(401);

    authState.user = { id: "review-user" };
    const invalid = await GET(
      new Request(
        "https://example.com/api/workouts/history?cursor=not-a-valid-cursor"
      )
    );
    expect(invalid.status).toBe(400);
    expect(dbState.prepareCalls).toBe(0);
  });
});

describe("training review history client", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("requests the history page with an encoded cursor", async () => {
    let requestedUrl = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        requestedUrl = String(input);
        return new Response(
          JSON.stringify({ workouts: [], nextCursor: null }),
          {
            status: 200,
            headers: { "content-type": "application/json" },
          }
        );
      })
    );
    const actualApi = await vi.importActual<typeof import("@/lib/api")>(
      "@/lib/api"
    );

    await expect(
      actualApi.workoutsApi.history("cursor with/slash")
    ).resolves.toEqual({ workouts: [], nextCursor: null });
    expect(requestedUrl).toBe(
      "/api/workouts/history?cursor=cursor%20with%2Fslash"
    );
  });

  it("deletes a workout through the encoded item endpoint", async () => {
    let requestedUrl = "";
    let requestedMethod = "";
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        requestedUrl = String(input);
        requestedMethod = init?.method ?? "";
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      })
    );
    const actualApi = await vi.importActual<typeof import("@/lib/api")>(
      "@/lib/api"
    );

    await expect(
      actualApi.workoutsApi.delete("workout with/slash")
    ).resolves.toEqual({ success: true });
    expect(requestedUrl).toBe("/api/workouts/workout%20with%2Fslash");
    expect(requestedMethod).toBe("DELETE");
  });
});

describe("TrainingReview", () => {
  beforeEach(() => {
    const pages = historyFixture();
    review.current = review.initial;
    history.firstPage = pages.firstPage;
    history.secondPage = pages.secondPage;
    history.summary = pages.summary;
    history.historyFn.mockReset();
    history.historyFn
      .mockResolvedValueOnce(pages.firstPage)
      .mockResolvedValueOnce(pages.secondPage);
    history.summaryFn.mockReset();
    history.summaryFn.mockResolvedValue(pages.summary);
    history.listFn.mockReset();
    history.reviewFn.mockReset();
    history.reviewFn.mockImplementation(async () => review.current!);
    history.deleteFn.mockReset();
    history.deleteFn.mockResolvedValue({ success: true });
    router.push.mockReset();
    router.replace.mockReset();
  });

  it("redirects home when an existing session cookie is invalid", async () => {
    const actualApi = await vi.importActual<typeof import("@/lib/api")>(
      "@/lib/api"
    );
    history.reviewFn.mockRejectedValueOnce(
      new actualApi.ApiError(401, "Unauthorized", {
        code: "AUTH_REQUIRED",
      })
    );

    render(<TrainingReview />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
  });

  it("prioritizes weekly progress, summary, curve, and focused timeline", async () => {
    render(<TrainingReview />);
    expect(await screen.findByText("訓練回顧")).toBeInTheDocument();
    expect(await screen.findByText("本週進度")).toBeInTheDocument();
    expect(screen.getByText("1/2")).toBeInTheDocument();
    expect(screen.getByText(/本週完成 0\/1 個週目標/)).toBeInTheDocument();
    expect(screen.getByText("成長曲線")).toBeInTheDocument();
    expect(screen.getByText("本週相關訓練")).toBeInTheDocument();
    expect(await screen.findByText(/共 9 次完整紀錄/)).toBeInTheDocument();
    expect(screen.getAllByTestId("history-item")).toHaveLength(5);
  });

  it("loads more history only after the user asks and keeps the summary count", async () => {
    render(<TrainingReview />);
    expect(await screen.findByText(/共 9 次完整紀錄/)).toBeInTheDocument();
    expect(history.historyFn).toHaveBeenCalledTimes(1);
    expect(history.historyFn).toHaveBeenCalledWith();
    expect(history.summaryFn).toHaveBeenCalledTimes(1);
    expect(history.listFn).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "載入更多" }));

    await waitFor(() =>
      expect(screen.getAllByTestId("history-item")).toHaveLength(6)
    );
    expect(history.historyFn).toHaveBeenLastCalledWith("next-page");
    expect(screen.getByText(/共 9 次完整紀錄/)).toBeInTheDocument();
  });

  it("keeps the record and count unchanged when deletion is cancelled", async () => {
    render(<TrainingReview />);
    expect(await screen.findByText(/共 9 次完整紀錄/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /^刪除「11\/16 .*」的訓練紀錄$/,
      })
    );
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "取消" }));

    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    );
    expect(history.deleteFn).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("history-item")).toHaveLength(5);
    expect(screen.getByText(/共 9 次完整紀錄/)).toBeInTheDocument();
  });

  it("removes the record and refreshes review and summary after a confirmed delete", async () => {
    const pages = historyFixture();
    history.summaryFn
      .mockReset()
      .mockResolvedValueOnce(pages.summary)
      .mockResolvedValueOnce({ ...pages.summary, totalSessions: 8 });
    history.reviewFn
      .mockReset()
      .mockResolvedValueOnce(review.initial)
      .mockResolvedValueOnce({
        ...review.initial,
        supportingMetrics: {
          frequency: { value: 0, label: "本週訓練次數" },
          volume: { value: 0, label: "本週訓練量" },
        },
      });
    let finishDelete: (value: { success: boolean }) => void = () => {};
    history.deleteFn.mockReturnValueOnce(
      new Promise((resolve) => {
        finishDelete = resolve;
      })
    );

    render(<TrainingReview />);
    expect(await screen.findByText(/共 9 次完整紀錄/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /^刪除「11\/16 .*」的訓練紀錄$/,
      })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "刪除紀錄" })
    );

    await waitFor(() =>
      expect(history.deleteFn).toHaveBeenCalledWith("workout-1")
    );
    const pendingDelete = screen.getByRole("button", { name: "刪除中…" });
    expect(pendingDelete).toBeDisabled();
    fireEvent.click(pendingDelete);
    expect(history.deleteFn).toHaveBeenCalledTimes(1);

    finishDelete({ success: true });
    await waitFor(() =>
      expect(
        screen.queryByRole("button", {
          name: /^刪除「11\/16 .*」的訓練紀錄$/,
        })
      ).not.toBeInTheDocument()
    );
    expect(screen.getAllByTestId("history-item")).toHaveLength(4);
    expect(await screen.findByText(/共 8 次完整紀錄/)).toBeInTheDocument();
    expect(history.reviewFn).toHaveBeenCalledTimes(2);
    expect(history.summaryFn).toHaveBeenCalledTimes(2);
  });

  it("keeps the record and shows an error when deletion fails", async () => {
    history.deleteFn.mockRejectedValueOnce(new Error("D1 unavailable"));

    render(<TrainingReview />);
    expect(await screen.findByText(/共 9 次完整紀錄/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /^刪除「11\/16 .*」的訓練紀錄$/,
      })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "刪除紀錄" })
    );

    expect(
      await screen.findByText("刪除訓練紀錄失敗，請重試。")
    ).toBeInTheDocument();
    expect(screen.getAllByTestId("history-item")).toHaveLength(5);
    expect(screen.getByText(/共 9 次完整紀錄/)).toBeInTheDocument();
    expect(history.reviewFn).toHaveBeenCalledTimes(1);
    expect(history.summaryFn).toHaveBeenCalledTimes(1);
  });

  it("keeps pagination available after deleting every loaded record", async () => {
    const singleRow = workout("workout-1", "2026-11-16T10:00:00.000Z");
    const nextPage = {
      workouts: [workout("workout-2", "2026-11-15T10:00:00.000Z")],
      nextCursor: null,
    };
    history.historyFn
      .mockReset()
      .mockResolvedValueOnce({
        workouts: [singleRow],
        nextCursor: "next-page",
      })
      .mockResolvedValueOnce(nextPage);
    history.summaryFn
      .mockReset()
      .mockResolvedValueOnce({ ...historyFixture().summary, totalSessions: 2 })
      .mockResolvedValueOnce({ ...historyFixture().summary, totalSessions: 1 });

    render(<TrainingReview />);
    expect(await screen.findByText(/共 2 次完整紀錄/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /^刪除「11\/16 .*」的訓練紀錄$/,
      })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "刪除紀錄" })
    );

    expect(
      await screen.findByText(
        "目前載入的紀錄已刪除，仍有更早紀錄可載入。"
      )
    ).toBeInTheDocument();
    expect(await screen.findByText(/共 1 次完整紀錄/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "載入更多" }));

    await waitFor(() =>
      expect(screen.getAllByTestId("history-item")).toHaveLength(1)
    );
    expect(history.historyFn).toHaveBeenLastCalledWith("next-page");
    expect(
      screen.getByRole("button", {
        name: /^刪除「11\/15 .*」的訓練紀錄$/,
      })
    ).toBeInTheDocument();
  });

  it("shows refresh failure after deleting the last loaded record", async () => {
    history.historyFn.mockReset().mockResolvedValueOnce({
      workouts: [workout("workout-1", "2026-11-16T10:00:00.000Z")],
      nextCursor: null,
    });
    history.summaryFn
      .mockReset()
      .mockResolvedValueOnce({ ...historyFixture().summary, totalSessions: 1 })
      .mockRejectedValueOnce(new Error("summary unavailable"));

    render(<TrainingReview />);
    expect(await screen.findByText(/共 1 次完整紀錄/)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /^刪除「11\/16 .*」的訓練紀錄$/,
      })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "刪除紀錄" })
    );

    expect(
      await screen.findByText(
        "紀錄已刪除，但重新整理統計失敗，請重新載入。"
      )
    ).toBeInTheDocument();
    expect(screen.queryAllByTestId("history-item")).toHaveLength(0);
  });

  it("distinguishes same-day workouts in delete names and confirmation", async () => {
    history.historyFn.mockReset().mockResolvedValueOnce({
      workouts: [
        workout("tie-b", "2026-11-12T10:00:00.000Z"),
        workout("tie-a", "2026-11-12T10:00:00.000Z"),
      ],
      nextCursor: null,
    });

    render(<TrainingReview />);
    const firstDelete = await screen.findByRole("button", {
      name: "刪除「11/12 第 1 筆」的訓練紀錄",
    });
    expect(
      screen.getByRole("button", {
        name: "刪除「11/12 第 2 筆」的訓練紀錄",
      })
    ).toBeInTheDocument();

    fireEvent.click(firstDelete);
    expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      "「11/12 第 1 筆」的紀錄將不再計入訓練回顧與摘要。"
    );
    expect(history.deleteFn).not.toHaveBeenCalled();
  });

  it("shows a useful setup state without an active goal", async () => {
    review.current = {
      ...review.current!,
      activeGoal: null,
      state: "no-goal",
      weeklyProgress: [],
      growthCurve: [],
      milestones: [],
      timeline: [],
      supportingMetrics: {
        frequency: { value: 0, label: "本週訓練次數" },
        volume: { value: 0, label: "本週訓練量" },
      },
    };
    render(<TrainingReview />);
    expect(await screen.findByText("尚未設定訓練目標")).toBeInTheDocument();
    expect(screen.getByText("建立訓練目標")).toBeInTheDocument();
    expect(screen.getByLabelText("目標類型")).toBeInTheDocument();
    expect(screen.getByText(/共 9 次完整紀錄/)).toBeInTheDocument();
  });
});
