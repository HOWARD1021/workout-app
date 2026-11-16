import { getCloudflareContext } from "@opennextjs/cloudflare";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

type SummaryRow = {
  total_sessions: number;
  total_volume_kg: number;
  this_week_workouts: number;
  this_month_workouts: number;
  workouts_since_membership: number;
  last_workout_unix: number | null;
};

type RecentWorkoutDateRow = {
  workout_date: string;
};

const SUMMARY_SQL = `
  SELECT
    COUNT(DISTINCT w.id) AS total_sessions,
    COALESCE(
      SUM(COALESCE(l.weight, 0) * COALESCE(l.reps, 0)),
      0
    ) AS total_volume_kg,
    COUNT(DISTINCT CASE
      WHEN julianday(w.started_at) >= julianday(?) THEN w.id
    END) AS this_week_workouts,
    COUNT(DISTINCT CASE
      WHEN julianday(w.started_at) >= julianday(?) THEN w.id
    END) AS this_month_workouts,
    COUNT(DISTINCT CASE
      WHEN ? IS NOT NULL
        AND julianday(w.started_at) >= julianday(?)
      THEN w.id
    END) AS workouts_since_membership,
    MAX(CAST(strftime('%s', w.started_at) AS INTEGER)) AS last_workout_unix
  FROM workouts w
  LEFT JOIN workout_logs l ON l.workout_id = w.id
  WHERE w.user_id = ? AND w.deleted_at IS NULL
`;

const RECENT_DATES_SQL = `
  SELECT DISTINCT strftime('%Y-%m-%d', w.started_at) AS workout_date
  FROM workouts w
  WHERE w.user_id = ?
    AND w.deleted_at IS NULL
    AND julianday(w.started_at) >= julianday(?)
  ORDER BY workout_date DESC
`;

function parseDateParam(
  params: URLSearchParams,
  key: string,
  required = true
): { value: string | null; error?: string } {
  const raw = params.get(key)?.trim();
  if (!raw) {
    return required
      ? { value: null, error: `${key} is required` }
      : { value: null };
  }

  const timestamp = Date.parse(raw);
  if (!Number.isFinite(timestamp)) {
    return { value: null, error: `${key} must be a valid date` };
  }

  return { value: new Date(timestamp).toISOString() };
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const params = new URL(request.url).searchParams;
    const weekStart = parseDateParam(params, "weekStart");
    const monthStart = parseDateParam(params, "monthStart");
    const recentStart = parseDateParam(params, "recentStart");
    const membershipStart = parseDateParam(
      params,
      "membershipStart",
      false
    );
    const invalid = [weekStart, monthStart, recentStart, membershipStart].find(
      (value) => value.error
    );

    if (invalid) {
      return NextResponse.json({ error: invalid.error }, { status: 400 });
    }

    const { env } = getCloudflareContext();
    const db = env.DB;

    const summaryResult = await db
      .prepare(SUMMARY_SQL)
      .bind(
        weekStart.value,
        monthStart.value,
        membershipStart.value,
        membershipStart.value,
        user.id
      )
      .all<SummaryRow>();
    const recentDateResult = await db
      .prepare(RECENT_DATES_SQL)
      .bind(user.id, recentStart.value)
      .all<RecentWorkoutDateRow>();

    const summary = summaryResult.results[0];
    const lastWorkoutUnix = Number(summary?.last_workout_unix);

    return NextResponse.json({
      totalSessions: Number(summary?.total_sessions ?? 0),
      totalVolumeKg: Number(summary?.total_volume_kg ?? 0),
      thisWeekWorkouts: Number(summary?.this_week_workouts ?? 0),
      thisMonthWorkouts: Number(summary?.this_month_workouts ?? 0),
      workoutsSinceMembership: Number(
        summary?.workouts_since_membership ?? 0
      ),
      lastWorkoutAt:
        Number.isFinite(lastWorkoutUnix) && lastWorkoutUnix > 0
          ? new Date(lastWorkoutUnix * 1000).toISOString()
          : null,
      recentWorkoutDates: recentDateResult.results
        .map((row) => row.workout_date)
        .filter(Boolean),
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to fetch workout summary" },
      { status: 500 }
    );
  }
}
