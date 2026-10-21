import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertTestDbUrl } from "./db";

describe("assertTestDbUrl", () => {
  it("menerima DB lokal berakhiran _test", () => {
    for (const url of [
      "postgresql://tester@localhost:55432/albana_test",
      "postgresql://u:p@127.0.0.1/albana_test",
      "postgresql://u@[::1]:5432/albana_test",
      "postgresql:///albana_test?host=/var/run/postgresql",
      "postgresql://%2Ftmp/albana_test",
    ])
      assert.doesNotThrow(() => assertTestDbUrl(url, {}), url);
  });
  it("menolak nama DB tanpa akhiran _test", () => {
    assert.throws(() => assertTestDbUrl("postgresql://localhost/albana", {}), /_test/);
  });
  it("menolak host remote kecuali ALLOW_REMOTE_TEST_DB=1", () => {
    const url = "postgresql://u@db.example.com:5432/albana_test";
    assert.throws(() => assertTestDbUrl(url, {}), /db\.example\.com.*ALLOW_REMOTE_TEST_DB=1/);
    assert.throws(() => assertTestDbUrl("postgresql:///albana_test?host=10.0.0.5", {}), /10\.0\.0\.5/);
    // ?host= didahulukan atas hostname oleh pg-connection-string (parser pg.Client).
    assert.throws(
      () => assertTestDbUrl("postgresql://localhost:5432/albana_test?host=db.example.com", {}),
      /db\.example\.com/,
    );
    assert.throws(() => assertTestDbUrl("postgresql:///albana_test", { PGHOST: "db.example.com" }), /db\.example\.com/);
    assert.doesNotThrow(() => assertTestDbUrl(url, { ALLOW_REMOTE_TEST_DB: "1" }));
  });
});
