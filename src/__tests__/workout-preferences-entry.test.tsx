import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LogPage from "@/app/log/page";
import { WorkoutProvider, useWorkout } from "@/contexts/WorkoutContext";
import { I18nProvider } from "@/lib/i18n";
import { exercisesApi, templatesApi, workoutPreferencesApi } from "@/lib/api";

const navigation = vi.hoisted(() => ({ path: "/log", query: "", push: vi.fn(), replace: vi.fn() }));
const templateState = vi.hoisted(() => ({
  templates: [] as Array<{
    id: string;
    name: string;
    muscleGroup: string;
    isFavorite: boolean;
    exercise_count: number;
  }>,
  updateTemplateUsage: vi.fn(),
  createTemplate: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.path,
  useRouter: () => ({ push: navigation.push, replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.query),
}));
vi.mock("@/lib/auth-client", () => ({ useSession: () => ({ data: { user: { id: "entry-user" } }, isPending: false }) }));
vi.mock("@/hooks/usePreviousExerciseData", () => ({ usePreviousExerciseData: () => ({ getPrevious: () => "", fetchForExercise: vi.fn() }) }));
vi.mock("@/hooks/useWorkoutTemplates", () => ({
  useTemplateDetails: () => ({ exercises: [] }),
  useWorkoutTemplates: () => ({
    templates: templateState.templates,
    loading: false,
    updateTemplateUsage: templateState.updateTemplateUsage,
    createTemplate: templateState.createTemplate,
  }),
}));
vi.mock("@/lib/sfx", () => ({ unlockSfx: vi.fn(), playRestEndSfx: vi.fn() }));
vi.mock("@/components/WorkoutComplete", () => ({ default: () => <p>完成</p> }));
vi.mock("@/components/WorkoutLogger", () => ({ default: function Logger() {
  const workout = useWorkout();
  return <output data-testid="workout">{JSON.stringify({ template: workout.templateId, rest: workout.defaultRestTime, names: workout.exerciseBlocks.map(block => block.exercise.name) })}</output>;
} }));
function HomeStart({ template }: { template: string | null }) {
  const workout = useWorkout();
  return <button onClick={() => workout.startWorkout(template)}>開始</button>;
}
const state = () => JSON.parse(screen.getByTestId("workout").textContent!);
let originalScrollIntoView: HTMLElement["scrollIntoView"] | undefined;
const renderLogPage = () =>
  render(
    <I18nProvider>
      <WorkoutProvider userId="entry-user">
        <LogPage />
      </WorkoutProvider>
    </I18nProvider>
  );
const details = [2, 1].map(orderIndex => ({
  id: `detail-${orderIndex}`, exerciseId: `exercise-${orderIndex}`, orderIndex,
  defaultSets: 1, defaultWeight: 10, defaultReps: 8,
  exercise: { id: `exercise-${orderIndex}`, name: `動作 ${orderIndex}`, nameZh: null, type: "Strength", muscleGroup: "Legs", imageUrl: null, gifUrl: null },
}));

describe("訓練入口與帳號預設", () => {
  beforeEach(() => {
    originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
      configurable: true,
      value: vi.fn(),
    });
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });
    navigation.path = "/log";
    navigation.query = "";
    templateState.templates = [];
    templateState.updateTemplateUsage.mockReset();
    templateState.createTemplate.mockReset();
    vi.spyOn(exercisesApi, "list").mockResolvedValue([]);
    vi.spyOn(workoutPreferencesApi, "get").mockResolvedValue({ defaultRestSeconds: 120, defaultTemplateId: "preferred" });
    vi.spyOn(templatesApi, "get").mockResolvedValue(details);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (originalScrollIntoView) {
      Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
        configurable: true,
        value: originalScrollIntoView,
      });
    } else {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  });

  it("直接開啟 log 時套用預設模板、動作順序與休息秒數", async () => {
    renderLogPage();
    await waitFor(() => expect(state()).toEqual({ template: "preferred", rest: 120, names: ["動作 1", "動作 2"] }));
  });
  it("網址明確指定的模板優先", async () => {
    navigation.query = "template=explicit";
    renderLogPage();
    await waitFor(() => expect(state().names).toHaveLength(2));
    expect(state()).toMatchObject({ template: "explicit", rest: 120 });
    expect(templatesApi.get).toHaveBeenCalledWith("explicit");
  });
  it("從選單選到無法載入的菜單時仍顯示選單與錯誤", async () => {
    templateState.templates = [{
      id: "missing",
      name: "無法載入的菜單",
      muscleGroup: "Back",
      isFavorite: false,
      exercise_count: 1,
    }];
    vi.mocked(workoutPreferencesApi.get).mockResolvedValue({
      defaultRestSeconds: 90,
      defaultTemplateId: null,
    });
    vi.mocked(templatesApi.get).mockRejectedValue(new Error("not found"));

    renderLogPage();
    fireEvent.click(await screen.findByRole("button", { name: /無法載入的菜單/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /This plan could not be loaded|此菜單無法載入/
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
  it("從訓練選單建立菜單時保存選取的動作與預設組次", async () => {
    vi.mocked(exercisesApi.list).mockResolvedValue([{
      id: "custom-exercise",
      name: "Bench Press",
      nameZh: null,
      type: "Strength",
      muscleGroup: "Chest",
      imageUrl: null,
      gifUrl: null,
      isCustom: false,
      createdAt: null,
      deletedAt: null,
    }]);
    vi.mocked(workoutPreferencesApi.get).mockResolvedValue({
      defaultRestSeconds: 90,
      defaultTemplateId: null,
    });
    templateState.createTemplate.mockResolvedValue("created-template");

    renderLogPage();
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", {
      name: /Create a custom workout plan|建立自訂訓練菜單/,
    }));
    fireEvent.change(await screen.findByLabelText("模板名稱 *"), {
      target: { value: "我的胸日" },
    });
    fireEvent.click(screen.getByRole("button", { name: "新增動作" }));
    fireEvent.click(screen.getAllByRole("combobox")[1]);
    fireEvent.click(await screen.findByRole("option", { name: "Bench Press" }));
    fireEvent.click(screen.getByRole("button", { name: "儲存模板" }));

    await waitFor(() => expect(templateState.createTemplate).toHaveBeenCalledWith(
      "我的胸日",
      [{
        exercise_id: "custom-exercise",
        default_sets: 3,
        default_reps: 10,
      }],
      "",
      false,
      ""
    ));
  });
  it.each([null, "explicit"])("首頁選擇 %s 後立即導頁仍保留明確選擇與偏好休息", async template => {
    let resolvePreferences!: (value: { defaultRestSeconds: number; defaultTemplateId: string }) => void;
    vi.mocked(workoutPreferencesApi.get).mockImplementation(() => new Promise(resolve => { resolvePreferences = resolve; }));
    navigation.path = "/";
    const home = render(<WorkoutProvider userId="entry-user"><HomeStart template={template} /></WorkoutProvider>);
    fireEvent.click(screen.getByText("開始"));
    home.unmount();
    navigation.path = "/log";
    navigation.query = template ? `template=${template}` : "";
    renderLogPage();
    await waitFor(() => expect(workoutPreferencesApi.get).toHaveBeenCalled());
    await act(async () => resolvePreferences({ defaultRestSeconds: 180, defaultTemplateId: "preferred" }));
    await waitFor(() => expect(state().rest).toBe(180));
    expect(state().template).toBe(template);
    await waitFor(() => expect(state().names).toEqual(template ? ["動作 1", "動作 2"] : []));
  });
  it("已有 active workout 時保留原復原格式及動作", async () => {
    const saved = { exerciseBlocks: [], startTimeISO: new Date().toISOString(), templateId: "restored", submissionId: "unchanged" };
    localStorage.setItem("workout-active-session:entry-user", JSON.stringify(saved));
    renderLogPage();
    await waitFor(() => expect(state().template).toBe("restored"));
    expect(workoutPreferencesApi.get).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem("workout-active-session:entry-user")!)).toEqual(saved);
  });
});
