import { NextRequest } from "next/server";
import { config, proxy } from "@/proxy";

function requestTo(path: string, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(`http://localhost:3020${path}`, { headers });
}

const forwarded = (response: Response, name: string) => response.headers.get(`x-middleware-request-${name}`);

describe("proxy", () => {
  it("forwards the requested path to the organizer area", () => {
    const response = proxy(requestTo("/organizer/eventos/qualquer-coisa"));

    expect(forwarded(response, "x-catraca-pathname")).toBe("/organizer/eventos/qualquer-coisa");
  });

  it("hands the flash to the form page and expires the cookie", () => {
    const response = proxy(requestTo("/signup", { cookie: "catraca_flash=abc" }));

    expect(forwarded(response, "x-catraca-flash")).toBe("abc");
    expect(response.headers.getSetCookie()).toEqual(["catraca_flash=; Path=/signup; Max-Age=0; HttpOnly; SameSite=Lax"]);
  });

  it("ignores a flash header sent by the client", () => {
    const response = proxy(requestTo("/login", { "x-catraca-flash": "forged" }));

    expect(forwarded(response, "x-catraca-flash")).toBeNull();
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it.each(["/organizer/events/new", "/organizer/events/evt_abcdefghijklmnopqrst"])("hands the flash to the event page %s", (path) => {
    const response = proxy(requestTo(path, { cookie: "catraca_flash=abc" }));

    expect(forwarded(response, "x-catraca-flash")).toBe("abc");
    expect(response.headers.getSetCookie()).toEqual([`catraca_flash=; Path=${path}; Max-Age=0; HttpOnly; SameSite=Lax`]);
  });

  it.each(["/events/evt_abcdefghijklmnopqrst", "/my-tickets"])("hands the flash to the storefront page %s", (path) => {
    const response = proxy(requestTo(path, { cookie: "catraca_flash=abc" }));

    expect(forwarded(response, "x-catraca-flash")).toBe("abc");
    expect(response.headers.getSetCookie()).toEqual([`catraca_flash=; Path=${path}; Max-Age=0; HttpOnly; SameSite=Lax`]);
  });

  it.each(["/organizer", "/organizer/events", "/organizer/events/evt_x/outra", "/events/evt_x/outra"])("only hands the flash to the form pages (%s)", (path) => {
    const response = proxy(requestTo(path, { cookie: "catraca_flash=abc" }));

    expect(forwarded(response, "x-catraca-flash")).toBeNull();
  });

  it("does not hand the flash to the organizer home", () => {
    const response = proxy(requestTo("/organizer", { cookie: "catraca_flash=abc" }));

    expect(forwarded(response, "x-catraca-flash")).toBeNull();
  });

  it("only runs on the organizer area, the auth forms and the storefront form pages", () => {
    expect(config.matcher).toEqual(["/organizer/:path*", "/login", "/signup", "/events/:path*", "/my-tickets"]);
  });
});
