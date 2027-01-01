// 构建入口：空间外用 Bun 打包客户端（与空间内 buildClient 同名）。
// 空间内由运行时统一打包；空间外这里给一个最小可用实现，
// 需要 Tailwind 等插件时通过 options.plugins 传入。

export interface BuildClientOptions {
  /** 入口文件，默认 "./client/src/main.tsx"。 */
  entrypoints?: string[];
  /** 输出目录，默认 "./client/dist"。 */
  outdir?: string;
  /** 额外 Bun 插件（如 tailwind 插件）。 */
  plugins?: unknown[];
  /** 是否压缩，默认 true。 */
  minify?: boolean;
}

/** 用 Bun.build 打包客户端；不在 Bun 环境时抛错说明。 */
export async function buildClient(options: BuildClientOptions = {}): Promise<void> {
  const bun = (globalThis as { Bun?: { build: (config: unknown) => Promise<{ success: boolean; logs: unknown[] }> } }).Bun;
  if (!bun) {
    throw new Error("space-sdk/build: 需要 Bun 运行时，或改用你自己的打包工具");
  }
  const result = await bun.build({
    entrypoints: options.entrypoints ?? ["./client/src/main.tsx"],
    outdir: options.outdir ?? "./client/dist",
    minify: options.minify ?? true,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: options.plugins ?? [],
  });
  if (!result.success) {
    throw new Error(`space-sdk/build: 打包失败 ${JSON.stringify(result.logs)}`);
  }
}
