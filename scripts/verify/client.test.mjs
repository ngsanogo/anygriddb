import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { limitedRequests, serverErrors, totpCode } from "./client.mjs";

describe("totpCode", () => {
  // RFC 6238, appendix B: "12345678901234567890", in base32.
  const shared = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

  it("gives the RFC's codes, on six digits", () => {
    assert.equal(totpCode(shared, 59_000), "287082");
    assert.equal(totpCode(shared, 1_111_111_109_000), "081804");
  });

  it("refuses a secret that is not base32", () => {
    assert.throws(() => totpCode("not base32!", 0), /invalid base32/);
  });
});

describe("serverErrors", () => {
  it("adds up the 5xx of every route", () => {
    const text = [
      "# TYPE anygriddb_http_requests_total counter",
      'anygriddb_http_requests_total{method="GET",route="/health",status="2xx"} 40',
      'anygriddb_http_requests_total{method="GET",route="/api/v1/bases",status="5xx"} 2',
      'anygriddb_http_requests_total{method="POST",route="/trpc/:path",status="5xx"} 1',
    ].join("\n");
    assert.equal(serverErrors(text), 3);
  });

  it("counts nothing when no request failed on the server", () => {
    assert.equal(
      serverErrors(
        'anygriddb_http_requests_total{method="GET",route="/health",status="4xx"} 7',
      ),
      0,
    );
  });
});

describe("limitedRequests", () => {
  it("adds up each limit's refusals", () => {
    const text = [
      "# TYPE anygriddb_requests_limited_total counter",
      'anygriddb_requests_limited_total{limit="rate.api"} 2',
      'anygriddb_requests_limited_total{limit="rate.app"} 0',
      'anygriddb_requests_limited_total{limit="rate.auth"} 5',
    ].join("\n");
    assert.deepEqual(limitedRequests(text), { "rate.api": 2, "rate.auth": 5 });
  });

  it("names none when no limit refused a request, or the series is absent", () => {
    assert.deepEqual(
      limitedRequests('anygriddb_requests_limited_total{limit="rate.api"} 0'),
      {},
    );
    assert.deepEqual(
      limitedRequests(
        'anygriddb_http_requests_total{method="GET",route="/health",status="4xx"} 7',
      ),
      {},
    );
  });
});
