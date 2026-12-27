// Drop-in replacement for `neon` that records database time into the request timing store.
import { neon as realNeon } from "@neondatabase/serverless";
import { instrumentThenable } from "./timing-core.js";
export function neon(...args) {
  const sql = realNeon(...args);
  if (typeof sql !== "function") return sql;
  return new Proxy(sql, { apply(target, thisArg, a) { return instrumentThenable(Reflect.apply(target, thisArg, a), "db"); } });
}
