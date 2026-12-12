import { safeNext } from "@/server/auth/safe-next";

describe("safeNext", () => {
  it.each(["/my-tickets", "/", "/organizer/events/1?tab=checkin"])("keeps internal paths (%s)", (path) => {
    expect(safeNext(path)).toBe(path);
  });

  it.each(["//evil.com", "https://evil.com", "/\\evil.com", "", "my-tickets", null, undefined, 42])(
    "drops external targets (%p)",
    (target) => {
      expect(safeNext(target)).toBeNull();
    },
  );
});
