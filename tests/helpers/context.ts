// Helper test: jalankan fn di dalam konteks request untuk brand tertentu.
import { runWithContext } from "../../server/http/context";

export function asBrand<T>(brandId: string, fn: () => Promise<T>): Promise<T> {
  return runWithContext({ userId: "test-user", brandId }, fn);
}
