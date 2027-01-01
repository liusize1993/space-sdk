// 客户端入口：类型安全动作代理，与空间内 @hatch/space-sdk/client 同名同形。
import { QueryClient } from "@tanstack/react-query";
import type { ActionClient, ActionsModule } from "./index.js";

export type { ActionClient };

/** 共享的 React Query 客户端（空间外就是普通 QueryClient）。 */
export const spaceQueryClient = new QueryClient();

let failureNoticeText = "操作失败";

/** 设置请求失败时抛错信息的前缀文案。 */
export function setFailureNoticeText(text: string): void {
  failureNoticeText = text;
}

export interface ActionClientOptions {
  /** 动作端点地址，默认 "./actions"（与空间内一致）。 */
  url?: string;
  /** 自定义 fetch（测试或非浏览器环境注入）。 */
  fetch?: typeof fetch;
}

/**
 * 创建类型安全动作客户端：client.动作名(args) 会 POST {action, args}
 * 到端点并返回响应 JSON；类型直接来自服务端动作模块，无需代码生成。
 */
export function createActionClient<TActions extends ActionsModule>(
  options: ActionClientOptions = {},
): ActionClient<TActions> {
  const url = options.url ?? "./actions";
  const fetchFn = options.fetch ?? globalThis.fetch;
  return new Proxy({} as ActionClient<TActions>, {
    get(_target, name: string) {
      return async (args: unknown) => {
        const response = await fetchFn(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: name, args: args ?? {} }),
        });
        const body: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          const detail =
            body && typeof body === "object" && "error" in body
              ? String((body as { error: unknown }).error)
              : response.statusText;
          throw new Error(`${failureNoticeText}: ${detail} (${response.status})`);
        }
        return body;
      };
    },
  });
}

/** 取某个动作的请求参数类型。 */
export type ApiRequest<TClient, TName extends keyof TClient> =
  TClient[TName] extends (args: infer TReq) => unknown ? TReq : never;

/** 取某个动作的响应类型。 */
export type ApiResponse<TClient, TName extends keyof TClient> =
  TClient[TName] extends (...args: never[]) => Promise<infer TRes> ? TRes : never;
