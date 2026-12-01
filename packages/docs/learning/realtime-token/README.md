# Realtime token: `/events` ka darwaza

Ye doc Task 1 ke liye hai: **realtime server ke `/events` socket pe token check**. Basics se shuru karke depth tak jaayenge: TCP, HTTP, WebSocket "upgrade", token ke andar kya hai, browser token kaise bheje (Options A, B, C, D), aur aakhir mein hamara exact plan.

Jahan output dikhaya hai, woh **asli output** hai: Node 24.21.0, `ws` 8.22.0 aur `jose` 6.2.12 pe, isi repo ke code ke saath chala ke. Kuch bhi "aisa hona chahiye" soch ke nahi likha.

| File                                          | Kya hai                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| `packages/realtime-token/src/index.ts`        | Token banana (`signRealtimeToken`) aur check karna (`verifyRealtimeToken`) |
| `apps/web/app/api/realtime-token/route.ts`    | Logged-in user ko token deta hai (Anurag ka, ban chuka hai)                |
| `apps/realtime/src/server.ts`                 | `/events` ka darwaza. **Task 1 ka kaam yahin hai**                         |
| `packages/contracts/src/realtime.ts`, `ws.ts` | Token response aur message envelope ki shapes                              |

**Is doc mein:**

0. Ek nazar mein
1. Neenv: TCP, HTTP aur "socket" shabd
2. WebSocket upgrade, byte by byte
3. Node mein upgrade kahan pahunchta hai (hamara gate)
4. Token ke andar kya hai
5. Browser token kaise bheje: Options A, B, C, D
6. Hamara implementation plan
7. Khud karke dekho
8. Shabdkosh
9. Check questions

---

## 0. Ek nazar mein

```
 Browser                                  web (Next.js)                      realtime
   │ 1. GET /api/realtime-token  ────────▶ cookie se user pehchana
   │    (session cookie ke saath)         signRealtimeToken({ userId }, SECRET)
   │ ◀──────── { token, expires_in: 300 } ┘
   │
   │ 2. GET /events?token=eyJ…  (Upgrade: websocket)  ───────────────────▶ 'upgrade' event
   │                                                                      verifyRealtimeToken(token, SECRET)
   │ ◀──── ✗ HTTP/1.1 401, socket destroy ─────────────────────────────── missing / expired / forged
   │ ◀──── ✓ HTTP/1.1 101, phir {"type":"connected","payload":{"user_id":"user_42"}}
   │ ⇄ messages (frames)
```

- Browser WebSocket pe `Authorization` header **bhej hi nahi sakta**. Isliye token URL mein jaata hai: `?token=` (Option A, section 5).
- Check **upgrade ke waqt** hota hai, `101` se pehle. Galat token wala socket kabhi khulta hi nahi.
- Realtime ko DB nahi chahiye. Token ka signature hi saboot hai, kyunki secret sirf web aur realtime ke paas hai.
- Token sirf darwaze pe check hota hai. Andar aane ke baad uska kaam khatam (5 minute baad socket band nahi hota).
- Ek chhupa hua crash bug hai: client token check ke beech bhaag jaaye toh poora server gir sakta hai. Section 6.3 mein asli experiment ke saath.

---

## 1. Neenv: TCP, HTTP aur "socket" shabd

### 1.1 TCP: do programs ke beech ek pipe

- **IP address** building ka pata hai, **port** flat number. Realtime local pe flat 4100 mein rehta hai.
- **TCP connection** do programs ke beech ek **do-tarfa pipe** hai. Dono taraf se bytes kabhi bhi ja sakte hain.
- TCP guarantee karta hai ki bytes **order mein** aur **bina khoye** pahunchenge.
- **Par TCP ko "message" ka pata nahi.** Use sirf bytes ki dhaara dikhti hai. Tumne `Hello` aur `World` alag-alag bheja, doosri taraf `HelloWorld` ek saath aa sakta hai. Isliye upar wale protocol ko khud batana padta hai ki ek message kahan khatam hua. (Section 2.5 mein ye kaam aayega.)

### 1.2 HTTP: pipe pe baat karne ke rules

TCP sirf pipe hai. **HTTP us pipe pe baat karne ka ek tareeka (protocol) hai.** HTTP/1.1 ki request asal mein plain text hoti hai:

```
GET /health HTTP/1.1          ← method, path, version
Host: 127.0.0.1:4100          ← headers, ek line mein ek
                              ← khaali line = headers khatam
```

Har line `\r\n` pe khatam hoti hai. Server ka jawab bhi text hai:

```
HTTP/1.1 200 OK
content-type: application/json

{"status":"ok","service":"realtime","uptimeSeconds":12}
```

HTTP ka rule: **client poochta hai, server jawab deta hai. Hamesha.** Server ke paas khud se baat shuru karne ka koi tareeka nahi. (Keep-alive se pipe agli request ke liye khula reh sakta hai, par baari phir bhi client ki hai.)

### 1.3 "Socket" shabd ke do matlab

Sabse zyada confusion yahin se aata hai, kyunki log dono ko "socket" bolte hain:

| Shabd                       | Matlab                                                           | Hamare code mein                                                                   |
| --------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **raw socket** (TCP socket) | Pipe ka ek sira. Isme **bytes** padhte aur likhte ho             | `server.on("upgrade", (req, socket, head) => …)` ka `socket` (Node type: `Duplex`) |
| **WebSocket**               | Usi pipe ke upar WebSocket protocol. Isme **messages** bhejte ho | `ws` object, `ws` library ki `WebSocket` class                                     |

Is doc mein **`socket` = raw TCP** aur **`ws` = WebSocket**.

---

## 2. WebSocket upgrade, byte by byte

### 2.1 Idea

HTTP ek SMS jaisa hai: ek gaya, ek aaya, khatam. WebSocket phone call jaisa hai: line khuli hai, dono taraf se kabhi bhi baat.

WebSocket ki shuruaat ek **normal HTTP request** se hoti hai, jisme likha hota hai: "kya hum is pipe pe WebSocket bol sakte hain?" Server `101` bolta hai, matlab "haan". Uske baad **usi TCP pipe pe** HTTP khatam aur WebSocket shuru. Isi ko **upgrade** kehte hain.

HTTP se shuru kyun? Kyunki internet ka saara infra (port 80/443, proxies, firewalls, hamara Caddy) HTTP samajhta hai. WebSocket HTTP ki shakal mein aata hai taaki har jagah se guzar sake, aur phir language badal deta hai.

### 2.2 Client ki request

Browser jab `new WebSocket("wss://…/events?token=eyJ…")` chalata hai, toh pipe pe ye text jaata hai:

```
GET /events?token=eyJhbGciOiJIUzI1NiJ9… HTTP/1.1
Host: retently.example
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==
Sec-WebSocket-Version: 13
Origin: https://retently.example
```

| Header                      | Kya kehta hai                                                                                                                                                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /events?token=…`       | Ek normal GET. Path `/events`, aur query mein hamara token                                                                                                                                                      |
| `Upgrade: websocket`        | "Is pipe pe WebSocket bolna chahta hoon"                                                                                                                                                                        |
| `Connection: Upgrade`       | "Upgrade header sirf is connection ke liye hai." Beech ke proxies (Caddy) isse samajhte hain ki ye upgrade hai                                                                                                  |
| `Sec-WebSocket-Key`         | 16 random bytes, base64 mein (24 characters). Browser har connection pe naya banata hai. **Token nahi hai** (4.0). Upar wala `dGhlIHNhbXBsZSBub25jZQ==` RFC ka sample hai: decode karo toh `"the sample nonce"` |
| `Sec-WebSocket-Version: 13` | Protocol ka version (RFC 6455). Aaj yahi ek chalta hai                                                                                                                                                          |
| `Origin`                    | Kaunsi website ne ye socket khola. Browser khud lagata hai, JS ise badal nahi sakta                                                                                                                             |

**Sabse important baat:** ye saare headers browser **khud** banata hai. JavaScript ko sirf do cheezein dene ki ijaazat hai: URL, aur subprotocols ki list. `Authorization: Bearer …` jaisa **custom header dene ka koi option browser ki WebSocket API mein hai hi nahi.** Isi wajah se token bhejne ke liye Options A/B/C/D dhoondhne padte hain (section 5).

### 2.3 Server ka jawab: `101`

Ye asli jawab hai jo hamare realtime server ne diya. Token bhi nahi tha, kyunki abhi koi check hai hi nahi:

```
$ curl -i -H "Connection: Upgrade" -H "Upgrade: websocket" -H "Sec-WebSocket-Version: 13" \
       -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" http://127.0.0.1:4199/events
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

`101 Switching Protocols` = "theek hai, ab se is pipe pe WebSocket." Ye is pipe pe **aakhri HTTP baat** hai.

### 2.4 Key aur Accept ka hisaab (aur ye login NAHI hai)

`Sec-WebSocket-Accept` ek fixed formula se banta hai:

```
Accept = base64( SHA1( Key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11" ) )
```

Node se asli hisaab:

```
key    : dGhlIHNhbXBsZSBub25jZQ== -> 16 bytes when decoded
accept : s3pPLMBiTxaQ9kYGzzhZRbK+xOo=
```

Bilkul wahi value jo upar server ne bheji. Ye isliye hota hai taaki client ko pakka ho jaaye ki samne wala **sach mein WebSocket samajhta hai**, aur koi purana HTTP server ya cache galti se kuch purana replay nahi kar raha.

**Ye security nahi hai.** Ye GUID duniya mein sabko pata hai (RFC mein likha hai), toh koi bhi Accept bana sakta hai. "Ye user kaun hai?" ka jawab isse nahi milta. Wo kaam hamara token karega.

### 2.5 `101` ke baad: frames

Ab pipe pe HTTP text nahi, **binary frames** chalte hain. Section 1.1 yaad karo: TCP ko message ki boundary nahi pata. Isliye WebSocket har message ke aage ek chhota header lagata hai jisme **length** likhi hoti hai. Is packet ko **frame** kehte hain.

Ye asli bytes hain, raw TCP se hamare realtime server se baat karke nikale (Task 1 se pehle):

```
=== 1. Server ka jawab (abhi tak HTTP: plain text) ===
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: k9M2zuendKXdbdGOHOujVGr6uxY=

=== 2. Client ne bheja frame (binary) ===
81 9b 11 22 33 44 6a 00 47 3d 61 47 11 7e 33 52 5a 2a 76 00 1f 66 61 43 4a 28 7e 43 57 66 2b 13 4e

=== 3. Server ne bheja frame (binary) ===
81 1b 7b 22 74 79 70 65 22 3a 22 65 63 68 6f 22 2c 22 70 61 79 6c 6f 61 64 22 3a 31 7d
FIN=1 opcode=1 (1 = text) MASK=0 length=27
payload: {"type":"echo","payload":1}
```

Pehle do bytes kholo:

| Byte          | Bits        | Matlab                                           |
| ------------- | ----------- | ------------------------------------------------ |
| `81`          | `1000 0001` | FIN=1 (message yahin poora hua), opcode=1 (text) |
| `9b` (client) | `1001 1011` | MASK=1 (masked hai), length = `0x1b` = 27 bytes  |
| `1b` (server) | `0001 1011` | MASK=0, length = 27 bytes                        |

Client ke frame mein `11 22 33 44` **masking key** hai. Payload ka har byte is key se XOR hota hai. Jaise `{` = `0x7b`, aur `0x7b XOR 0x11 = 0x6a`. Isliye client ke bytes padhe nahi ja sakte. Server ke bytes seedhe padh sakte ho: `7b 22 74 79 70 65` = `{"type`.

**Masking kyun?** Taaki browser ka JavaScript wire pe jaane wale bytes ko control na kar paaye. Warna koi script aise bytes bhej sakti thi jo beech ke kisi purane proxy ko "HTTP request" jaise dikhein, aur proxy ka cache kharaab ho jaaye (cache poisoning). Rule: **client → server hamesha masked, server → client kabhi nahi.**

Opcodes:

| Opcode | Frame       | Hamare server mein                         |
| ------ | ----------- | ------------------------------------------ |
| 1      | text        | JSON envelope yahin aata hai               |
| 2      | binary      | Mana hai. Server error envelope bhejta hai |
| 8      | close       | Band karne ki baat, ek code ke saath (2.7) |
| 9 / 10 | ping / pong | Heartbeat (2.6)                            |

`maxPayload: 64 * 1024` ki wajah se 64 KB se bada message aaya toh `ws` library connection ko close code 1009 ke saath band kar deti hai.

### 2.6 Ping/pong: heartbeat

Socho student ne laptop ka lid band kar diya, ya WiFi chala gaya. TCP ko **pata hi nahi chalta**, kyunki doosri taraf se na "bye" (FIN) aaya na "reset" (RST). Server ki nazar mein pipe khula hai, par andar koi nahi. Aise sockets jama hote rahe toh memory leak hoga, aur notifications khaali hawa mein jaayengi.

Hamara existing code (`server.ts`) har 30 second sab sockets ko **ping** bhejta hai. Browser apne aap **pong** bhejta hai, JS ko kuch nahi karna padta. Agle round tak pong nahi aaya, toh `ws.terminate()`.

### 2.7 Connection band hona: close codes

| Code      | Matlab                                        | Kahan dikhega                                                                                         |
| --------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1000      | Normal close                                  | Client ne khud band kiya                                                                              |
| 1001      | Going away                                    | Hamara server shutdown pe yahi bhejta hai (`server.ts` ka `close()`)                                  |
| 1006      | Abnormal: bina close frame ke connection gaya | **Kabhi wire pe nahi jaata.** Client khud report karta hai: network gaya, ya handshake fail hua (3.4) |
| 1008      | Policy violation                              | "Tum allowed nahi ho", par **101 ke baad** (Option C mein kaam aata hai)                              |
| 1009      | Message too big                               | `maxPayload` se bada message                                                                          |
| 4000–4999 | App ke apne codes                             | Future mein agar zaroorat pade                                                                        |

---

## 3. Node mein upgrade kahan pahunchta hai (hamara gate)

### 3.1 `'request'` vs `'upgrade'`

Node ka HTTP server har request ko dekhta hai:

- Normal request (jaise `GET /health`) → **`'request'` event** → hamara `createServer((req, res) => …)` handler.
- `Upgrade` header wali request → **`'upgrade'` event** → `server.on("upgrade", (req, socket, head) => …)`.

`'upgrade'` mein hume `res` nahi milta. Seedha **raw `socket`** milta hai. Ab pipe hamare haath mein hai, jo chaho karo. `head` = headers ke baad wale bytes jo Node pehle hi padh chuka hai (aksar khaali).

### 3.2 `noServer: true` aur `handleUpgrade`

```ts
const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
```

`noServer: true` ka matlab: **`ws` library khud koi darwaza nahi kholti.** Hum `'upgrade'` event mein decide karte hain ki `wss.handleUpgrade(req, socket, head, cb)` kab bulana hai. `ws` 8.22.0 ke source mein `handleUpgrade` ye karta hai:

1. Headers check karta hai: GET hai? `Upgrade: websocket` hai? Key aur Version theek hain? Galat → 400/405.
2. Client pehle hi chala gaya ho (`!socket.readable || !socket.writable`) → socket destroy.
3. Accept ka hisaab lagata hai, phir `101` likhta hai.
4. Raw `socket` ko `ws` object mein lapet deta hai, `wss.clients` mein daalta hai, aur `cb(ws)` bulata hai.

**Matlab: `'upgrade'` event aur `handleUpgrade` ke beech ka samay hi hamara gate hai.** Wahan token check hoga. Pass → `handleUpgrade`. Fail → 401 aur socket band; `handleUpgrade` kabhi bulaya hi nahi gaya.

### 3.3 Timeline: HTTP-land vs WebSocket-land

```
TCP connect ─▶ GET + Upgrade ─▶ ['upgrade' event: TOKEN CHECK] ─▶ 101 ─▶ frames ⇄ frames ─▶ close
|◀──────────── HTTP-land: HTTP status bhej sakte ho (401) ──────────▶|◀─ WebSocket-land: sirf close code (1008) ─▶|
```

- `101` se **pehle** hum abhi bhi HTTP bol rahe hain, toh `HTTP/1.1 401 Unauthorized` likh sakte hain.
- `101` ke **baad** HTTP khatam. Ab mana karna ho toh sirf close frame bhej sakte ho (jaise 1008). Par tab tak socket khul chuka hota hai aur memory lag chuki hoti hai.

Isliye check `101` se pehle hoga.

### 3.4 401 kisko dikhta hai?

Ek server banaya jo har upgrade ko 401 deta hai, aur `ws` library ke do Node clients chalaye. Asli output:

```
client A ('unexpected-response' sunta hai): status = 401
client B (sirf 'error' sunta hai): message = "Unexpected server response: 401"
client B close code = 1006
```

**Node client** status padh sakta hai (`unexpected-response` event se). Hamare tests yahi use karenge.

**Browser** ka haal alag hai. Browser ki WebSocket API mein HTTP status ka koi field hi nahi hai. Handshake fail hone pe JS ko sirf `error` event aur `close` event (code **1006**) milta hai. DevTools console mein "401" likha dikhta hai, par JS use padh nahi sakta. Matlab browser ke liye "token expire hua", "token galat tha" aur "network gaya" teeno ek jaise dikhte hain. (Section 7 mein khud check karna.)

Iska nateeja ek rule hai, jo `packages/contracts/src/realtime.ts` ke comment mein pehle se likha hai: **har (re)connect se pehle naya token lo.** Aur agar `/api/realtime-token` hi 401 de, toh user logged out hai, reconnect band karo.

---

## 4. Token ke andar kya hai

### 4.0 Pehle: token kahan se aata hai, aur `Sec-WebSocket-Key` se alag kaise hai

**Token kahan se aata hai.** Login ke baad browser ke paas ek **session cookie** hoti hai. Use sirf web (Next.js) samajhta hai, kyunki session check karne ke liye DB dekhna padta hai. Realtime ke paas na DB hai, na Better Auth. Toh web us cookie ko ek **portable pass** mein badal deta hai, jise realtime bina DB ke check kar sake. Ye `apps/web/app/api/realtime-token/route.ts` ka asli code hai (comments samjhane ke liye jode hain):

```ts
export async function GET() {
  const session = await getSession(); // reads the login cookie
  if (!session) {
    return Response.json({ error: "Sign in to connect" }, { status: 401 });
  }

  // Stamp a pass: "this is user X, valid for 5 minutes", signed with the shared secret.
  const token = await signRealtimeToken(
    { userId: session.user.id },
    getServerEnv().REALTIME_TOKEN_SECRET,
  );
  const body: RealtimeTokenResponse = { token, expires_in: REALTIME_TOKEN_TTL_SECONDS };
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}
```

Analogy: hotel. Room ka key card (cookie) sirf reception pe kaam karta hai, kyunki reception register (DB) dekhta hai. Pool ke guard ke paas register nahi hai. Toh reception ek **stamped pass** likh deta hai: _"Guest #42, 10:05 tak valid. Stamp: reception."_ Guard sirf stamp pehchanta hai. Ye pass hi **token** hai.

**Ab `Sec-WebSocket-Key`.** Isse token mat milao. Ye **user ke baare mein kuch nahi batata.** Ye browser ke banaye 16 random bytes hain, jo har connection pe naye hote hain. Asli output, ek `ws` client (browser ki tarah) ne teen baar connect kiya:

```
  server ko mili key: Dlyu2laH/wvLIxziZV39eg==
  connection 1: Accept = ibFvo13T+BWqiyFWnX0hjRj7VAw=
  server ko mili key: AkfjXGnSGNCSt4+6d4Ve0w==
  connection 2: Accept = 7qRBt0WSfIGYArXTKf3FoJw1sIQ=
  server ko mili key: +roKCugoEaSwq9o29SSeBA==
  connection 3: Accept = 5eQXCvsjd8cI/gHE8oFjgo57Hwg=
```

Is doc mein jo `dGhlIHNhbXBsZSBub25jZQ==` baar-baar dikhta hai, wo RFC 6455 ka **sample** hai, jo humne `curl` mein haath se likha tha:

```
"the sample nonce" -> 16 bytes
```

(**Nonce** = "number used once", ek baar use hone wala random number.)

|                               | Realtime token (JWT)                                    | `Sec-WebSocket-Key`                                                  |
| ----------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------- |
| Kaun banata hai               | Web server (`route.ts`), secret se sign karke           | Browser khud, random                                                 |
| Kya batata hai                | **Kaun hai** (`sub: user_42`) aur kab tak valid         | **Kuch nahi**, sirf random bytes                                     |
| Secret lagta hai?             | Haan, `REALTIME_TOKEN_SECRET`                           | Nahi. Accept ka formula public hai                                   |
| Kahan jaata hai               | URL: `?token=…`                                         | Header: `Sec-WebSocket-Key`                                          |
| Kaun check karta hai          | **Hamara code** (`verifyRealtimeToken`, Task 1)         | **Browser** (Accept match karta hai). Accept `ws` library banati hai |
| Kitni der chalta hai          | 5 minute, kai connections ke liye                       | Ek connection, ek baar                                               |
| Chori ho gaya toh?            | Chor 5 minute tak tumhare naam se connect kar sakta hai | Koi fark nahi, uski koi value nahi                                   |
| Hamara code isse chhoota hai? | Haan                                                    | Nahi, poora kaam library aur browser karte hain                      |

Ek line mein: **token = "main kaun hoon" ka saboot. Key = "kya tum WebSocket bolte ho?" ka sawaal.**

### 4.1 JWT ki anatomy

Hamara token ek **JWT** (JSON Web Token) hai. Ye ek **test secret** se banaya hua asli token hai (real secret kabhi print mat karna):

```
token    : eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyXzQyIiwiaXNzIjoicmV0ZW50bHktd2ViIiwiYXVkIjoicmV0ZW50bHktcmVhbHRpbWUiLCJpYXQiOjE3OTI0OTA0MDAsImV4cCI6MTc5MjQ5MDcwMH0.gEi5Tl0pUXBZzsO4tDXAk3SXpcPJ7o4ok1ZK9lCJ0ps
length   : 196 chars
header   : {"alg":"HS256"}
payload  : {"sub":"user_42","iss":"retently-web","aud":"retently-realtime","iat":1792490400,"exp":1792490700}
signature: gEi5Tl0pUXBZzsO4tDXAk3SXpcPJ7o4ok1ZK9lCJ0ps (32 bytes = HMAC-SHA256)
```

Teen hisse hain, `.` se jude hue: `header.payload.signature`.

| Hissa     | Kya hai                                                    |
| --------- | ---------------------------------------------------------- |
| header    | Kaunse algorithm se sign hua: `HS256` (HMAC-SHA256)        |
| payload   | **Claims**, yaani token kya daawa karta hai (neeche table) |
| signature | `HMAC-SHA256(secret, header + "." + payload)`, 32 bytes    |

| Claim | Value               | Matlab                                                            |
| ----- | ------------------- | ----------------------------------------------------------------- |
| `sub` | `user_42`           | Subject: ye token kis user ka hai                                 |
| `iss` | `retently-web`      | Issuer: kisne banaya                                              |
| `aud` | `retently-realtime` | Audience: kiske liye bana. Kisi aur service pe chalaya toh reject |
| `iat` | `1792490400`        | Issued at (Unix seconds)                                          |
| `exp` | `1792490700`        | Expiry = `iat + 300`, yaani 5 minute                              |

**Dhyan do: payload encrypted nahi hai.** Base64url sirf encoding hai. Upar humne bina secret ke payload padh liya, toh koi bhi padh sakta hai. **Signature sirf badlaav rokta hai, padhna nahi.** Isliye payload mein kabhi koi secret cheez mat daalna.

### 4.2 `verifyRealtimeToken` kya-kya pakadta hai

Wahi token, alag-alag situations mein (asli output):

```
verify +10s              {"ok":true,"claims":{"userId":"user_42"}}
verify +301s             {"ok":false,"reason":"expired"}
verify other secret      {"ok":false,"reason":"invalid"}
verify edited payload    {"ok":false,"reason":"invalid"}
verify alg:none          {"ok":false,"reason":"invalid"}
verify garbage           {"ok":false,"reason":"invalid"}
```

| Case           | Kya kiya                                          | Kyun reject hua                                                                     |
| -------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| +301s          | 5 minute khatam                                   | `exp` beet gaya                                                                     |
| other secret   | Kisi aur secret se sign kiya                      | Signature match nahi hua                                                            |
| edited payload | `sub` ko `admin` kar diya, signature purana rakha | Payload badla, toh signature galat ho gaya                                          |
| `alg: none`    | Header mein "koi signature nahi" likh diya        | Algorithm `HS256` pe **pinned** hai. Ye purani JWT libraries ka mashhoor attack hai |
| garbage        | `"hello"`                                         | JWT hi nahi hai                                                                     |

Ye function bure token pe **kabhi throw nahi karta**. Hamesha `{ ok, … }` lautata hai. Isliye hamara code simple rahega.

### 4.3 Shared secret (HS256) ka matlab

HMAC mein **ek hi secret** sign bhi karta hai aur verify bhi. Iske teen matlab hain:

- Web aur realtime dono ke paas `REALTIME_TOKEN_SECRET` hona chahiye, **bilkul same**. Alag hua toh har token `invalid` aayega (upar "other secret" wali line).
- Jiske paas secret hai, wo token bana bhi sakta hai. Isliye secret sirf server pe rehta hai, kabhi browser ya git mein nahi.
- Ek aur tareeka hota hai: asymmetric keys. Web private key se sign kare, realtime sirf public key se verify kare. Abhi iski zaroorat nahi.

### 4.4 5 minute ka matlab

- Token ek **entry ticket** hai. Sirf darwaze (upgrade) pe check hota hai. Andar aane ke baad expire hone se socket band **nahi** hota.
- 5 minute ke andar ek token se kai sockets khul sakte hain (jaise do tabs). Ye theek hai.
- Token chori hua toh chor ke paas connect karne ke liye max 5 minute hain. Chhota TTL = chhota risk.
- User logout kare toh uska pehle se khula socket khula hi rehta hai. Logout pe us user ke sockets band karna future ka kaam hai, aaj ka nahi.

### 4.5 Poori baat ek jagah: kaun kis khatre se bachata hai

Session mein user ki info hai, par realtime ke paas DB nahi hai. Toh web **sirf `userId`** ek token mein daalta hai, use shared secret se **sign** karta hai, aur realtime bina DB ke use check kar leta hai.

Ek baat dhyan dene layak hai: token **browser ke haath se hoke** jaata hai.

```
web ──token──▶ BROWSER ──token──▶ realtime
               ↑ user khud (DevTools, koi script) token badal sakta hai
```

"Beech mein chhedne wala" sabse bada khatra network nahi hai, kyunki `wss://` ka TLS wahan pehle se bachata hai. Sabse bada khatra **khud client** hai. Isliye signature zaroori hai.

| Khatra                                    | Kaun bachata hai                                                                              |
| ----------------------------------------- | --------------------------------------------------------------------------------------------- |
| Token badalna (`user_42` → `user_7`)      | **Signature** (shared secret). §4.2 ki "edited payload" line                                  |
| Token padhna                              | **Koi nahi.** Isliye payload mein sirf `userId` jaata hai, koi secret nahi                    |
| Poora token bina badle chura ke use karna | Signature **nahi** bachata, kyunki token asli hai. **5 min expiry** aur `wss://` bachate hain |
| Token kisi aur service pe chalana         | `aud: retently-realtime`                                                                      |
| Network pe padhna ya badalna              | TLS (`wss://`)                                                                                |

---

## 5. Browser token kaise bheje? Options A, B, C, D

Problem (section 2.2): browser ki API sirf itni hai:

```ts
new WebSocket(url, protocols?) // there is no headers option
```

Toh token ke liye jagah kahan bachi?

### Option A: URL query param

```ts
// browser
const ws = new WebSocket(`wss://retently.example/events?token=${token}`);
```

```
GET /events?token=eyJhbGciOi… HTTP/1.1      ← token yahan
```

```ts
// server, inside the 'upgrade' event
const token = new URL(req.url ?? "/", "http://localhost").searchParams.get("token");
```

- **Fayda:** sabse simple. Har client (browser, Node, curl, tests) aasaani se bhej sakta hai. `101` se pehle check hota hai, toh 401 de sakte hain.
- **Risk: URL logs mein ja sakta hai.**
  - Network pe: `wss://` (TLS) mein URL ka path aur query bhi **encrypted** hote hain. Beech mein koi nahi padh sakta.
  - Endpoints pe: server ya proxy ke access logs URL likh sakte hain. Hamare `deploy/Caddyfile` mein abhi `log` on hi nahi hai, aur hamara code `req.url` kabhi log nahi karega.
  - Browser history mein WebSocket URLs nahi jaate.
- Token 5 minute ka hai aur sirf `retently-realtime` audience ke liye hai. Log se mil bhi gaya toh jaldi bekaar ho jaata hai.

### Option B: `Sec-WebSocket-Protocol` header

**Subprotocol** kya hai? Client ek list deta hai: "main ye languages bol sakta hoon". Server **ek** chun ke `101` mein wapas batata hai. Ye header JS se set ho sakta hai, isliye log isme token chhupa dete hain:

```ts
// browser
const ws = new WebSocket("wss://retently.example/events", ["retently.v1", token]);
```

```
GET /events HTTP/1.1
Sec-WebSocket-Protocol: retently.v1, eyJhbGciOi…    ← token yahan

HTTP/1.1 101 Switching Protocols
Sec-WebSocket-Protocol: retently.v1                  ← server ko ek wapas chunna HI padega
```

Isme teen pakki gotchas hain:

1. **Server ko ek protocol wapas bolna hi padega.** Client ne protocols maange aur server ne koi nahi chuna, toh browser connection fail kar deta hai.
2. **Order matter karta hai.** `ws` 8.22.0 ka source dekha: `handleProtocols` hook na ho toh library **pehla** offered protocol chun leti hai. Galti se `[token, "retently.v1"]` likh diya, toh server **token ko hi** response header mein wapas bhej dega. Isliye `handleProtocols` hook likhna padega.
3. Token ke characters allowed hone chahiye. JWT mein sirf `A–Z a–z 0–9 - _ .` hote hain, jo allowed hain, toh ye chal jaata hai.

- **Fayda:** token URL mein nahi aata.
- **Nuksaan:** is header ka asli kaam "language chunna" hai, auth nahi, toh ye ek hack hai. Upar ki gotchas ki wajah se zyada code lagta hai. Aur headers bhi log ho sakte hain: Caddy ka access log, agar on karo, toh request headers bhi likhta hai. Matlab B bhi "log-proof" nahi hai.
- **Real duniya mein:** Kubernetes ka API server yahi trick use karta hai (`base64url.bearer.authorization.k8s.io.<token>`).

### Option C: pehle message mein token

```
1. Socket BINA check ke khul jaata hai (101).
2. Client pehla message bhejta hai: {"type":"auth","payload":{"token":"eyJ…"}}
3. Server: N second mein sahi auth nahi aaya → close 1008.
   Tab tak baaki saare messages ignore.
```

- **Fayda:** token na URL mein, na header mein. Aur usi socket pe naya token bhej ke "refresh" ho sakta hai.
- **Nuksaan:**
  - Bina login wale sockets thodi der khule rehte hain (memory, aur DoS ka darwaza).
  - Har message handler ko dekhna padta hai ki "ye socket authenticated hua ya nahi" (ek state machine).
  - HTTP 401 ka option nahi, sirf close code.
  - Sabse zyada code.
- **Real duniya mein:** Hocuspocus, jo Anurag ke `/collab` mein Phase 2 mein aayega, token socket khulne ke baad message mein leta hai.
- Hamara requirement hi "**upgrade pe 401**" hai, toh C hamare liye nahi hai.

### Option D: cookie

Browser same-site cookies handshake ke saath **khud** bhej deta hai. Production mein Caddy `/events` ko usi domain pe serve karta hai, toh Better Auth ki session cookie pahunch jaayegi. JS ko kuch nahi karna padta.

- **Nuksaan 1:** realtime ko session check karna padega. Matlab har connect pe **DB lookup**, aur Anurag ke auth internals pe dependency. `build-plan.md` §5 ne isi wajah se token chuna.
- **Nuksaan 2: CSWSH** (Cross-Site WebSocket Hijacking). WebSocket pe CORS lagu nahi hota. Koi doosri website bhi tumhare server pe socket khol sakti hai, aur cookie wale setup mein browser (SameSite rules ke hisaab se) cookie bhi laga sakta hai. Bachav: server pe `Origin` header check karna.
- Token approach mein ye problem nahi hai. Doosri website token la hi nahi sakti, kyunki wo `/api/realtime-token` ka response padh nahi sakti.

### 5.5 Ek table mein

|                        | A: query     | B: subprotocol | C: pehla message | D: cookie         |
| ---------------------- | ------------ | -------------- | ---------------- | ----------------- |
| Browser code           | URL mein     | protocols list | auth message     | kuch nahi         |
| Upgrade pe 401         | haan         | haan           | **nahi**         | haan              |
| Token kahan dikhta hai | URL (logs)   | header (logs)  | sirf message     | cookie            |
| Server ka kaam         | sabse kam    | hook + gotchas | state machine    | DB + Origin check |
| DB chahiye             | nahi         | nahi           | nahi             | **haan**          |
| Real example           | bahut common | Kubernetes     | Hocuspocus       | classic web apps  |

### 5.6 Faisla: Option A

- Sabse simple hai, aur hamari zaroorat (upgrade pe 401, bina DB) poori karta hai.
- Leak ka risk chhota hai: TLS mein encrypted, token 5 minute ka, Caddy logs off, aur hamara code `req.url` log nahi karta.
- Kal ko logs on karne pade toh do raaste hain: Caddy ke log filter se `token` query param hata do, ya B pe shift karo. Server mein token **ek hi jagah** se padha jaata hai, toh B pe jaana chhota badlaav hai.

**Rule yaad rakho: `req.url` kabhi log mat karna.**

---

## 6. Hamara implementation plan

### 6.1 Flow

```
server.on("upgrade")  ──▶  upgrade(req, socket, head)
  a. path /events nahi hai?                  → socket.destroy()        (ye pehle se hai)
  b. socket.on("error", onSocketError)       → safety net (6.3)
  c. token = url.searchParams.get("token")
  d. userId = await authenticate(token)      → verifyRealtimeToken(token, secret)
  e. userId nahi mila?                       → "HTTP/1.1 401 Unauthorized", socket.destroy()
  f. socket.removeListener("error", …)       → ab ws library khud sambhalegi
  g. wss.handleUpgrade(…, (ws) => onConnection(ws, userId))
       onConnection: connection record { userId, alive } banao,
                     bhejo {"type":"connected","payload":{"user_id": userId}}
```

### 6.2 Code (plan)

Ye `apps/realtime/src/server.ts` ka naya hissa hoga. Implementation ke waqt ise chhote pieces mein likhenge:

```ts
export interface RealtimeServerOptions {
  /** Same secret as apps/web, which signs the tokens. */
  tokenSecret: string;
}

interface Connection {
  userId: string;
  alive: boolean;
}

export function createRealtimeServer(options: RealtimeServerOptions): RealtimeServer {
  // ...
  const connections = new WeakMap<WebSocket, Connection>();

  server.on("upgrade", (req, socket, head) => {
    upgrade(req, socket, head).catch((error: unknown) => {
      console.error("WebSocket upgrade failed", error);
      socket.destroy();
    });
  });

  async function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/events") {
      socket.destroy();
      return;
    }

    // Node removes its own error handler before 'upgrade'. Without one, a client that
    // disconnects while the token is being verified crashes the process.
    socket.on("error", onSocketError);
    const userId = await authenticate(url.searchParams.get("token"), options.tokenSecret);
    if (!userId) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    socket.removeListener("error", onSocketError);
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, userId));
  }

  function onConnection(ws: WebSocket, userId: string) {
    const connection: Connection = { userId, alive: true };
    connections.set(ws, connection);
    ws.on("pong", () => {
      connection.alive = true;
    });
    ws.on("message", (data, isBinary) => handleMessage(ws, data, isBinary));
    send(ws, { type: "connected", payload: { user_id: userId } });
  }
  // ...
}

async function authenticate(token: string | null, secret: string): Promise<string | null> {
  if (!token) return null;
  const result = await verifyRealtimeToken(token, secret);
  return result.ok ? result.claims.userId : null;
}
```

Har important line ka "kyun":

| Line                                   | Kyun                                                                                                                                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `options.tokenSecret`                  | Secret **argument** se aata hai, `process.env` se nahi. `index.ts` env padhega, aur tests apna test secret denge. Isse **dependency injection** kehte hain                                                                       |
| `upgrade(...).catch(...)`              | Async function ko seedha `server.on("upgrade", async …)` mein dena ESLint (`no-misused-promises`) mana karta hai. Aur galti se throw hua toh unhandled rejection poora process gira deta hai. Yahan sirf wo ek connection girega |
| `socket.on("error", onSocketError)`    | Safety net. Asli experiment section 6.3 mein                                                                                                                                                                                     |
| `if (!token) return null`              | Token hi nahi hai, toh `verify` bulane ki zaroorat nahi                                                                                                                                                                          |
| missing / expired / forged → same 401  | Attacker ko hint mat do. Aur browser ko waise bhi status nahi dikhta (3.4)                                                                                                                                                       |
| `removeListener`, phir `handleUpgrade` | `handleUpgrade` apni pehli line mein khud error listener lagata hai (`ws` source), toh beech mein koi gap nahi rehta                                                                                                             |
| `onConnection(ws, userId)` seedha      | `ws` ka README `wss.emit("connection", ws, req, client)` dikhata hai, par `@types/ws` mein `'connection'` listener ke sirf 2 arguments typed hain. Seedha function call simple bhi hai aur fully typed bhi                       |
| `Connection` record                    | Har connection ka ek chhota record: `userId` (kaun hai) aur `alive` (heartbeat). Purana `alive` WeakMap isi mein mil jaata hai. Duels ka state bhi kal yahin aayega                                                              |
| `WeakMap`                              | Socket khatam hua aur kahin reference nahi bacha, toh entry apne aap garbage collect ho jaati hai. Memory leak nahi                                                                                                              |
| `connected` message                    | Client ko pakka pata chalta hai ki wo kis user ke roop mein juda. Aur test ke liye saboot milta hai ki server ne `userId` sach mein yaad rakha                                                                                   |

### 6.3 Safety net: asli experiment

Node `'upgrade'` event dene se **pehle** socket se apna error handler hata deta hai (neeche output mein `'error' listeners = 0`). Aur Node ka rule hai: agar `'error'` event aaye aur koi sun nahi raha, toh wo **throw** hota hai, aur poora process gir jaata hai.

Experiment: server `'upgrade'` mein 300ms tak "verify" karta hai. Client 100ms pe connection reset karke bhaag jaata hai.

```
===== RUN 1: bina safety net =====
[server] upgrade aaya. raw socket pe 'error' listeners = 0
[client] verify ke beech bhaag gaya (TCP reset)
node:events:505
    throw er; // Unhandled 'error' event
    ^

Error: read ECONNRESET
    at TCP.onStreamRead (node:internal/stream_base_commons:216:20)
…
exit code: 1

===== RUN 2: safety net ke saath =====
[server] upgrade aaya. raw socket pe 'error' listeners = 0
[client] verify ke beech bhaag gaya (TCP reset)
[server] safety net ne error pakda: ECONNRESET
[server] verify khatam, ab 401 likh rahe hain
[server] 800ms baad bhi zinda hai
exit code: 0
```

Run 1 mein **ek** user ka WiFi jaane se **saare** users ka realtime gir gaya. Ye bug normal testing mein kabhi nahi dikhta, kyunki test clients beech mein nahi bhaagte. `ws` library ke README ka official "Client authentication" example bhi yahi safety net lagata hai.

`onSocketError` kuch nahi karta, kyunki error aate hi Node socket ko khud destroy kar deta hai. Uske baad hamara `socket.write("…401…")` us destroyed socket pe chupchaap kuch nahi karta. Run 2 isi ka saboot hai.

### 6.4 Env aur `index.ts`

```ts
// apps/realtime/src/env.ts: same rule as apps/web/lib/env.ts
REALTIME_TOKEN_SECRET: z.string().min(32),

// apps/realtime/src/index.ts
const realtime = createRealtimeServer({ tokenSecret: env.REALTIME_TOKEN_SECRET });
```

Secret required hai, koi default nahi. Missing hua toh server **start hi nahi hoga** (fail fast). Bina lock ke khulne se behtar hai band rehna.

Local check (value print kiye bina): root `.env` aur `apps/web/.env.local` dono mein secret hai aur dono **same** hain. Production mein `deploy/compose.prod.yml` dono containers ko same secret deta hai.

### 6.5 Packaging gotcha: `jose`

`apps/realtime/tsup.config.ts` mein `noExternal: [/^@repo\//]` hai. Matlab saare `@repo/*` packages `dist/` ke andar **bundle** ho jaate hain, aur baaki libraries **bahar** rehti hain, jo Docker image mein `npm ci --omit=dev` se install hoti hain.

| Package                | Kahan jayega      | Kyun                                                                                                                                |
| ---------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `@repo/realtime-token` | `devDependencies` | Bundle ho jaata hai (bilkul `@repo/contracts` jaisa)                                                                                |
| `jose` `6.2.12`        | `dependencies`    | Bundle ke andar `import … from "jose"` bacha rehta hai, toh image mein install hona chahiye (jaise `@repo/contracts` ke liye `zod`) |

Ye galat hua toh local pe sab chalega, par production mein crash hoga: `Cannot find module 'jose'`. Implementation ke baad `dist/index.js` khol ke check karenge.

### 6.6 Tests (`apps/realtime/src/server.test.ts`)

| Test                | Kaise                                                           | Expect                                                                            |
| ------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| No token            | `/events` bina `?token`                                         | `unexpected-response` → **401**                                                   |
| Expired token       | 10 minute pehle ke `now` se sign (`signRealtimeToken(…, past)`) | **401**                                                                           |
| Forged token        | Doosre secret se sign                                           | **401**                                                                           |
| Valid token         | Sahi secret, abhi ka time                                       | Socket khula, pehla message `{"type":"connected","payload":{"user_id":"user_1"}}` |
| Echo (purane tests) | Ab valid token ke saath                                         | Pehle `connected`, phir echo                                                      |
| Doosra path         | `/somewhere-else`                                               | Refuse (pehle jaisa)                                                              |

Clock fake karne ki zaroorat nahi hai: `signRealtimeToken` ka teesra argument `now` hai. Purani date se sign karo, aur token aaj expired hoga.

### 6.7 Aaj kya NAHI kar rahe

| Cheez                                                                          | Kab                   |
| ------------------------------------------------------------------------------ | --------------------- |
| `user.<id>` events ko us user ke sockets tak bhejna (`userId → sockets` index) | Phase 2               |
| Browser ka `subscribe(type, handler)` helper aur reconnect loop                | Phase 2               |
| Logout pe us user ke sockets band karna                                        | Baad mein             |
| `Origin` check, rate limiting                                                  | Phase 6 security pass |

---

## 7. Khud karke dekho

**1. Handshake haath se.** Realtime chalao (`npm run dev`, port 4100), phir:

```bash
curl -i --max-time 2 -H "Connection: Upgrade" -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  "http://127.0.0.1:4100/events"
```

Task 1 se pehle `101` aayega. Task 1 ke baad `401`.

**2. Accept ka hisaab khud karo:**

```bash
node -e 'const c=require("node:crypto");console.log(c.createHash("sha1").update("dGhlIHNhbXBsZSBub25jZQ=="+"258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64"))'
```

**3. Frames apni aankhon se.** Ye script apna chhota echo server banati hai aur raw TCP se baat karti hai. `apps/realtime` mein `frames-demo.cjs` naam se save karo, `node frames-demo.cjs` chalao, phir file delete kar do:

<details>
<summary>frames-demo.cjs</summary>

```js
// frames-demo.cjs: save it in apps/realtime, run `node frames-demo.cjs`, then delete it.
const net = require("node:net");
const { WebSocketServer } = require("ws");

const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, "0")).join(" ");

const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 }, () => {
  const { port } = wss.address();
  const socket = net.connect(port, "127.0.0.1");
  let handshakeDone = false;
  let buf = Buffer.alloc(0);

  socket.on("data", (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    if (!handshakeDone) {
      const end = buf.indexOf("\r\n\r\n");
      if (end === -1) return;
      console.log(buf.subarray(0, end).toString(), "\n");
      handshakeDone = true;
      buf = buf.subarray(end + 4);

      const payload = Buffer.from('{"type":"ping","payload":1}');
      const mask = Buffer.from([0x11, 0x22, 0x33, 0x44]);
      const frame = Buffer.concat([
        Buffer.from([0x81, 0x80 | payload.length]),
        mask,
        payload.map((byte, i) => byte ^ mask[i % 4]),
      ]);
      console.log("client frame:", hex(frame));
      socket.write(frame);
      if (buf.length === 0) return;
    }

    const len = buf[1] & 0x7f;
    console.log("server frame:", hex(buf));
    console.log(`FIN=${buf[0] >> 7} opcode=${buf[0] & 0x0f} MASK=${buf[1] >> 7} length=${len}`);
    console.log("payload:", buf.subarray(2, 2 + len).toString());
    socket.destroy();
    wss.close();
  });

  socket.write(
    "GET / HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
      "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
  );
});

// A tiny echo server: whatever text comes in goes straight back.
wss.on("connection", (ws) => ws.on("message", (data) => ws.send(data.toString())));
```

</details>

Asli output:

```
HTTP/1.1 101 Switching Protocols
Upgrade: websocket
Connection: Upgrade
Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

client frame: 81 9b 11 22 33 44 6a 00 47 3d 61 47 11 7e 33 52 5a 2a 76 00 1f 66 61 43 4a 28 7e 43 57 66 2b 13 4e
server frame: 81 1b 7b 22 74 79 70 65 22 3a 22 70 69 6e 67 22 2c 22 70 61 79 6c 6f 61 64 22 3a 31 7d
FIN=1 opcode=1 MASK=0 length=27
payload: {"type":"ping","payload":1}
```

**4. Crash experiment (section 6.3).** Isme koi repo import nahi hai, kahin bhi save karke chala sakte ho: `node upgrade-crash-demo.cjs` aur `node upgrade-crash-demo.cjs with-net`.

<details>
<summary>upgrade-crash-demo.cjs</summary>

```js
// Run: node upgrade-crash-demo.cjs            -> no safety net
//      node upgrade-crash-demo.cjs with-net   -> safety net on the raw socket
const http = require("node:http");
const net = require("node:net");
const withNet = process.argv[2] === "with-net";

const server = http.createServer();
server.on("upgrade", async (req, socket) => {
  console.log(
    `[server] upgrade aaya. raw socket pe 'error' listeners = ${socket.listenerCount("error")}`,
  );
  if (withNet)
    socket.on("error", (e) => console.log(`[server] safety net ne error pakda: ${e.code}`));
  await new Promise((r) => setTimeout(r, 300)); // pretend: verifying the token
  console.log("[server] verify khatam, ab 401 likh rahe hain");
  socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
  socket.destroy();
});

server.listen(0, "127.0.0.1", () => {
  const { port } = server.address();
  const client = net.connect(port, "127.0.0.1", () => {
    client.write(
      "GET /events HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
    );
    setTimeout(() => {
      console.log("[client] verify ke beech bhaag gaya (TCP reset)");
      client.resetAndDestroy();
    }, 100);
  });
  setTimeout(() => {
    console.log("[server] 800ms baad bhi zinda hai");
    server.close();
  }, 800);
});
```

</details>

**5. Browser se (Task 1 ke baad).** `http://localhost:3000` pe login karo, phir DevTools console kholo:

```js
const { token } = await (await fetch("/api/realtime-token")).json();
JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); // read the payload

const ok = new WebSocket(`ws://127.0.0.1:4100/events?token=${token}`);
ok.onmessage = (e) => console.log("message:", e.data); // {"type":"connected",...}

const bad = new WebSocket("ws://127.0.0.1:4100/events");
bad.onclose = (e) => console.log("close code:", e.code); // 1006; JS never sees the 401
```

Console mein dekhna: `bad` ke liye browser khud "401" wali line likhega, par `e` object mein status kahin nahi milega.

---

## 8. Shabdkosh

| Shabd                   | Matlab                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------- |
| TCP                     | Do programs ke beech reliable, do-tarfa bytes ki pipe                              |
| raw socket              | Us pipe ka ek sira, jisme bytes padhte/likhte hain (Node: `net.Socket` / `Duplex`) |
| WebSocket               | TCP pipe pe ek protocol: dono taraf se messages, kabhi bhi                         |
| Upgrade                 | HTTP request jo pipe ki language WebSocket mein badalne ko kehti hai               |
| 101 Switching Protocols | Server ka "haan, upgrade ho gaya"                                                  |
| Frame                   | WebSocket ka packet: header (FIN, opcode, MASK, length) + payload                  |
| Masking                 | Client → server bytes ko 4-byte key se XOR karna                                   |
| Subprotocol             | Client ki "main ye languages bolta hoon" list; server ek chunta hai                |
| JWT                     | `header.payload.signature`. Payload padha ja sakta hai, badla nahi                 |
| HS256 / HMAC            | Ek shared secret se signature banana aur check karna                               |
| Claim                   | Token ka daawa: `sub`, `iss`, `aud`, `iat`, `exp`                                  |
| TTL                     | Kitni der valid hai (hamara 300 second)                                            |
| Fail fast               | Galat config pe start hi mat karo                                                  |
| Dependency injection    | Function ko uski zaroorat ki cheez (jaise secret) bahar se do, andar se mat padho  |
| CSWSH                   | Doosri website ka user ki cookie ke saath tumhare WebSocket pe connect karna       |

---

## 9. Check questions

Pehle khud socho, phir jawab kholo.

<details>
<summary>1. Kya <code>Sec-WebSocket-Accept</code> login ka saboot hai?</summary>

Nahi. Formula aur GUID public hain, koi bhi Accept bana sakta hai. Ye sirf saabit karta hai ki server WebSocket samajhta hai. Login ka saboot token ka signature hai.

</details>

<details>
<summary>2. Root <code>.env</code> aur <code>apps/web/.env.local</code> mein secret alag ho, toh kya hoga?</summary>

Web token ek secret se sign karega, realtime doosre se verify karega. Signature match nahi hoga, toh `verifyRealtimeToken` `{ ok: false, reason: "invalid" }` dega (`expired` nahi), aur har connection ko 401 milega.

</details>

<details>
<summary>3. Safety net (<code>socket.on("error")</code>) hata do, toh server kab crash hoga?</summary>

Jab koi client token verify hone ke beech connection tod de (WiFi gaya, tab band). `ECONNRESET` ka `'error'` event aayega, koi listener nahi hoga, Node throw karega, aur process gir jaayega. Saath mein baaki saare users ke sockets bhi chale jaayenge.

</details>

<details>
<summary>4. User 4:59 pe connect hua, phir token expire ho gaya. Kya socket band ho jaayega?</summary>

Nahi. Token sirf upgrade pe check hota hai (entry ticket). Socket tab tak khula rahega jab tak client band na kare, network na jaaye, ya heartbeat fail na ho.

</details>

<details>
<summary>5. Browser ko 401 kyun nahi dikhta, aur client ko kya karna chahiye?</summary>

Browser ki WebSocket API mein HTTP status ka koi field nahi hai. JS ko sirf `error` aur `close` (1006) milta hai. Isliye har reconnect se pehle naya token lo, aur agar `/api/realtime-token` khud 401 de, toh reconnect band karo (user logged out hai).

</details>

<details>
<summary>6. 401 kab bhej sakte hain, aur close code 1008 kab?</summary>

`101` se pehle hum HTTP bol rahe hote hain, toh HTTP status (401) bhej sakte hain. `101` ke baad HTTP khatam ho jaata hai, toh sirf close frame (jaise 1008) bhej sakte hain.

</details>

<details>
<summary>7. Option B mein <code>new WebSocket(url, [token, "retently.v1"])</code> likha. Kya gadbad hogi?</summary>

`ws` library bina `handleProtocols` hook ke **pehla** offered protocol chunti hai. Toh server token ko hi `Sec-WebSocket-Protocol` response header mein wapas bhej dega.

</details>

<details>
<summary>8. <code>jose</code> ko realtime ki <code>dependencies</code> mein kyun daalna hai, jab <code>@repo/realtime-token</code> already bundle ho raha hai?</summary>

`tsup` sirf `@repo/*` ko bundle karta hai. Bundle ke andar `import … from "jose"` bacha rehta hai. Docker image mein sirf `dependencies` install hoti hain, toh `jose` wahan na ho toh production mein `Cannot find module 'jose'` aayega.

</details>
