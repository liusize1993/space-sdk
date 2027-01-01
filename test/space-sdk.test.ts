// 替代包自测：服务端协议、客户端代理、校验与错误信封。
import { describe, expect, test } from "bun:test";
import { createServer, defineAction, z, type ActionsModule } from "../src/index.ts";
import { createActionClient, setFailureNoticeText, spaceQueryClient } from "../src/client.ts";

const actions = {
  add: defineAction({
    description: "两数相加",
    request: z.object({ a: z.number(), b: z.number() }),
    response: z.object({ sum: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<{ base: number }>();
      ctx.invalidateQueries();
      return { sum: db.base + args.a + args.b };
    },
  }),
} satisfies ActionsModule;

describe("space-sdk 空间外替代", () => {
  test("客户端经服务端往返，db 注入生效", async () => {
    const handler = createServer(actions, { db: () => ({ base: 100 }) });
    const api = createActionClient<typeof actions>({
      url: "http://local/actions",
      fetch: (async (url: string, init: RequestInit) =>
        handler(new Request(url, init))) as typeof fetch,
    });
    expect(await api.add({ a: 1, b: 2 })).toEqual({ sum: 103 });
  });

  test("请求校验失败返回 400 信封，客户端抛失败文案", async () => {
    const handler = createServer(actions, { db: () => ({ base: 0 }) });
    setFailureNoticeText("请求失败");
    const api = createActionClient<typeof actions>({
      url: "http://local/actions",
      fetch: (async (url: string, init: RequestInit) =>
        handler(new Request(url, init))) as typeof fetch,
    });
    await expect(api.add({ a: "x" as never, b: 1 })).rejects.toThrow("请求失败");
  });

  test("未知动作 404，spaceQueryClient 可用", async () => {
    const handler = createServer(actions);
    const res = await handler(
      new Request("http://local/actions", {
        method: "POST",
        body: JSON.stringify({ action: "nope", args: {} }),
      }),
    );
    expect(res.status).toBe(404);
    expect(spaceQueryClient).toBeDefined();
  });
});
