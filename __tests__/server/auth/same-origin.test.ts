import { isSameOrigin } from "@/server/auth/same-origin";

const URL_ = "http://0.0.0.0:3000/api/auth/login";

describe("isSameOrigin", () => {
  it("accepts an origin matching the host header", () => {
    expect(isSameOrigin(new Headers({ origin: "http://localhost:3020", host: "localhost:3020" }), URL_)).toBe(true);
  });

  it("prefers the forwarded host", () => {
    const headers = new Headers({ origin: "https://catraca.dev", host: "app:3000", "x-forwarded-host": "catraca.dev" });
    expect(isSameOrigin(headers, URL_)).toBe(true);
  });

  it("falls back to the request url host", () => {
    expect(isSameOrigin(new Headers({ origin: "http://0.0.0.0:3000" }), URL_)).toBe(true);
  });

  it("rejects a different origin", () => {
    expect(isSameOrigin(new Headers({ origin: "https://evil.example", host: "localhost:3020" }), URL_)).toBe(false);
  });

  it("rejects a missing origin", () => {
    expect(isSameOrigin(new Headers({ host: "localhost:3020" }), URL_)).toBe(false);
  });

  it("rejects an unparseable origin", () => {
    expect(isSameOrigin(new Headers({ origin: "null", host: "localhost:3020" }), URL_)).toBe(false);
  });
});
