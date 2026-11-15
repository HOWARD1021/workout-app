import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkoutProvider, useWorkout } from "@/contexts/WorkoutContext";
import { exercisesApi, templatesApi, workoutPreferencesApi } from "@/lib/api";

vi.mock("next/navigation", () => ({ usePathname: () => "/log", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/usePreviousExerciseData", () => ({ usePreviousExerciseData: () => ({ getPrevious: () => "", fetchForExercise: vi.fn() }) }));
vi.mock("@/hooks/useWorkoutTemplates", () => ({ useTemplateDetails: () => ({ exercises: [] }), useWorkoutTemplates: () => ({ templates: [], updateTemplateUsage: vi.fn() }) }));
vi.mock("@/lib/sfx", () => ({ unlockSfx: vi.fn(), playRestEndSfx: vi.fn() }));
function Probe() {
  const w = useWorkout();
  return <><output data-testid="state">{JSON.stringify({ rest: w.defaultRestTime, template: w.templateId, names: w.exerciseBlocks.map(b => b.exercise.name), active: w.isWorkoutActive })}</output>
    <button onClick={() => w.startWorkout()}>default</button><button onClick={() => w.startWorkout("explicit")}>explicit</button><button onClick={() => w.startWorkout(null)}>blank</button>
    <button onClick={() => w.setDefaultRestTime(30)}>rest</button><button onClick={w.discardWorkout}>discard</button></>;
}
const state = () => JSON.parse(screen.getByTestId("state").textContent!);
const details = [2, 1].map(n => ({ id: `te${n}`, exerciseId: `e${n}`, orderIndex: n, defaultSets: 1, defaultReps: 8, defaultWeight: 10, exercise: { id: `e${n}`, name: `Exercise ${n}`, nameZh: null, type: "Strength", muscleGroup: "Legs", imageUrl: null, gifUrl: null } }));
describe("帳號預設與新訓練", () => {
  beforeEach(() => {
    const data = new Map<string,string>();
    vi.stubGlobal("localStorage", { getItem: (k:string) => data.get(k) ?? null, setItem: (k:string,v:string) => data.set(k,v), removeItem:(k:string)=>data.delete(k) });
    vi.spyOn(exercisesApi,"list").mockResolvedValue([]);
    vi.spyOn(workoutPreferencesApi,"get").mockResolvedValue({ defaultRestSeconds: 120, defaultTemplateId: "preferred" });
    vi.spyOn(templatesApi,"get").mockResolvedValue(details);
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  it("套用偏好休息與依 orderIndex 排序的模板動作", async () => {
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    fireEvent.click(screen.getByText("default"));
    await waitFor(() => expect(state().names).toEqual(["Exercise 1", "Exercise 2"]));
    expect(state()).toMatchObject({rest:120,template:"preferred"});
  });
  it("明確模板及明確空白優先，每次開始重新讀帳號預設", async () => {
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    fireEvent.click(screen.getByText("explicit"));
    await waitFor(()=>expect(templatesApi.get).toHaveBeenCalledWith("explicit"));
    await waitFor(()=>expect(state().rest).toBe(120));
    fireEvent.click(screen.getByText("discard"));fireEvent.click(screen.getByText("blank"));
    await waitFor(()=>expect(workoutPreferencesApi.get).toHaveBeenCalledTimes(2));
    expect(state()).toMatchObject({template:null,names:[]});
  });
  it.each(["preferences", "template"])("%s 讀取失敗回退空白與90秒", async failure => {
    if(failure === "preferences") vi.mocked(workoutPreferencesApi.get).mockRejectedValue(new Error("offline"));
    else vi.mocked(templatesApi.get).mockRejectedValue(new Error("missing"));
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    await act(async()=>fireEvent.click(screen.getByText("default")));
    expect(state()).toMatchObject({rest:90,template:null,names:[]});
  });
  it("遲到結果不覆寫當次休息選擇或放棄後狀態", async () => {
    let resolve!: (v:{defaultRestSeconds:number;defaultTemplateId:null})=>void;
    vi.mocked(workoutPreferencesApi.get).mockImplementation(()=>new Promise(r=>{resolve=r;}));
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    fireEvent.click(screen.getByText("default"));fireEvent.click(screen.getByText("rest"));
    await act(async()=>resolve({defaultRestSeconds:180,defaultTemplateId:null}));
    expect(state().rest).toBe(30);
    fireEvent.click(screen.getByText("default"));fireEvent.click(screen.getByText("discard"));
    await act(async()=>resolve({defaultRestSeconds:180,defaultTemplateId:null}));
    expect(state()).toMatchObject({active:false,template:null,names:[]});
  });
  it("偏好停滯時明確模板立即載入，遲到偏好不覆寫當次休息選擇", async () => {
    vi.useFakeTimers();
    let resolve!: (value: { defaultRestSeconds: number; defaultTemplateId: string }) => void;
    vi.mocked(workoutPreferencesApi.get).mockImplementation(() => new Promise(r => { resolve = r; }));
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    await act(async () => fireEvent.click(screen.getByText("explicit")));
    expect(state()).toMatchObject({ template: "explicit", names: ["Exercise 1", "Exercise 2"], rest: 90 });
    fireEvent.click(screen.getByText("rest"));
    await act(async () => vi.advanceTimersByTimeAsync(1500));
    await act(async () => resolve({ defaultRestSeconds: 180, defaultTemplateId: "preferred" }));
    expect(state()).toMatchObject({ template: "explicit", names: ["Exercise 1", "Exercise 2"], rest: 30 });
  });
  it("偏好停滯有界回退，逾時後回應不套用模板或休息秒數", async () => {
    vi.useFakeTimers();
    let resolve!: (value: { defaultRestSeconds: number; defaultTemplateId: string }) => void;
    vi.mocked(workoutPreferencesApi.get).mockImplementation(() => new Promise(r => { resolve = r; }));
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    await act(async () => fireEvent.click(screen.getByText("default")));
    await act(async () => vi.advanceTimersByTimeAsync(1500));
    await act(async () => resolve({ defaultRestSeconds: 180, defaultTemplateId: "preferred" }));
    expect(state()).toMatchObject({ template: null, names: [], rest: 90 });
    expect(templatesApi.get).not.toHaveBeenCalled();
  });
  it.each([true, false])("無效明確模板回退 90 秒，模板先失敗=%s", async templateFirst => {
    let resolve!: (value: { defaultRestSeconds: number; defaultTemplateId: null }) => void;
    let rejectTemplate!: (reason: Error) => void;
    vi.mocked(workoutPreferencesApi.get).mockImplementation(() => new Promise(r => { resolve = r; }));
    vi.mocked(templatesApi.get).mockImplementation(() => new Promise((_, reject) => { rejectTemplate = reject; }));
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    fireEvent.click(screen.getByText("explicit"));
    const preferences = () => act(async () => resolve({ defaultRestSeconds: 120, defaultTemplateId: null }));
    const failure = () => act(async () => rejectTemplate(new Error("missing")));
    if (templateFirst) { await failure(); await preferences(); }
    else { await preferences(); await failure(); }
    expect(state()).toMatchObject({ template: null, names: [], rest: 90 });
  });
  it("無效明確模板仍保留當次明確休息選擇", async () => {
    vi.mocked(templatesApi.get).mockRejectedValue(new Error("missing"));
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    await act(async () => {
      fireEvent.click(screen.getByText("explicit"));
      fireEvent.click(screen.getByText("rest"));
    });
    expect(state()).toMatchObject({ template: null, names: [], rest: 30 });
  });
  it("恢復既有格式時不讀取或套用偏好", async () => {
    localStorage.setItem("workout-active-session:a",JSON.stringify({exerciseBlocks:[], startTimeISO:new Date().toISOString(),templateId:"restored",submissionId:"same"}));
    render(<WorkoutProvider userId="a"><Probe /></WorkoutProvider>);
    await waitFor(()=>expect(state().template).toBe("restored"));
    expect(workoutPreferencesApi.get).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem("workout-active-session:a")!)).toMatchObject({templateId:"restored",submissionId:"same"});
  });
});
