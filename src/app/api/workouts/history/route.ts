import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

type WorkoutRow = {
  id: string;
  user_id: string | null;
  template_id: string | null;
  started_at: string;
  ended_at: string | null;
  note: string | null;
  created_at: string | null;
  deleted_at: string | null;
};

type WorkoutLogRow = {
  id: string;
  workout_id: string;
  exercise_id: string;
  weight: number | null;
  reps: number | null;
  muscle_group: string | null;
};

type HistoryCursor = {
  startedAt: string;
  id: string;
};

const PAGE_SIZE = 5;
const PAGE_QUERY_LIMIT = PAGE_SIZE + 1;

const PAGE_SQL = `
  SELECT
    w.id,
    w.user_id,
    w.template_id,
    w.started_at,
    w.ended_at,
    w.note,
    w.created_at,
    w.deleted_at
  FROM workouts w
  WHERE w.user_id = ?
    AND w.deleted_at IS NULL
`;

const LOGS_SQL = `
  SELECT
    l.id,
    l.workout_id,
    l.exercise_id,
    l.weight,
    l.reps,
    e.muscle_group
  FROM workout_logs l
  JOIN workouts w ON w.id = l.workout_id
  LEFT JOIN exercises e ON e.id = l.exercise_id
  WHERE w.user_id = ?
    AND w.deleted_at IS NULL
    AND l.workout_id IN (?, ?, ?, ?, ?)
`;

function encodeCursor(cursor: HistoryCursor) {
  const bytes = new TextEncoder().encode(JSON.stringify(cursor));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeCursor(value: string): HistoryCursor | null {
  try {
    const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) =>
      character.charCodeAt(0)
    );
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      startedAt?: unknown;
      id?: unknown;
    };
    if (
      typeof parsed.startedAt !== "string" ||
      !Number.isFinite(Date.parse(parsed.startedAt)) ||
      typeof parsed.id !== "string" ||
      parsed.id.length === 0
    ) {
      return null;
    }
    return { startedAt: parsed.startedAt, id: parsed.id };
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const params = new URL(request.url).searchParams;
    const cursorParam = params.get("cursor");
    const cursor = cursorParam ? decodeCursor(cursorParam) : null;
    if (params.has("cursor") && !cursor) {
      return NextResponse.json({ error: "Invalid cursor" }, { status: 400 });
    }

    const { env } = getCloudflareContext();
    const db = env.DB;
    const cursorClause = cursor
      ? `
        AND (
          julianday(w.started_at) < julianday(?)
          OR (
            julianday(w.started_at) = julianday(?)
            AND w.id < ?
          )
        )`
      : "";
    const cursorValues = cursor
      ? [cursor.startedAt, cursor.startedAt, cursor.id]
      : [];
    const pageResult = await db
      .prepare(
        `${PAGE_SQL}${cursorClause}
        ORDER BY julianday(w.started_at) DESC, w.id DESC
        LIMIT ${PAGE_QUERY_LIMIT}`
      )
      .bind(user.id, ...cursorValues)
      .all<WorkoutRow>();

    const rows = pageResult.results.slice(0, PAGE_SIZE);
    if (rows.length === 0) {
      return NextResponse.json({ workouts: [], nextCursor: null });
    }

    const logResult = await db
      .prepare(LOGS_SQL)
      .bind(user.id, ...rows.map((row) => row.id))
      .all<WorkoutLogRow>();
    const logsByWorkout = new Map<string, WorkoutLogRow[]>();
    for (const log of logResult.results) {
      const workoutLogs = logsByWorkout.get(log.workout_id) ?? [];
      workoutLogs.push(log);
      logsByWorkout.set(log.workout_id, workoutLogs);
    }

    const workouts = rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      templateId: row.template_id,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      note: row.note,
      createdAt: row.created_at,
      deletedAt: row.deleted_at,
      workout_logs: (logsByWorkout.get(row.id) ?? []).map((log) => ({
        id: log.id,
        weight: log.weight,
        reps: log.reps,
        exerciseId: log.exercise_id,
        exercise: { muscleGroup: log.muscle_group },
      })),
    }));
    const last = rows[rows.length - 1];

    return NextResponse.json({
      workouts,
      nextCursor:
        pageResult.results.length > PAGE_SIZE
          ? encodeCursor({ startedAt: last.started_at, id: last.id })
          : null,
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch workout history" },
      { status: 500 }
    );
  }
}
