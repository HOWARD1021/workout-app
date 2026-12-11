import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LogPage from "@/app/log/page";
import { WorkoutProvider, useWorkout } from "@/contexts/WorkoutContext";
import {
  analyticsApi,
  exercisesApi,
  templatesApi,
  workoutPreferencesApi,
  workoutsApi,
} from "@/lib/api";
import { I18nProvider } from "@/lib/i18n";

const navigation = vi.hoisted(() => ({ pathname: "/log", push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push, replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: { user: { id: "timer-user" } }, isPending: false }),
}));
vi.mock("@/hooks/usePreviousExerciseData", () => ({
  usePreviousExerciseData: () => ({ getPrevious: () => "", fetchForExercise: vi.fn() }),
}));
vi.mock("@/hooks/useWorkoutTemplates", () => ({
  useTemplateDetails: () => ({ exercises: [] }),
  useWorkoutTemplates: () => ({ templates: [], updateTemplateUsage: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const STORAGE_KEY = "workout-active-session:timer-user";

const templateExercise = {
  id: "exercise-1",
  name: "Bench Press",
  nameZh: "臥推",
  type: "Strength",
  muscleGroup: "Chest",
  imageUrl: null,
  gifUrl: null,
  isCustom: false,
  createdAt: null,
  deletedAt: null,
};

const templateDetails = (weight: number | null, reps: number | null) => [
  {
    id: "detail-1",
    exerciseId: "exercise-1",
    orderIndex: 1,
    defaultSets: 1,
    defaultWeight: weight,
    defaultReps: reps,
    exercise: templateExercise,
  },
];

function TimerProbe() {
  const workout = useWorkout();
  return (
    <output data-testid="timer-state">
      {JSON.stringify({
        active: workout.isWorkoutActive,
        startTime: workout.startTime?.toISOString() ?? null,
        elapsedTime: workout.elapsedTime,
        template: workout.templateId,
        names: workout.exerciseBlocks.map((block) => block.exercise.name),
        summary: workout.completedSummary !== null,
      })}
    </output>
  );
}

function TimerActions() {
  const workout = useWorkout();
  return (
    <>
      <TimerProbe />
      <button onClick={() => workout.startWorkout("template-1")}>begin</button>
      <button onClick={() => workout.startWorkout(null)}>blank</button>
      <button onClick={() => void workout.addExercise(templateExercise)}>exercise</button>
      <button onClick={() => workout.updateSet(0, 0, "weight", "50")}>weight</button>
      <button onClick={() => workout.updateSet(0, 0, "reps", "8")}>reps</button>
      <button onClick={() => workout.toggleSetComplete(0, 0)}>complete</button>
      <button onClick={() => void workout.finishWorkout()}>finish</button>
    </>
  );
}

function DashboardStart() {
  const workout = useWorkout();
  return <button onClick={() => workout.startWorkout("template-1")}>pick-template</button>;
}

const timerState = () => JSON.parse(screen.getByTestId("timer-state").textContent!);

async function flushEffects(times = 3) {
  for (let i = 0; i < times; i += 1) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

async function waitForState(predicate: () => boolean, message: string) {
  for (let i = 0; i < 20; i += 1) {
    if (predicate()) return;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
  throw new Error(message);
}

async function waitForTemplate() {
  await waitForState(() => timerState().names.length === 1, "template did not load");
  expect(timerState().names).toEqual(["Bench Press"]);
}

describe("lazy workout timer start", () => {
  beforeEach(() => {
    navigation.pathname = "/log";
    navigation.push.mockClear();
    navigation.replace.mockClear();
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
      clear: () => storage.clear(),
    });
    vi.spyOn(exercisesApi, "list").mockResolvedValue([templateExercise]);
    vi.spyOn(workoutPreferencesApi, "get").mockResolvedValue({
      defaultRestSeconds: 90,
      defaultTemplateId: null,
    });
    vi.spyOn(templatesApi, "get").mockResolvedValue(templateDetails(null, null));
    vi.spyOn(analyticsApi, "prs").mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("opens the selector on /log without a default instead of starting a free workout", async () => {
    vi.useFakeTimers();
    const view = render(
      <I18nProvider>
        <WorkoutProvider userId="timer-user">
          <LogPage />
          <TimerProbe />
        </WorkoutProvider>
      </I18nProvider>
    );

    await flushEffects();
    await waitForState(() => Boolean(screen.queryByRole("dialog")), "template selector did not open");
    expect(timerState()).toMatchObject({ active: false, startTime: null, elapsedTime: 0 });
    expect(screen.queryByRole("button", { name: "Finish" })).not.toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    navigation.pathname = "/";
    view.rerender(
      <I18nProvider>
        <WorkoutProvider userId="timer-user">
          <TimerProbe />
        </WorkoutProvider>
      </I18nProvider>
    );
    expect(screen.queryByRole("button", { name: /運動中/ })).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000 + 60 * 1000);
    });
    expect(screen.queryByRole("heading", { name: "還在訓練嗎？" })).not.toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("keeps a loaded template unstarted until the first weight or reps input", async () => {
    vi.useFakeTimers();
    render(
      <WorkoutProvider userId="timer-user">
        <TimerActions />
      </WorkoutProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByText("begin"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await waitForTemplate();
    expect(timerState()).toMatchObject({ startTime: null, elapsedTime: 0 });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    act(() => fireEvent.click(screen.getByText("weight")));
    const started = timerState();
    expect(started.startTime).toEqual(expect.any(String));
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.startTimeISO).toBe(started.startTime);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(timerState().elapsedTime).toBeGreaterThanOrEqual(2);
  });

  it("starts when a template set is completed without typing", async () => {
    vi.useFakeTimers();
    vi.mocked(templatesApi.get).mockResolvedValue(templateDetails(40, 10));
    render(
      <WorkoutProvider userId="timer-user">
        <TimerActions />
      </WorkoutProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByText("begin"));
      await Promise.resolve();
    });
    await waitForTemplate();
    expect(timerState().startTime).toBeNull();

    act(() => fireEvent.click(screen.getByText("complete")));
    expect(timerState().startTime).toEqual(expect.any(String));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).startTimeISO).toBe(
      timerState().startTime
    );
  });

  it("starts from a reps-only entry", async () => {
    vi.useFakeTimers();
    render(
      <WorkoutProvider userId="timer-user">
        <TimerActions />
      </WorkoutProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByText("begin"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await waitForTemplate();
    expect(timerState().startTime).toBeNull();

    act(() => fireEvent.click(screen.getByText("reps")));
    expect(timerState().startTime).toEqual(expect.any(String));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).startTimeISO).toBe(
      timerState().startTime
    );
  });

  it("does not start when an exercise is added without any set entry", async () => {
    vi.useFakeTimers();
    render(
      <WorkoutProvider userId="timer-user">
        <TimerActions />
      </WorkoutProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByText("blank"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      fireEvent.click(screen.getByText("exercise"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await waitForState(() => timerState().names.length === 1, "exercise was not added");

    expect(timerState()).toMatchObject({ startTime: null, elapsedTime: 0 });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("loads a dashboard template after a bare log visit showed the selector", async () => {
    vi.useFakeTimers();
    const view = render(
      <I18nProvider>
        <WorkoutProvider userId="timer-user">
          <LogPage />
          <TimerProbe />
        </WorkoutProvider>
      </I18nProvider>
    );

    await flushEffects();
    await waitForState(() => Boolean(screen.queryByRole("dialog")), "template selector did not open");
    expect(timerState()).toMatchObject({ active: false, startTime: null, elapsedTime: 0 });

    navigation.pathname = "/";
    view.rerender(
      <I18nProvider>
        <WorkoutProvider userId="timer-user">
          <DashboardStart />
          <TimerProbe />
        </WorkoutProvider>
      </I18nProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByText("pick-template"));
      await vi.advanceTimersByTimeAsync(0);
    });

    navigation.pathname = "/log";
    view.rerender(
      <I18nProvider>
        <WorkoutProvider userId="timer-user">
          <LogPage />
          <TimerProbe />
        </WorkoutProvider>
      </I18nProvider>
    );
    await waitForTemplate();
    expect(timerState()).toMatchObject({ startTime: null, elapsedTime: 0 });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("keeps an unstarted workout when returning to /log without a new start", async () => {
    vi.useFakeTimers();
    const view = render(
      <I18nProvider>
        <WorkoutProvider userId="timer-user">
          <TimerActions />
        </WorkoutProvider>
      </I18nProvider>
    );

    await act(async () => {
      fireEvent.click(screen.getByText("blank"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      fireEvent.click(screen.getByText("exercise"));
      await vi.advanceTimersByTimeAsync(0);
    });
    await waitForState(() => timerState().names.length === 1, "exercise was not added");

    navigation.pathname = "/";
    view.rerender(
      <I18nProvider>
        <WorkoutProvider userId="timer-user">
          <TimerProbe />
        </WorkoutProvider>
      </I18nProvider>
    );

    navigation.pathname = "/log";
    view.rerender(
      <I18nProvider>
        <WorkoutProvider userId="timer-user">
          <LogPage />
          <TimerProbe />
        </WorkoutProvider>
      </I18nProvider>
    );
    await flushEffects();

    expect(timerState().names).toEqual(["Bench Press"]);
    expect(timerState().startTime).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("does not save a workout that was never started", async () => {
    vi.useFakeTimers();
    const prsLookup = vi.spyOn(analyticsApi, "prs");
    const create = vi.spyOn(workoutsApi, "create");
    render(
      <WorkoutProvider userId="timer-user">
        <TimerActions />
      </WorkoutProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByText("begin"));
      await Promise.resolve();
    });
    await waitForTemplate();

    await act(async () => {
      fireEvent.click(screen.getByText("finish"));
      await Promise.resolve();
    });
    expect(create).not.toHaveBeenCalled();
    expect(prsLookup).not.toHaveBeenCalled();
    expect(timerState().startTime).toBeNull();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("saves started_at from the real start and resets the timer after finishing", async () => {
    vi.useFakeTimers();
    vi.mocked(templatesApi.get).mockResolvedValue(templateDetails(40, 10));
    const create = vi.spyOn(workoutsApi, "create").mockResolvedValue({
      id: "workout-1",
      templateId: null,
      startedAt: "2026-12-06T12:00:00.000Z",
      endedAt: "2026-12-06T12:10:00.000Z",
      note: null,
      createdAt: null,
      deletedAt: null,
    });
    render(
      <WorkoutProvider userId="timer-user">
        <TimerActions />
      </WorkoutProvider>
    );
    await act(async () => {
      fireEvent.click(screen.getByText("begin"));
      await Promise.resolve();
    });
    await waitForTemplate();
    act(() => fireEvent.click(screen.getByText("weight")));
    const startedAt = timerState().startTime;

    await act(async () => {
      fireEvent.click(screen.getByText("complete"));
      await Promise.resolve();
    });
    await act(async () => {
      fireEvent.click(screen.getByText("finish"));
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].started_at).toBe(startedAt);
    await waitForState(() => timerState().summary === true, "summary did not arrive");
    expect(timerState()).toMatchObject({ startTime: null, elapsedTime: 0 });
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
