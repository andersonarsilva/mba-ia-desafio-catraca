import { localDateTimeToUtc, utcToLocalDateTime, utcToOffsetIso } from "@/server/events/local-datetime";

const SAO_PAULO = "America/Sao_Paulo";

describe("local datetime", () => {
  it("interprets local time in the app timezone", () => {
    expect(localDateTimeToUtc("2027-03-10T20:00", SAO_PAULO)?.toISOString()).toBe("2027-03-10T23:00:00.000Z");
  });

  it("handles timezones with daylight saving time", () => {
    expect(localDateTimeToUtc("2027-07-01T12:00", "America/New_York")?.toISOString()).toBe("2027-07-01T16:00:00.000Z");
    expect(localDateTimeToUtc("2027-01-01T12:00", "America/New_York")?.toISOString()).toBe("2027-01-01T17:00:00.000Z");
  });

  it("rejects wall-clock times skipped by a daylight saving gap", () => {
    expect(localDateTimeToUtc("2027-03-14T02:30", "America/New_York")).toBeNull();
  });

  it.each(["", "2027-03-10", "2027-03-10 20:00", "2027-13-10T20:00", "2027-02-30T20:00", "2027-03-10T24:00", "abc"])(
    "rejects malformed value %p",
    (value) => {
      expect(localDateTimeToUtc(value, SAO_PAULO)).toBeNull();
    },
  );

  it("formats an instant as local datetime input", () => {
    expect(utcToLocalDateTime(new Date("2027-03-10T23:00:00Z"), SAO_PAULO)).toBe("2027-03-10T20:00");
    expect(utcToLocalDateTime(new Date("2027-01-01T03:05:00Z"), SAO_PAULO)).toBe("2027-01-01T00:05");
  });

  it("round-trips local values", () => {
    const instant = localDateTimeToUtc("2027-12-31T23:59", SAO_PAULO);
    expect(instant && utcToLocalDateTime(instant, SAO_PAULO)).toBe("2027-12-31T23:59");
  });

  it("formats an instant as ISO 8601 with the zone offset", () => {
    expect(utcToOffsetIso(new Date("2026-12-06T00:00:00Z"), SAO_PAULO)).toBe("2026-12-05T21:00:00-03:00");
    expect(utcToOffsetIso(new Date("2026-12-06T00:00:00Z"), "UTC")).toBe("2026-12-06T00:00:00+00:00");
    expect(utcToOffsetIso(new Date("2027-01-01T00:00:00Z"), "Asia/Kolkata")).toBe("2027-01-01T05:30:00+05:30");
  });
});
