// Muse 空间动作接口的空间外替代实现（clean-room，按公开使用面重写）。
// 空间内由 Muse 运行时提供 @hatch/space-sdk；空间外用本包，
// 配合 npm 别名把 "@hatch/space-sdk" 指向本包，源码引用不用改。
import { z } from "zod";

export { z };

/** 动作处理上下文：数据库与缓存失效由宿主注入。 */
export interface Ctx {
  /** 返回宿主提供的数据库实例（通常是 drizzle 实例），泛型为表结构。 */
  db<TSchema = unknown>(): TSchema;
  /** 通知前端查询失效；空间外默认空操作，可由宿主接自己的推送。 */
  invalidateQueries(): void;
  /** 空间内可唤起 Muse 任务；空间外无此能力，调用会抛错，除非宿主注入。 */
  agent: {
    spawnTask(prompt: string, options?: { dedupeKey?: string }): Promise<unknown>;
  };
}

/** 单个动作定义。 */
export interface ActionDef<TRequest = unknown, TResponse = unknown> {
  description?: string;
  request: z.ZodType<TRequest>;
  response?: z.ZodType<TResponse>;
  handler: (ctx: Ctx, args: TRequest) => Promise<TResponse> | TResponse;
}

/** 动作模块：动作名到动作定义的映射，也是客户端类型的来源。 */
export type ActionsModule = Record<string, ActionDef<any, any>>;

/** 定义一个动作：请求/响应 schema 与处理函数写在一起。 */
export function defineAction<TRequest, TResponse>(
  def: ActionDef<TRequest, TResponse>,
): ActionDef<TRequest, TResponse> {
  return def;
}

/** 由动作模块推导客户端形状：每个动作变成 (args) => Promise<response>。 */
export type ActionClient<TActions extends ActionsModule> = {
  [K in keyof TActions]: TActions[K] extends ActionDef<infer TReq, infer TRes>
    ? (args: TReq) => Promise<TRes>
    : never;
};

export interface ServerOptions {
  /** 数据库工厂，ctx.db() 调用它；不传则 ctx.db() 抛错。 */
  db?: () => unknown;
  /** 缓存失效回调；不传为空操作。 */
  invalidateQueries?: () => void;
  /** 宿主自己的 agent 实现；不传则 ctx.agent.spawnTask 抛错。 */
  agent?: Ctx["agent"];
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * 创建动作服务器：返回 fetch 风格处理函数。
 * 协议与空间内一致：POST {action, args} 到任意路径（客户端默认 ./actions），
 * 成功直接返回处理函数的返回值 JSON，失败返回 {error} 信封。
 */
export function createServer<TActions extends ActionsModule>(
  actions: TActions,
  options: ServerOptions = {},
): (request: Request) => Promise<Response> {
  const ctx: Ctx = {
    db: <TSchema = unknown>(): TSchema => {
      if (!options.db) throw new Error("space-sdk: 未注入数据库，请给 createServer 传 db 工厂");
      return options.db() as TSchema;
    },
    invalidateQueries: () => options.invalidateQueries?.(),
    agent: options.agent ?? {
      spawnTask: async () => {
        throw new Error("space-sdk: 空间外没有 Muse agent，ctx.agent.spawnTask 不可用");
      },
    },
  };

  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
    let body: { action?: unknown; args?: unknown };
    try {
      body = (await request.json()) as typeof body;
    } catch {
      return json({ error: "Invalid JSON body" }, 400);
    }
    const name = typeof body.action === "string" ? body.action : "";
    const action = actions[name];
    if (!action) return json({ error: `Action '${name}' not found` }, 404);

    const parsed = action.request.safeParse(body.args ?? {});
    if (!parsed.success) {
      return json(
        {
          error: "Validation failed",
          details: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
        400,
      );
    }
    try {
      const result = await action.handler(ctx, parsed.data);
      if (action.response) {
        const checked = action.response.safeParse(result);
        if (!checked.success) return json({ error: "Response validation failed" }, 500);
        return json(checked.data);
      }
      return json(result ?? null);
    } catch (error) {
      return json(
        { error: error instanceof Error ? error.message : "Internal server error" },
        500,
      );
    }
  };
}

/** 用 Node http 起服务（空间外自托管入口），返回 http.Server。 */
export async function serve<TActions extends ActionsModule>(
  actions: TActions,
  options: ServerOptions & { port?: number; hostname?: string } = {},
): Promise<import("node:http").Server> {
  const { createServer: createHttpServer } = await import("node:http");
  const handler = createServer(actions, options);
  const server = createHttpServer(async (req, res) => {
    const url = `http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`;
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const request = new Request(url, {
      method: req.method,
      headers: req.headers as HeadersInit,
      body: chunks.length ? Buffer.concat(chunks) : undefined,
    });
    const response = await handler(request);
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => { headers[key] = value; });
    res.writeHead(response.status, headers);
    res.end(await response.text());
  });
  await new Promise<void>((resolve) =>
    server.listen(options.port ?? 3000, options.hostname ?? "127.0.0.1", resolve),
  );
  return server;
}
