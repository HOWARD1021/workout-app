import { beforeEach, describe, expect, it, vi } from "vitest";
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core";

const dialect = new SQLiteSyncDialect();
const renderWhere = (clause: unknown) => dialect.sqlToQuery(clause as never).sql;

const state = vi.hoisted(() => ({
  user: null as { id: string } | null,
  selectRows: [] as unknown[],
  inserted: null as Record<string, unknown> | null,
  selectWheres: [] as unknown[],
}));

vi.mock("@/lib/auth", () => ({
  getCurrentUser: vi.fn(async () => state.user),
}));

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: vi.fn(() => ({ env: { DB: {} } })),
}));

// Minimal chainable stand-in for the D1/drizzle query builder.
vi.mock("@/lib/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const query = () => {
    const q: Record<string, unknown> = {};
    const chain = () => q;
    q.from = chain;
    q.where = (clause: unknown) => {
      state.selectWheres.push(clause);
      return q;
    };
    q.orderBy = chain;
    q.limit = chain;
    q.values = (value: Record<string, unknown>) => {
      state.inserted = value;
      return q;
    };
    q.returning = async () => [{ id: "new-id", ...state.inserted }];
    q.then = (resolve: (rows: unknown[]) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(state.selectRows).then(resolve, reject);
    return q;
  };
  const db = {
    select: () => query(),
    insert: () => query(),
  };
  return { ...actual, getDb: () => db };
});

import { GET, POST } from "@/app/api/exercises/route";

function postRequest(body: unknown) {
  return new Request("http://localhost/api/exercises", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

const validBody = { name: "  Tricep Curl  ", type: "Strength", muscle_group: "Arms" };

describe("POST /api/exercises", () => {
  beforeEach(() => {
    state.user = { id: "user-1" };
    state.selectRows = [];
    state.inserted = null;
    state.selectWheres = [];
  });

  it("rejects anonymous requests with 401", async () => {
    state.user = null;
    const res = await POST(postRequest(validBody));
    expect(res.status).toBe(401);
    expect(state.inserted).toBeNull();
  });

  it("rejects an empty or overlong name with 400", async () => {
    expect((await POST(postRequest({ ...validBody, name: "   " }))).status).toBe(400);
    expect((await POST(postRequest({ ...validBody, name: "x".repeat(61) }))).status).toBe(400);
    expect(state.inserted).toBeNull();
  });

  it("rejects unknown type or muscle group with 400", async () => {
    expect((await POST(postRequest({ ...validBody, type: "Dance" }))).status).toBe(400);
    expect((await POST(postRequest({ ...validBody, muscle_group: "Toes" }))).status).toBe(400);
    expect(state.inserted).toBeNull();
  });

  it("returns 409 when the name already exists", async () => {
    state.selectRows = [{ id: "existing" }];
    const res = await POST(postRequest(validBody));
    expect(res.status).toBe(409);
    expect(state.inserted).toBeNull();
  });

  it("creates a custom exercise owned by the signed-in user with a trimmed name", async () => {
    const res = await POST(postRequest(validBody));
    expect(res.status).toBe(200);
    expect(state.inserted).toMatchObject({
      name: "Tricep Curl",
      type: "Strength",
      muscleGroup: "Arms",
      isCustom: true,
      userId: "user-1",
    });
  });
});

describe("GET /api/exercises", () => {
  beforeEach(() => {
    state.selectRows = [];
    state.selectWheres = [];
  });

  it("filters by owner for signed-in users and by built-in only for anonymous users", async () => {
    state.user = { id: "user-1" };
    await GET(new Request("http://localhost/api/exercises"));
    expect(state.selectWheres).toHaveLength(1);

    state.user = null;
    await GET(new Request("http://localhost/api/exercises"));
    expect(state.selectWheres).toHaveLength(2);
    // Anonymous and signed-in queries must differ: the signed-in one also matches the user's own rows.
    const signedIn = renderWhere(state.selectWheres[0]);
    const anonymous = renderWhere(state.selectWheres[1]);
    expect(anonymous).toContain("user_id");
    expect(anonymous).not.toContain("= ?");
    expect(signedIn).toContain("or");
  });
});
