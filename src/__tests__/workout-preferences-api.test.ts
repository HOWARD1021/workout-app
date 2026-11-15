import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  userId: "alice" as string | null,
  rows: new Map<string, Record<string, unknown>>(),
  templates: [] as Record<string, unknown>[],
}));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.userId ? { id: state.userId } : null }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { DB: {} } }) }));
vi.mock("drizzle-orm", () => ({
  eq: (key: string, value: unknown) => (row: Record<string, unknown>) => row[key] === value,
  isNull: (key: string) => (row: Record<string, unknown>) => row[key] === null,
  and: (...checks: ((row: Record<string, unknown>) => boolean)[]) => (row: Record<string, unknown>) => checks.every(check => check(row)),
  or: (...checks: ((row: Record<string, unknown>) => boolean)[]) => (row: Record<string, unknown>) => checks.some(check => check(row)),
}));
vi.mock("@/lib/db", () => {
  const preferences = { userId: "userId", preferences: "preferences" };
  const templates = { id: "id", userId: "userId", deletedAt: "deletedAt" };
  return {
    workoutPreferences: preferences,
    workoutTemplates: templates,
    getDb: () => ({
      select: () => ({ from: (table: unknown) => ({ where: (predicate: (row: Record<string, unknown>) => boolean) => ({ limit: async () => (table === preferences ? [...state.rows.values()] : state.templates).filter(predicate).slice(0, 1) }) }) }),
      insert: () => ({ values: (row: Record<string, unknown>) => ({ onConflictDoUpdate: async ({ target, set }: { target: unknown; set: Record<string, unknown> }) => {
        expect(target).toBe(preferences.userId);
        const id = row.userId as string;
        state.rows.set(id, state.rows.has(id) ? { ...state.rows.get(id), ...set } : row);
      } }) }),
    }),
  };
});
import { GET, PUT } from "@/app/api/workout-preferences/route";
const defaults = { defaultRestSeconds: 90, defaultTemplateId: null };
function request(body?: unknown) {
  return new Request("http://localhost/api/workout-preferences?userId=bob", body === undefined ? {} : { method: "PUT", body: JSON.stringify(body) });
}
async function read() { return (await GET(request())).json(); }

describe("account workout preferences API", () => {
  beforeEach(() => {
    state.userId = "alice";
    state.rows.clear();
    state.templates = [
      { id: "own", userId: "alice", deletedAt: null },
      { id: "private", userId: "bob", deletedAt: null },
      { id: "public", userId: null, deletedAt: null },
      { id: "deleted", userId: "alice", deletedAt: "2026-01-01" },
    ];
  });
  it("requires authentication for reads and writes", async () => {
    state.userId = null;
    expect((await GET(request())).status).toBe(401);
    expect((await PUT(request(defaults))).status).toBe(401);
    expect(state.rows.size).toBe(0);
  });
  it("defaults to 90 seconds and no template", async () => { expect(await read()).toEqual(defaults); });
  it("upserts one row, isolates accounts and persists across logins", async () => {
    expect((await PUT(request({ ...defaults, defaultRestSeconds: 30 }))).status).toBe(200);
    expect((await PUT(request({ defaultRestSeconds: 120, defaultTemplateId: "own" }))).status).toBe(200);
    expect(state.rows.size).toBe(1);
    state.userId = "bob";
    expect(await read()).toEqual(defaults);
    await PUT(request({ ...defaults, defaultRestSeconds: 60 }));
    state.userId = null;
    expect((await GET(request())).status).toBe(401);
    state.userId = "alice";
    expect(await read()).toEqual({ defaultRestSeconds: 120, defaultTemplateId: "own" });
    expect(state.rows.size).toBe(2);
  });
  it("rejects an injected account identity", async () => {
    expect((await PUT(request({ ...defaults, userId: "bob" }))).status).toBe(400);
    expect(state.rows.size).toBe(0);
  });
  it.each([30, 60, 90, 120, 180])("accepts %i seconds", async value => {
    expect((await PUT(request({ ...defaults, defaultRestSeconds: value }))).status).toBe(200);
    expect(await read()).toEqual({ ...defaults, defaultRestSeconds: value });
  });
  it.each([0, -30, 45, 90.5, "90", null, true])("rejects invalid rest %j", async value => {
    expect((await PUT(request({ ...defaults, defaultRestSeconds: value }))).status).toBe(400);
  });
  it.each([null, [], {}, { defaultRestSeconds: 90 }, { defaultTemplateId: null }, { ...defaults, defaultTemplateId: 3 }, { ...defaults, defaultTemplateId: "" }])("rejects incomplete or invalid payload %j", async body => {
    expect((await PUT(request(body))).status).toBe(400);
  });
  it("rejects malformed JSON", async () => {
    expect((await PUT(new Request("http://localhost", { method: "PUT", body: "{" }))).status).toBe(400);
  });
  it.each(["own", "public"])("accepts accessible template %s", async id => {
    const value = { defaultRestSeconds: 60, defaultTemplateId: id };
    expect((await PUT(request(value))).status).toBe(200);
    expect(await read()).toEqual(value);
  });
  it.each(["private", "deleted", "missing"])("rejects inaccessible template %s", async id => {
    expect((await PUT(request({ ...defaults, defaultTemplateId: id }))).status).toBe(400);
    expect(state.rows.size).toBe(0);
  });
  it.each(["deleted", "private", "missing"])("safely defaults when saved template becomes %s", async id => {
    await PUT(request({ defaultRestSeconds: 180, defaultTemplateId: "own" }));
    state.templates = state.templates.filter(t => t.id !== "own");
    state.rows.set("alice", { userId: "alice", preferences: { defaultRestSeconds: 180, defaultTemplateId: id } });
    expect(await read()).toEqual(defaults);
  });
});
