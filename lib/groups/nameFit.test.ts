import { expect, it } from "vitest";
import { nameFit } from "./nameFit";

it("only a name with a long word gets smaller, and never too small to read", () => {
  expect([nameFit("Asha"), nameFit("Asha K"), nameFit("Mary Beth Ann"), nameFit("ประตูทางเข้าหลัก")]).toEqual([undefined, undefined, undefined, undefined]);
  expect(nameFit("Christopher")).toEqual({ fontSize: "0.86em" });
  expect(nameFit("Venkatanarasimharajuvaripeta")).toEqual({ fontSize: "0.8em" });
});
