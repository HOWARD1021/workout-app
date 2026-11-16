import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ExercisesPage from "@/app/exercises/page";
import TemplatesPage from "@/app/templates/page";
import TrainingReview from "@/components/TrainingReview";
import { WorkoutProvider, useWorkout } from "@/contexts/WorkoutContext";
import { exercisesApi, goalsApi, type Exercise, type TrainingReviewData } from "@/lib/api";
import { I18nProvider } from "@/lib/i18n";

vi.mock("next/navigation", () => ({
  usePathname: () => "/exercises",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/hooks/usePreviousExerciseData", () => ({
  usePreviousExerciseData: () => ({ getPrevious: () => "", fetchForExercise: vi.fn() }),
}));
vi.mock("@/hooks/useWorkoutTemplates", () => ({
  useWorkoutTemplates: () => ({
    templates: [],
    updateTemplateUsage: vi.fn(),
  }),
}));
vi.mock("@/lib/sfx", () => ({
  unlockSfx: vi.fn(),
  playRestEndSfx: vi.fn(),
}));

const strengthExercise: Exercise = {
  id: "squat",
  name: "Squat",
  nameZh: "深蹲",
  type: "Strength",
  muscleGroup: "Legs",
  imageUrl: null,
  gifUrl: null,
  isCustom: false,
  createdAt: null,
  deletedAt: null,
};

const auth = vi.hoisted(() => ({
  data: null as { user: { id: string } } | null,
  isPending: false,
}));
vi.mock("@/lib/auth-client", () => ({
  useSession: () => ({ data: auth.data, isPending: auth.isPending }),
}));

const emptyReview: TrainingReviewData = {
  activeGoal: null,
  state: "no-goal",
  currentWeekStart: "2026-11-16",
  weeklyGoalSet: null,
  weeklyProgress: [],
  progressSummary: undefined,
  growthCurve: [],
  milestones: [],
  timeline: [],
  supportingMetrics: {
    frequency: { value: 0, label: "本週訓練次數" },
    volume: { value: 0, label: "本週訓練量" },
  },
};

function CatalogReloadProbe() {
  const { reloadExercises } = useWorkout();

  return (
    <button
      onClick={async () => {
        await exercisesApi.create({
          name: "Belt Squat",
          type: "Strength",
          muscle_group: "Legs",
        });
        await reloadExercises();
      }}
    >
      create custom
    </button>
  );
}

describe("shared exercise catalog", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
    auth.data = null;
    auth.isPending = false;
    vi.spyOn(exercisesApi, "list").mockResolvedValue([strengthExercise]);
    vi.spyOn(goalsApi, "review").mockResolvedValue(emptyReview);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "/api/templates" || url === "/api/workouts") {
          return new Response("[]", { status: 200 });
        }
        return new Response("[]", { status: 200 });
      }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads one catalog for exercises, templates, and training review", async () => {
    render(
      <I18nProvider>
        <WorkoutProvider userId="catalog-user">
          <ExercisesPage />
          <TemplatesPage />
          <TrainingReview />
        </WorkoutProvider>
      </I18nProvider>,
    );

    expect(await screen.findByText("Squat")).toBeInTheDocument();
    expect(await screen.findByRole("option", { name: "深蹲" })).toBeInTheDocument();
    await waitFor(() => expect(exercisesApi.list).toHaveBeenCalledTimes(1));
  });

  it("loads the public catalog for a signed-out exercise page", async () => {
    render(
      <I18nProvider>
        <ExercisesPage />
      </I18nProvider>,
    );

    expect(await screen.findByText("Exercise Library")).toBeInTheDocument();
    expect(await screen.findByText("Squat")).toBeInTheDocument();
    expect(exercisesApi.list).toHaveBeenCalledTimes(1);
  });

  it("does not duplicate the provider request while auth is hydrating", () => {
    auth.isPending = true;
    render(
      <I18nProvider>
        <ExercisesPage />
      </I18nProvider>,
    );

    expect(screen.getByText("Loading...")).toBeInTheDocument();
    expect(exercisesApi.list).not.toHaveBeenCalled();
  });

  it("refreshes the shared catalog after a custom exercise is created", async () => {
    const customExercise: Exercise = {
      ...strengthExercise,
      id: "belt-squat",
      name: "Belt Squat",
      nameZh: null,
    };
    vi.mocked(exercisesApi.list)
      .mockResolvedValueOnce([strengthExercise])
      .mockResolvedValueOnce([strengthExercise, customExercise]);
    vi.spyOn(exercisesApi, "create").mockResolvedValue(customExercise);

    render(
      <I18nProvider>
        <WorkoutProvider userId="catalog-user">
          <CatalogReloadProbe />
          <ExercisesPage />
        </WorkoutProvider>
      </I18nProvider>,
    );

    expect(await screen.findByText("Squat")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "create custom" }));
    });

    expect(await screen.findByText("Belt Squat")).toBeInTheDocument();
    expect(exercisesApi.list).toHaveBeenCalledTimes(2);
  });

  it("keeps the refreshed catalog when the initial request resolves late", async () => {
    const customExercise: Exercise = {
      ...strengthExercise,
      id: "belt-squat",
      name: "Belt Squat",
      nameZh: null,
    };
    let resolveInitial!: (value: Exercise[]) => void;
    vi.mocked(exercisesApi.list)
      .mockImplementationOnce(() => new Promise(resolve => { resolveInitial = resolve; }))
      .mockResolvedValueOnce([strengthExercise, customExercise]);
    vi.spyOn(exercisesApi, "create").mockResolvedValue(customExercise);

    render(
      <I18nProvider>
        <WorkoutProvider userId="catalog-user">
          <CatalogReloadProbe />
          <ExercisesPage />
        </WorkoutProvider>
      </I18nProvider>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "create custom" }));
    });
    expect(await screen.findByText("Belt Squat")).toBeInTheDocument();

    await act(async () => resolveInitial([strengthExercise]));
    expect(screen.getByText("Belt Squat")).toBeInTheDocument();
  });

  it("selects the first strength exercise when training review loads before the catalog", async () => {
    let resolveCatalog!: (value: Exercise[]) => void;
    vi.mocked(exercisesApi.list).mockImplementationOnce(
      () => new Promise(resolve => { resolveCatalog = resolve; }),
    );

    render(
      <I18nProvider>
        <WorkoutProvider userId="catalog-user">
          <TrainingReview />
        </WorkoutProvider>
      </I18nProvider>,
    );

    expect(await screen.findByText("建立訓練目標")).toBeInTheDocument();
    await act(async () => resolveCatalog([strengthExercise]));

    await waitFor(() => {
      expect(screen.getByLabelText("追蹤動作")).toHaveValue("squat");
    });
    expect(screen.getByRole("button", { name: "建立 8 週目標" })).not.toBeDisabled();
  });
});
