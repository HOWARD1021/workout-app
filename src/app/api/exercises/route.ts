import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getDb, exercises } from "@/lib/db";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

const EXERCISE_TYPES = ["Strength", "Cardio", "Flexibility", "Other"] as const;
const MUSCLE_GROUPS = ["Chest", "Back", "Legs", "Shoulders", "Arms", "Core", "Full Body", "Other"] as const;
const MAX_NAME_LENGTH = 60;

// Built-in exercises for everyone, plus the signed-in user's own custom exercises.
export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    const { env } = getCloudflareContext();
    const db = getDb(env.DB);

    const visible = user
      ? or(isNull(exercises.userId), eq(exercises.userId, user.id))
      : isNull(exercises.userId);

    const result = await db
      .select()
      .from(exercises)
      .where(and(isNull(exercises.deletedAt), visible))
      .orderBy(exercises.name);

    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to fetch exercises:", error);
    return NextResponse.json({ error: "Failed to fetch exercises" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as { name?: unknown; type?: unknown; muscle_group?: unknown };
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > MAX_NAME_LENGTH) {
      return NextResponse.json(
        { error: `Name must be 1-${MAX_NAME_LENGTH} characters` },
        { status: 400 }
      );
    }
    if (!EXERCISE_TYPES.includes(body.type as (typeof EXERCISE_TYPES)[number])) {
      return NextResponse.json({ error: "Invalid exercise type" }, { status: 400 });
    }
    if (!MUSCLE_GROUPS.includes(body.muscle_group as (typeof MUSCLE_GROUPS)[number])) {
      return NextResponse.json({ error: "Invalid muscle group" }, { status: 400 });
    }

    const { env } = getCloudflareContext();
    const db = getDb(env.DB);

    // exercises.name is globally unique (including soft-deleted rows), so check case-insensitively first.
    const duplicate = await db
      .select({ id: exercises.id })
      .from(exercises)
      .where(sql`lower(${exercises.name}) = lower(${name})`)
      .limit(1);
    if (duplicate.length > 0) {
      return NextResponse.json(
        { error: "An exercise with this name already exists" },
        { status: 409 }
      );
    }

    const [created] = await db
      .insert(exercises)
      .values({
        name,
        type: body.type as (typeof EXERCISE_TYPES)[number],
        muscleGroup: body.muscle_group as (typeof MUSCLE_GROUPS)[number],
        isCustom: true,
        userId: user.id,
      })
      .returning();

    return NextResponse.json(created);
  } catch (error) {
    console.error("Failed to create exercise:", error);
    return NextResponse.json({ error: "Failed to create exercise" }, { status: 500 });
  }
}
