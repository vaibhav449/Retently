# 06: TypeScript, lint, test, format

## Versions aur unke peeche ki soch

Har tool ka **latest** version hamesha sahi nahi hota. Doosre tools ko bhi usko support karna chahiye.

| Tool       | Version    | Kyun yahi                                                                                                   |
| ---------- | ---------- | ----------------------------------------------------------------------------------------------------------- |
| Node       | 24.21.0    | Abhi ka LTS (long-term support). `.nvmrc`, CI aur Dockerfiles mein same                                     |
| pnpm       | 10.19.0    | `packageManager` field se pinned                                                                            |
| TypeScript | **6.0.3**  | Latest 7 hai (naya Go wala compiler), lekin `typescript-eslint` abhi sirf `<6.1` support karta hai          |
| ESLint     | **9.39.5** | Latest 10 hai, lekin `eslint-plugin-react` (jo Next.js ke rules mein hai) abhi sirf 9 tak support karta hai |
| tsup       | **8.5.1**  | 9.0.0 sirf 3 din pehle aaya tha. Production ke liye naya major turant nahi lete                             |
| Next.js    | 16.4.2     | Latest stable                                                                                               |
| Vitest     | 5.0.5      | Latest. Isko `vite` bhi chahiye, isliye wo bhi catalog mein hai                                             |

> Rule of thumb: naye **major** version pe tab jao jab tumhare saare tools usko support karein. `npm view <package> peerDependencies` se check karte hain. Ye versions maine isi tarah check karke chune hain.

---

## TypeScript: `base.json` ke options

```json
// packages/typescript-config/base.json
{
  "compilerOptions": {
    "target": "ES2024",
    "lib": ["ES2024"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "moduleDetection": "force",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": []
  }
}
```

| Option                        | Simple matlab                                                                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `target` / `lib: ES2024`      | Node 24 naya JavaScript samajhta hai, to purane syntax mein convert karne ki zaroorat nahi                                                                                           |
| `moduleResolution: "Bundler"` | Imports waise resolve karo jaise bundlers (tsup, Next, Vite) karte hain. Isi se `exports` → `.ts` file kaam karta hai, aur `./env` jaisi imports bina `.js` extension ke chalti hain |
| `strict`                      | Saare strict checks on (jaise `null` ka dhyan)                                                                                                                                       |
| `noUncheckedIndexedAccess`    | `arr[0]` ka type `T \| undefined` hota hai, kyunki array khaali bhi ho sakta hai. Bahut saare runtime crash pakadta hai                                                              |
| `verbatimModuleSyntax`        | Sirf type import karna ho to `import type` likhna zaroori. Bundler ko saaf pata rehta hai kya hataana hai                                                                            |
| `isolatedModules`             | Har file akele compile ho sake. esbuild/tsup aise hi compile karte hain                                                                                                              |
| `noEmit`                      | `tsc` sirf **check** karta hai, JS nahi likhta. JS banana tsup aur Next ka kaam hai                                                                                                  |
| `types: []`                   | Koi global types apne aap mat lao. Node wale packages `node.json` se `types: ["node"]` lete hain                                                                                     |

`noUncheckedIndexedAccess` ka example:

```ts
const names = ["a", "b"];
const first = names[0]; // type: string | undefined
first.toUpperCase(); // error: 'first' is possibly 'undefined'
first?.toUpperCase(); // theek
```

Web ka `nextjs.json` isi base ko extend karta hai aur upar se DOM types, JSX aur Next ka plugin jodta hai. Wahan `verbatimModuleSyntax` off hai, taaki Next.js ki khud generate ki hui type files se takraav na ho.

### Web ka typecheck ek extra step kyun leta hai

```json
// apps/web/package.json
"typecheck": "next typegen && tsc --noEmit"
```

Next.js 16 routes ke types khud generate karta hai (jaise `layout.tsx` mein `LayoutProps<"/">`). `next typegen` pehle woh types banata hai, phir `tsc` check karta hai. Next ke apne docs CI ke liye yahi tareeka batate hain.

---

## ESLint: flat config aur type-aware rules

```js
// packages/eslint-config/base.js
export default defineConfig([
  globalIgnores(["**/dist/**", "**/coverage/**", "**/.turbo/**"]),
  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true },
    },
  },
  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
]);
```

- **Flat config** (`eslint.config.mjs`): ESLint 9 ka naya format. Config ek array hai, aur upar se neeche apply hota hai.
- **`recommendedTypeChecked`**: ye rules TypeScript ke types padhte hain. Promises wale do rules sabse kaam ke hain: `no-misused-promises` aur `no-floating-promises`.
- Last block: plain `.js`/`.mjs` config files pe type-aware rules band, kyunki unka koi tsconfig nahi.

### Promises wale rules: ek asli example

Humare `apps/realtime/src/index.ts` mein:

```ts
process.on("SIGTERM", (signal) => void shutdown(signal));
```

`shutdown()` ek `async` function hai, yaani Promise return karta hai. Agar `void` hata do aur `pnpm --filter @repo/realtime lint` chalao, to ye asli output aata hai:

```
30:23  error  Promise returned in function argument where a void return was expected  @typescript-eslint/no-misused-promises
```

Matlab: `process.on` ko aisa function chahiye jo kuch return na kare, aur tum Promise return karne wala function de rahe ho. Agar `shutdown` ke andar error aaye, to Node us Promise ka intezaar hi nahi karega aur error chupchaap kho jaayega. `void` likh ke hum saaf bata rahe hain: "result jaan-boojh ke chhod raha hoon".

Doosra rule `no-floating-promises` tab pakadta hai jab tum kisi async function ke andar `await` bhool jao:

```ts
async function stop() {
  connection.close(); // error: no-floating-promises (await bhool gaye)
  await connection.close(); // theek
}
```

RabbitMQ consumers likhte waqt (ack, publish, close) ye dono rules tumhe bahut bugs se bachayenge.

---

## Environment variables: start pe hi check (fail fast)

```ts
// apps/worker/src/env.ts
const envSchema = z.object({
  RABBITMQ_URL: z.url({ protocol: /^amqps?$/ }),
  HEALTH_PORT: z.coerce.number().int().positive().default(4001),
});
```

App start hote hi env check hoti hai. `RABBITMQ_URL` galat ya missing hai to app **turant** saaf error ke saath band ho jaati hai, na ki 2 ghante baad kisi ajeeb jagah. `z.coerce.number()` string `"4001"` ko number bana deta hai, kyunki env vars hamesha strings hote hain.

---

## Tests: Vitest

- Test files code ke bagal mein: `ws.test.ts`, `server.test.ts`, `rabbitmq.test.ts`.
- Saare tests: `pnpm test`. Ek package ke: `pnpm --filter @repo/realtime test`.
- Watch mode (file save pe dobara chalta hai): `pnpm --filter @repo/realtime exec vitest`.

### Integration test ka example

```ts
// apps/realtime/src/server.test.ts
beforeAll(async () => {
  realtime = createRealtimeServer();
  await new Promise<void>((resolve) => realtime.server.listen(0, "127.0.0.1", resolve));
  const { port } = realtime.server.address() as AddressInfo;
  host = `127.0.0.1:${port}`;
});
```

`listen(0)` ka matlab: "OS, koi bhi khaali port de do". Isliye test kabhi "port already in use" se fail nahi hota, chahe tumhare laptop pe 4000 busy ho (jo hai). Phir test asli WebSocket connection banata hai aur echo check karta hai. Asli server, asli network, koi mock nahi.

Server ko `createRealtimeServer()` function mein alag rakha hai (`index.ts` mein nahi), isi liye test usko bina env padhe start kar paata hai. **Code ko testable banana design ka hissa hai.**

---

## Prettier: formatting ki behes khatam

```js
// prettier.config.mjs
export default {
  printWidth: 100,
};
```

- `pnpm format`: saari files format kar do.
- `pnpm format:check`: sirf check karo, badlo mat. **CI yahi chalata hai.** Agar tumne format nahi kiya to CI fail hoga.
- Prettier `.gitignore` wali files khud skip karta hai (isliye `docs/` ko nahi chhedta). `.prettierignore` mein lockfile aur drizzle ki generated files hain.
- VS Code mein Prettier extension install karo aur "Format On Save" on karo. Phir kabhi sochna nahi padega.

---

## `.editorconfig` aur `.gitattributes`: Windows wali gotcha

Tum Windows pe ho. Windows text files mein line end `\r\n` (CRLF) likhta hai. Linux (Docker containers, VM) `\n` (LF) samajhta hai.

- `.editorconfig` editor ko bolta hai: LF use karo, 2 spaces, UTF-8.
- `.gitattributes` mein `* text=auto eol=lf`: git commit karte waqt sab files LF mein store karega.

Ye nahi hota to `deploy/deploy.sh` VM pe `\r` ki wajah se chalti hi nahi, aur error message bilkul samajh nahi aata.

---

## Khud karke dekho

1. `apps/realtime/src/index.ts` mein `void shutdown(signal)` se `void` hatao, phir `pnpm --filter @repo/realtime lint` chalao. `no-misused-promises` wala error padho, phir `void` wapas lagao.
2. `packages/contracts/src/ws.test.ts` mein naya test likho: `type` khaali string (`""`) ho to schema fail kare. `pnpm --filter @repo/contracts test` chalao.
3. Kisi file mein jaan-boojh ke formatting bigaado (extra spaces), `pnpm format:check` chalao, phir `pnpm format`.
