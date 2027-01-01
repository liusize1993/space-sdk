# @liusize1993/space-sdk

给 **Muse（缪斯）空间（Spaces）** 用的动作接口替代包。

Muse 空间在运行时自带 `@hatch/space-sdk`：服务端用 `defineAction` 定义动作，客户端用 `createActionClient` 类型安全地调用，数据库和缓存失效由运行时注入。这个包不在公开 npm 上，所以空间源码搬到空间外（自己的服务器、自己的电脑）就装不上、跑不起来。

本包按空间代码实际用到的接口面 clean-room 重写了一份空间外实现：接口同名同形，服务器和数据库换成你自己的。空间内继续用运行时自带的那个，不用装本包；空间外装本包，源码引用一行不用改。

## 安装

```bash
npm install @liusize1993/space-sdk
```

## 用法一：npm 别名，源码零改动（推荐）

在空间外项目的 `package.json` 里把运行时包名别名指向本包：

```json
{
  "dependencies": {
    "@hatch/space-sdk": "npm:@liusize1993/space-sdk@^0.1.0"
  }
}
```

之后原有引用原样可用：

```ts
import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { createActionClient, spaceQueryClient, setFailureNoticeText } from "@hatch/space-sdk/client";
import { buildClient } from "@hatch/space-sdk/build";
```

## 用法二：直接引用

```ts
import { defineAction, z } from "@liusize1993/space-sdk";
import { createActionClient } from "@liusize1993/space-sdk/client";
```

## 空间外起服务

空间内运行时帮你起服务、给数据库；空间外这两件你自己接：

```ts
import { defineAction, z, serve, type ActionsModule } from "@liusize1993/space-sdk";
// 数据库用你自己的，例如 drizzle + libsql / better-sqlite3
import { db } from "./db";

const actions = {
  listArticles: defineAction({
    description: "文章列表",
    request: z.object({ limit: z.number().default(20) }),
    response: z.object({ articles: z.array(z.object({ id: z.number(), title: z.string() })) }),
    async handler(ctx, args) {
      const database = ctx.db<typeof import("./schema")>();
      ctx.invalidateQueries();
      return { articles: await database.select().from(articles).limit(args.limit) };
    },
  }),
} satisfies ActionsModule;

await serve(actions, { port: 3000, db: () => db });
```

客户端与空间内完全一致，类型直接来自服务端动作模块，无需代码生成：

```ts
import type { Actions } from "../../server/src/actions";
import { createActionClient, type ApiResponse } from "@liusize1993/space-sdk/client";

export const api = createActionClient<typeof Actions>();
type Article = ApiResponse<typeof api, "listArticles">["articles"][number];

const { articles } = await api.listArticles({ limit: 10 });
```

协议与空间内相同：客户端 `POST {action, args}` 到 `./actions`（可用 `createActionClient({ url })` 改地址），服务端校验请求、执行、校验响应后直接返回结果 JSON，失败返回 `{error}` 信封。

## 接口

根入口 `@liusize1993/space-sdk`：

- `defineAction({ description?, request, response?, handler })` 定义动作，`handler(ctx, args)`。
- `z`：zod 转出，写 schema 用。
- `ActionsModule` / `Ctx` 类型。`ctx.db<TSchema>()` 返回注入的数据库，`ctx.invalidateQueries()` 通知缓存失效。
- `createServer(actions, { db?, invalidateQueries?, agent? })` 返回 fetch 风格处理函数，可挂到任何支持 `Request/Response` 的服务器。
- `serve(actions, { port?, hostname?, db?, ... })` 用 Node http 直接起服务。

客户端入口 `@liusize1993/space-sdk/client`：

- `createActionClient<TActions>(options?)` 类型安全动作代理。
- `spaceQueryClient`：共享的 React Query `QueryClient`。
- `setFailureNoticeText(text)`：设置请求失败抛错信息的前缀文案。
- `ApiRequest<Client, Name>` / `ApiResponse<Client, Name>` 类型辅助。

构建入口 `@liusize1993/space-sdk/build`：

- `buildClient(options?)` 用 Bun 打包客户端（默认入口 `./client/src/main.tsx`、输出 `./client/dist`），需要 Tailwind 等插件时经 `options.plugins` 传入。

## 与空间内的差异

- 数据库、服务器、缓存失效推送由你自己注入（`createServer`/`serve` 的选项），空间内是运行时给的。
- `ctx.agent.spawnTask` 空间外没有 Muse 可唤起，默认抛错；有自己的实现可经选项注入。
- 本包是按公开使用面重写的替代实现，不是 Muse 官方包，也不包含其源码。

## 许可

MIT
