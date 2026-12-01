# 05: Internal packages

**Internal package** = workspace ka woh package jo npm pe publish nahi hota, sirf isi repo ki apps use karti hain. Humare paas do tarah ke hain:

| Type   | Packages                                         | Kya share karte hain |
| ------ | ------------------------------------------------ | -------------------- |
| Code   | `@repo/contracts`, `@repo/db`                    | TypeScript code      |
| Config | `@repo/typescript-config`, `@repo/eslint-config` | Tool settings        |

---

## Ek code package andar se: `@repo/contracts`

```
packages/contracts/
├── package.json
├── tsconfig.json
├── eslint.config.mjs
└── src/
    ├── index.ts        ← sab kuch yahan se bahar jaata hai
    ├── health.ts
    ├── ws.ts
    └── ws.test.ts
```

```json
// packages/contracts/package.json
{
  "name": "@repo/contracts",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts"
  },
  "dependencies": { "zod": "catalog:" }
}
```

```ts
// packages/contracts/src/index.ts
export * from "./health";
export * from "./ws";
```

### Ek schema, do kaam

```ts
// packages/contracts/src/health.ts
export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: serviceNameSchema,
  uptimeSeconds: z.number().int().nonnegative(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
```

Zod schema **runtime pe data check** karta hai (`healthResponseSchema.parse(data)`), aur `z.infer` usi schema se **TypeScript type** bana deta hai. Shape ek jagah likhi, do kaam ho gaye. Type aur validation kabhi alag-alag nahi bhatkenge. Isliye contract wali cheezein hamesha Zod mein likhte hain.

Teeno apps ise alag tareeke se use karti hain:

```ts
// apps/web/app/api/health/route.ts: sirf type (compile time)
import type { HealthResponse } from "@repo/contracts";

// apps/realtime/src/server.ts: schema bhi (runtime pe har message check)
import { type HealthResponse, type WsEnvelope, wsEnvelopeSchema } from "@repo/contracts";
const result = wsEnvelopeSchema.safeParse(json);
```

---

## `exports`: package ka public darwaza

`"exports": { ".": "./src/index.ts" }` ka matlab: bahar wale sirf `import ... from "@repo/contracts"` likh sakte hain. Andar ki files seedhe import karna (`@repo/contracts/src/ws`) **allowed nahi** hai. Isse package ka andar ka structure badalne ki azaadi rehti hai. Jo `index.ts` se export hai wahi public API hai, baaki private.

---

## Teen strategies: package ko compile kaun karega?

Humara `exports` seedha **TypeScript source** (`.ts`) ki taraf point karta hai, compiled `.js` ki taraf nahi. Is approach ko **Just-in-Time (JIT) package** kehte hain. Teen options hote hain:

| Strategy         | Package ka output              | Fayda                                         | Nuksaan                                             |
| ---------------- | ------------------------------ | --------------------------------------------- | --------------------------------------------------- |
| **JIT (humara)** | Koi nahi, `.ts` hi share       | Koi build step nahi, change turant dikhta hai | Har use karne wale ko TS compile karna aana chahiye |
| Compiled         | `tsc` se `dist/*.js` + `.d.ts` | Plain Node bhi chala sake                     | Har change pe pehle package build, dev slow         |
| Publishable      | npm pe publish                 | Doosre repos bhi use karein                   | Versioning, changelog, bahut setup                  |

Humari har app TypeScript samajhne wale tool se chalti hai, isliye JIT sabse simple hai:

| Kaun use kar raha hai       | Kaun sa tool `.ts` compile karta hai | Kaise                                                                                                 |
| --------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `web` (dev aur build)       | Next.js (Turbopack)                  | Workspace packages ko apne aap compile karta hai. `transpilePackages` ki zaroorat nahi (Next 16 docs) |
| `realtime`, `worker` (dev)  | `tsx`                                | `.ts` files ko chalte-chalte compile karta hai                                                        |
| `realtime`, `worker` (prod) | `tsup` (andar esbuild)               | Sab kuch ek `dist/index.js` mein bundle                                                               |
| Tests                       | Vitest (andar Vite)                  | Test chalate waqt compile                                                                             |
| `pnpm typecheck`            | `tsc`                                | `moduleResolution: "Bundler"` `exports` padh ke `.ts` file tak pahunchta hai                          |

---

## Bundling ka rule: `tsup` kya andar daalta hai, kya bahar chhodta hai

```ts
// apps/realtime/tsup.config.ts
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  platform: "node",
  target: "node24",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  noExternal: [/^@repo\//],
});
```

tsup ka default niyam: **jo app ke `package.json` ki `dependencies` mein hai, use bundle mat karo** ("external" rakho). Woh production mein `node_modules` se aayega. Baaki sab bundle mein daal do.

realtime ke liye iska matlab:

| Cheez             | Kahan likhi hai                              | Bundle mein?    | Production mein kahan se aati hai |
| ----------------- | -------------------------------------------- | --------------- | --------------------------------- |
| `ws`, `zod`       | realtime ki `dependencies`                   | Nahi (external) | Image ke `node_modules` se        |
| `@repo/contracts` | realtime ki `devDependencies` + `noExternal` | **Haan**        | `dist/index.js` ke andar          |

Isliye `dist/index.js` sirf **4.10 KB** ka hai: realtime ka code + contracts ka code. `ws` aur `zod` image mein alag se install hote hain.

### Internal packages `devDependencies` mein kyun?

Kyunki unka code build ke time bundle mein chala jaata hai. Runtime pe unki zaroorat nahi. Docker image banate waqt hum sirf production dependencies install karte hain:

```bash
pnpm install --frozen-lockfile --prod --filter=@repo/realtime
```

Result: image ke `node_modules` mein **sirf `ws` aur `zod`**. Na contracts, na TypeScript, na ESLint. Image chhoti aur saaf rehti hai ([02-docker/03](../02-docker/03-optimisation-deep-dive.md) mein ye test kiya hua hai).

> **Dhyan rakho:** agar kisi app mein seedha kisi library ko import karo (jaise realtime mein `zod`), to woh library us app ki apni `dependencies` mein honi chahiye, chahe contracts bhi use karta ho. pnpm strict hai, aur production mein app ko sirf apni dependencies milti hain.

---

## Config packages

### `@repo/typescript-config`: presets ki chain

```
base.json          ← strict rules, sabke liye (koi environment ke global types nahi)
├── node.json      ← base + Node ke types (process, Buffer...)   → realtime, worker, db
└── nextjs.json    ← base + browser (DOM) + JSX + Next plugin     → web
```

`contracts` seedha `base.json` use karta hai, taaki galti se `process` jaisi Node-only cheez use na ho. Contracts ka code browser mein bhi chal sakta hai.

Har package ka `tsconfig.json` chhota sa hai:

```json
// apps/realtime/tsconfig.json
{
  "extends": "@repo/typescript-config/node.json",
  "include": ["src", "*.config.ts"]
}
```

### `@repo/eslint-config`: base aur next

```js
// apps/realtime/eslint.config.mjs
import base from "@repo/eslint-config/base";
import { defineConfig } from "eslint/config";

export default defineConfig([
  base,
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
]);
```

`base` mein **type-aware** rules hain. Ye TypeScript ke types dekh ke bugs pakadte hain (jaise bhoola hua `await`). Isliye har package apna folder (`tsconfigRootDir`) batata hai, taaki ESLint sahi `tsconfig.json` dhoondh sake. Web `@repo/eslint-config/next` use karta hai, jo Next.js ke official rules hain.

Config packages ki apni koi script nahi hoti. Isliye turbo unko lint/test mein skip kar deta hai.

---

## Naya package kaise banaye: step by step

Example: revision engine ke liye `packages/scheduler` (FSRS aur SM-2 ka pure code). Ye tumhara Phase 0 ka kaam hai.

**1. Folder aur `package.json`**

```json
// packages/scheduler/package.json
{
  "name": "@repo/scheduler",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts"
  },
  "scripts": {
    "lint": "eslint .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run"
  },
  "devDependencies": {
    "@repo/eslint-config": "workspace:*",
    "@repo/typescript-config": "workspace:*",
    "eslint": "catalog:",
    "typescript": "catalog:",
    "vite": "catalog:",
    "vitest": "catalog:"
  }
}
```

**2. `tsconfig.json` aur `eslint.config.mjs`:** `packages/contracts` wali dono files copy kar lo. Scheduler pure logic hai, Node ki zaroorat nahi, isliye `base.json` hi sahi hai.

**3. Code:** `src/index.ts` mein `Scheduler` interface, aur bagal mein `src/index.test.ts`.

**4. Install aur jodna:**

```bash
pnpm install                                              # pnpm naye package ko pehchaan lega
pnpm --filter @repo/worker add -D @repo/scheduler@workspace:*   # jis app ko chahiye
```

**5. Check:** `pnpm check`. Turbo naye package ko apne aap pick kar lega, `turbo.json` mein kuch nahi badalna.

Dhyan rakhne wali baat: `pnpm-workspace.yaml` ka `packages/*` pattern naye folder ko apne aap cover kar leta hai.

---

## Khud karke dekho

1. `dist/` khol ke dekho: `pnpm --filter @repo/realtime build`, phir `apps/realtime/dist/index.js` kholo. `wsEnvelopeSchema` ka code andar mil jaayega (contracts bundle ho gaya), lekin top pe `import ... from "ws"` aur `from "zod"` dikhenge (external rahe).
2. Upar wale steps follow karke `packages/scheduler` bana ke dekho. Ek chhota function aur uska test likh ke `pnpm check` chalao.
