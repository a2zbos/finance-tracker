import { describe, expect, it } from "vitest";
import { formatCompactINR, formatINR, parseRupees, rupees } from "@/lib/money";

describe("money", () => {
  it("formats with Indian grouping", () => {
    expect(formatINR(rupees(100000))).toBe("₹1,00,000");
    expect(formatINR(10000050)).toBe("₹1,00,000.50");
    expect(formatINR(rupees(12345678))).toBe("₹1,23,45,678");
  });
  it("compacts to K / L / Cr", () => {
    expect(formatCompactINR(rupees(1500))).toBe("₹1.5K");
    expect(formatCompactINR(rupees(250000))).toBe("₹2.5L");
    expect(formatCompactINR(rupees(31000000))).toBe("₹3.1Cr");
    expect(formatCompactINR(-rupees(500))).toBe("-₹500");
  });
  it("parses rupee strings to integer paise", () => {
    expect(parseRupees("1,250.5")).toBe(125050);
    expect(parseRupees("₹ 99")).toBe(9900);
    expect(parseRupees("0.07")).toBe(7);
    expect(parseRupees("1.234")).toBeNull();
    expect(parseRupees("abc")).toBeNull();
  });
  it("avoids float drift", () => {
    expect(rupees(0.1) + rupees(0.2)).toBe(rupees(0.3));
  });
});
