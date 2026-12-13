import { beforeEach, expect, it, vi } from "vitest";
import { changeSetStatus } from "@/features/training-sets/actions";
import { IDLE_ACTION_STATE } from "@/lib/action-result";
const mock = vi.hoisted(() => ({ workspace: vi.fn(), client: vi.fn() }));
vi.mock("@/features/problems/lib/coach-context", () => ({ getCoachWorkspace: mock.workspace }));
vi.mock("@/lib/supabase/server", () => ({ createServerClient: mock.client }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(url);
  },
}));

const id = "55555555-5555-4555-8555-555555555555";
const row = { id, updated_at: "2026-01-01" };
const query = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  in: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
};
function submit(intent = "archive", setId = id) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ id: setId, intent, page: "2", q: "abc" }))
    data.set(key, value);
  return changeSetStatus(IDLE_ACTION_STATE, data);
}
beforeEach(() => {
  vi.clearAllMocks();
  query.maybeSingle.mockReset();
  mock.workspace.mockResolvedValue({ org: { id: "org" }, userId: "owner" });
  mock.client.mockResolvedValue({ schema: () => ({ from: () => query }) });
});
it("rejects malformed ids and unknown intents before access", async () => {
  expect(await submit("delete")).toMatchObject({ status: "error" });
  expect(await submit("archive", "invalid")).toMatchObject({ status: "error" });
  expect(mock.client).not.toHaveBeenCalled();
});
it("requires a coach workspace", async () => {
  mock.workspace.mockResolvedValue(null);
  expect(await submit()).toMatchObject({ status: "error" });
  expect(mock.client).not.toHaveBeenCalled();
});
it("rejects missing or inaccessible sets", async () => {
  query.maybeSingle.mockResolvedValueOnce({ data: null });
  expect(await submit()).toMatchObject({ status: "error" });
  expect(query.eq.mock.calls).toEqual([
    ["id", id],
    ["org_id", "org"],
    ["owner_id", "owner"],
    ["status", "active"],
  ]);
  expect(query.update).not.toHaveBeenCalled();
});
it.each(["approved", "pending_review"])("blocks %s publications", async (status) => {
  query.maybeSingle
    .mockResolvedValueOnce({ data: row })
    .mockResolvedValueOnce({ data: { status } });
  expect(await submit()).toMatchObject({ status: "error" });
  expect(query.in).toHaveBeenCalledWith("status", ["approved", "pending_review"]);
  expect(query.update).not.toHaveBeenCalled();
});
it.each(["archive", "restore"])("applies scoped %s and preserves filters", async (intent) => {
  const restore = intent === "restore";
  query.maybeSingle.mockResolvedValueOnce({ data: row });
  if (!restore) query.maybeSingle.mockResolvedValueOnce({ data: null });
  query.maybeSingle.mockResolvedValueOnce({ data: { id } });
  await expect(submit(intent)).rejects.toThrow(
    "/coach/training-sets?" + (restore ? "trash=1&" : "") + "q=abc&page=2&ok=",
  );
  expect(query.update).toHaveBeenCalledWith({ status: restore ? "active" : "archived" });
  expect(query.eq.mock.calls.slice(-5)).toEqual([
    ["id", id],
    ["org_id", "org"],
    ["owner_id", "owner"],
    ["status", restore ? "archived" : "active"],
    ["updated_at", row.updated_at],
  ]);
});
it("reports concurrent changes", async () => {
  query.maybeSingle.mockResolvedValueOnce({ data: row }).mockResolvedValue({ data: null });
  expect(await submit()).toMatchObject({
    status: "error",
    message: expect.stringContaining("发生变化"),
  });
});
