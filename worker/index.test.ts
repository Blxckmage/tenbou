import { describe, expect, it } from "vitest";

import { DefaultSettings, newGame } from "../shared/game";
import worker, { RateLimiter } from "./index";

const game = newGame(DefaultSettings);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function memoryState(): DurableObjectState {
  const store = new Map<string, unknown>();
  let alarmAt: number | null = null;
  let gate = Promise.resolve();

  const storage = {
    async get<T>(key: string): Promise<T | undefined> {
      await delay(5);
      return store.get(key) as T | undefined;
    },
    async put(key: string, value: unknown): Promise<void> {
      await delay(5);
      store.set(key, value);
    },
    async deleteAll(): Promise<void> {
      store.clear();
      alarmAt = null;
    },
    async setAlarm(scheduledTime: number | Date): Promise<void> {
      alarmAt =
        typeof scheduledTime === "number"
          ? scheduledTime
          : scheduledTime.getTime();
    },
    async getAlarm(): Promise<number | null> {
      return alarmAt;
    },
    async deleteAlarm(): Promise<void> {
      alarmAt = null;
    },
  };

  return {
    storage,
    blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T> {
      const run = gate.then(callback, callback);
      gate = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
  } as unknown as DurableObjectState;
}

function namespaceFor(
  create: (id: string) => { fetch: (request: Request) => Promise<Response> },
) {
  const objects = new Map<
    string,
    { fetch: (request: Request) => Promise<Response> }
  >();
  return {
    idFromName(name: string) {
      return { name };
    },
    get(id: { name: string }) {
      let object = objects.get(id.name);
      if (object == null) {
        object = create(id.name);
        objects.set(id.name, object);
      }
      return object;
    },
  };
}

function testEnv() {
  return {
    RATE_LIMITER: namespaceFor(() => {
      const limiter = new RateLimiter(memoryState());
      return {
        fetch: (request: Request) => limiter.fetch(request),
      };
    }),
    ROOMS: namespaceFor(() => ({
      fetch: async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    })),
    ASSETS: {
      fetch: async () => new Response("asset"),
    },
  };
}

function createRoomRequest(ip: string): Request {
  return new Request("https://example.com/rooms", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "CF-Connecting-IP": ip,
    },
    body: JSON.stringify(game),
  });
}

async function statuses(
  env: ReturnType<typeof testEnv>,
  ip: string,
  count: number,
  parallel: boolean,
): Promise<number[]> {
  const send = () => worker.fetch(createRoomRequest(ip), env as never);
  if (parallel) {
    const responses = await Promise.all(Array.from({ length: count }, send));
    return responses.map((response) => response.status);
  }
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    result.push((await send()).status);
  }
  return result;
}

describe("POST /rooms rate limit", () => {
  it("allows 10 sequential creates from one IP, then 429", async () => {
    const env = testEnv();
    const result = await statuses(env, "203.0.113.10", 12, false);
    expect(result.filter((status) => status === 200)).toHaveLength(10);
    expect(result.slice(10)).toEqual([429, 429]);
  });

  it("allows at most 10 concurrent creates from one IP", async () => {
    const env = testEnv();
    const result = await statuses(env, "203.0.113.10", 20, true);
    expect(result.filter((status) => status === 200)).toHaveLength(10);
    expect(result.filter((status) => status === 429)).toHaveLength(10);
  });

  it("counts each IP separately under a concurrent burst", async () => {
    const env = testEnv();
    const [first, second] = await Promise.all([
      statuses(env, "203.0.113.10", 12, true),
      statuses(env, "203.0.113.11", 12, true),
    ]);
    expect(first.filter((status) => status === 200)).toHaveLength(10);
    expect(first.filter((status) => status === 429)).toHaveLength(2);
    expect(second.filter((status) => status === 200)).toHaveLength(10);
    expect(second.filter((status) => status === 429)).toHaveLength(2);
  });
});
