import { afterEach, expect, it, vi } from "vitest";
import { api, ApiProblem } from "./api";

afterEach(() => vi.unstubAllGlobals());

it.each(["", "null", '{"ok":', "<html>offline</html>"])("never treats an unreadable success as confirmation (%s)", async (text) => {
  vi.stubGlobal("fetch", async () => new Response(text));
  await expect(api("/api/order", {})).rejects.toMatchObject({ status: 0 });
});

it("keeps the server's reason for a refused time", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "Please choose again.", refreshTimes: true }, { status: 409 }));
  await expect(api("/api/order", {})).rejects.toMatchObject({ status: 409, message: "Please choose again.", data: { refreshTimes: true } });
});

it("passes private headers and an abort signal without putting them in the URL", async () => {
  const controller = new AbortController();
  const request = vi.fn().mockRejectedValue(new Error("aborted"));
  vi.stubGlobal("fetch", request);
  const headers = { "X-Order-Key": "private" };
  await expect(api("/api/order/TEST", undefined, headers, controller.signal)).rejects.toBeInstanceOf(ApiProblem);
  expect(request).toHaveBeenCalledWith("/api/order/TEST", expect.objectContaining({ method: "GET", headers, signal: controller.signal }));
});
