import { encodeFlash } from "@/server/auth/form-flash";

const forwarded = new Map<string, string>();

jest.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => forwarded.get(name) ?? null }),
}));

import { readFormFlash } from "@/server/auth/read-flash";

describe("readFormFlash", () => {
  beforeEach(() => forwarded.clear());

  it("returns an empty flash when the proxy forwarded none", async () => {
    await expect(readFormFlash()).resolves.toEqual({ errors: {}, values: {} });
  });

  it("decodes the flash forwarded by the proxy", async () => {
    const flash = { errors: { form: "E-mail ou senha inválidos" }, values: { email: "ana@exemplo.test" } };
    forwarded.set("x-catraca-flash", encodeFlash(flash));

    await expect(readFormFlash()).resolves.toEqual(flash);
  });
});
