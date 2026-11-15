import { getCloudflareContext } from "@opennextjs/cloudflare";
import { and, eq, isNull, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, workoutPreferences, workoutTemplates, type DbClient } from "@/lib/db";

type Preferences = { defaultRestSeconds: number; defaultTemplateId: string | null };
const DEFAULTS: Preferences = { defaultRestSeconds: 90, defaultTemplateId: null };

function isPreferences(value: unknown): value is Preferences {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const body = value as Record<string, unknown>;
  return Object.keys(body).length === 2 &&
    typeof body.defaultRestSeconds === "number" &&
    [30, 60, 90, 120, 180].includes(body.defaultRestSeconds) &&
    (body.defaultTemplateId === null ||
      (typeof body.defaultTemplateId === "string" && body.defaultTemplateId.trim().length > 0));
}

async function canUseTemplate(db: DbClient, userId: string, templateId: string | null) {
  if (templateId === null) return true;
  const [template] = await db.select().from(workoutTemplates).where(and(
    eq(workoutTemplates.id, templateId),
    isNull(workoutTemplates.deletedAt),
    or(eq(workoutTemplates.userId, userId), isNull(workoutTemplates.userId)),
  )).limit(1);
  return Boolean(template);
}

export async function GET(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { env } = getCloudflareContext();
    const db = getDb(env.DB);
    const [row] = await db.select().from(workoutPreferences)
      .where(eq(workoutPreferences.userId, user.id)).limit(1);
    const value = row?.preferences;
    const preferences = isPreferences(value) && await canUseTemplate(db, user.id, value.defaultTemplateId)
      ? value : DEFAULTS;
    return NextResponse.json(preferences, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to fetch workout preferences:", error);
    return NextResponse.json({ error: "Failed to fetch workout preferences" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await getCurrentUser(request);
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    let body: unknown;
    try { body = await request.json(); } catch {
      return NextResponse.json({ error: "Invalid workout preferences" }, { status: 400 });
    }
    if (!isPreferences(body)) {
      return NextResponse.json({ error: "Invalid workout preferences" }, { status: 400 });
    }
    const { env } = getCloudflareContext();
    const db = getDb(env.DB);
    if (!await canUseTemplate(db, user.id, body.defaultTemplateId)) {
      return NextResponse.json({ error: "Invalid default template" }, { status: 400 });
    }
    await db.insert(workoutPreferences).values({ userId: user.id, preferences: body })
      .onConflictDoUpdate({ target: workoutPreferences.userId, set: { preferences: body } });
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Failed to save workout preferences:", error);
    return NextResponse.json({ error: "Failed to save workout preferences" }, { status: 500 });
  }
}
