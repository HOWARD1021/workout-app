import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import WorkoutSessionProvider from "@/components/WorkoutSessionProvider";
import { useWorkout } from "@/contexts/WorkoutContext";
import * as api from "@/lib/api";

const route = vi.hoisted(() => ({ pathname: "/log" }));
const auth = vi.hoisted(() => ({ userId: "user-1" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: { user: { id: auth.userId } }, isPending: false }),
}));
vi.mock("@/hooks/usePreviousExerciseData", () => ({
  usePreviousExerciseData: () => ({ getPrevious: () => "--", fetchForExercise: vi.fn() }),
}));
vi.mock("@/hooks/useWorkoutTemplates", () => ({
  useTemplateDetails: () => ({ exercises: [] }),
  useWorkoutTemplates: () => ({ templates: [], updateTemplateUsage: vi.fn() }),
}));

function WorkoutPage() {
  const { startWorkout, startRestTimer, restTimer, isWorkoutActive, setExerciseBlocks, updateSet } =
    useWorkout();
  return <>
    <button
      onClick={() => {
        startWorkout(null);
        setExerciseBlocks([
          {
            id: "block-1",
            exercise: {
              id: "exercise-1",
              name: "Bench Press",
              nameZh: null,
              type: "Strength",
              muscleGroup: "Chest",
              imageUrl: null,
              gifUrl: null,
              isCustom: false,
              createdAt: null,
              deletedAt: null,
            },
            sets: [{ set_order: 1, weight: null, reps: null, completed: false }],
          },
        ]);
        updateSet(0, 0, "weight", "50");
        startRestTimer(60);
      }}
    >
      start
    </button>
    <span>{isWorkoutActive ? "active" : "inactive"}</span>
    <span>remaining {restTimer}</span>
  </>;
}

beforeEach(() => {
  vi.useFakeTimers();
  route.pathname = "/log";
  auth.userId = "user-1";
  const storage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
  vi.spyOn(api.exercisesApi, "list").mockResolvedValue([]);
  vi.spyOn(api.workoutPreferencesApi, "get").mockResolvedValue({
    defaultRestSeconds: 90,
    defaultTemplateId: null,
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("keeps the workout and rest countdown running while browsing another page", async () => {
  const view = render(<WorkoutSessionProvider><WorkoutPage /></WorkoutSessionProvider>);
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(screen.getByRole("button", { name: "start" }));
  route.pathname = "/";
  view.rerender(<WorkoutSessionProvider><div>Dashboard</div></WorkoutSessionProvider>);
  expect(screen.getByRole("button", { name: /運動中/ })).toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByRole("button", { name: /運動中/ })).toHaveTextContent("休息 0:55");
  route.pathname = "/log";
  view.rerender(<WorkoutSessionProvider><WorkoutPage /></WorkoutSessionProvider>);
  expect(screen.getByText("active")).toBeInTheDocument();
  expect(screen.getByText("remaining 55")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /運動中/ })).not.toBeInTheDocument();
});

it("starts a fresh provider when the authenticated user changes", async () => {
  const view = render(<WorkoutSessionProvider><WorkoutPage /></WorkoutSessionProvider>);
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(screen.getByRole("button", { name: "start" }));
  expect(screen.getByText("active")).toBeInTheDocument();

  auth.userId = "user-2";
  view.rerender(<WorkoutSessionProvider><WorkoutPage /></WorkoutSessionProvider>);
  await act(async () => { await Promise.resolve(); });

  expect(screen.getByText("inactive")).toBeInTheDocument();
  expect(screen.getByText(/remaining/)).toHaveTextContent("remaining");
});
