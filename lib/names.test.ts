import { describe, expect, it } from "vitest";
import { NAME_MAX, dropTitles, findsPerson, greetName, initialOf, nameOverlap, namesInShort, sameName } from "./names";

describe("names", () => {
  it("keeps room for a full name", () => {
    expect(NAME_MAX).toBeGreaterThanOrEqual(80);
  });

  it("puts a letter in the circle, or the whole sign when the name has none", () => {
    expect(["Asha", "😀 Priya", " élodie", "प्रिया", "7 Seas"].map(initialOf)).toEqual(["A", "P", "É", "प", "7"]);
    expect(["😀", "👨‍👩‍👧 ", "🇮🇳"].map(initialOf)).toEqual(["😀", "👨‍👩‍👧", "🇮🇳"]);
    expect(initialOf("  ")).toBe("?");
    expect(greetName("😀 Priya")).toBe("Priya");
    // A title says nothing about who it is: "Hi Priya" and a circle with P
    expect(["Dr. Priya Nair", "Dr.Priya", "Mrs Asha Rao", "Haji Omar", "Dr"].map(initialOf)).toEqual(["P", "P", "A", "O", "D"]);
  });

  it("names a small group, and two of a big one", () => {
    expect(namesInShort(["Asha Rao", "Dr. Ravi Khan", "Mei"])).toBe("Asha, Ravi and Mei");
    expect([namesInShort([]), namesInShort(["Asha"]), namesInShort(["Asha", "Mei"])]).toEqual(["", "Asha", "Asha and Mei"]);
    expect(namesInShort(["Asha", "Mei", ...Array(36).fill("Sam")])).toBe("Asha, Mei and 36 others");
  });

  it("greets by the given name, not the title", () => {
    expect(greetName("Dr. Henry Whitfield")).toBe("Henry");
    expect(greetName("Mrs Asha Kulkarni")).toBe("Asha");
    expect(greetName("Prof.Meera Joshi")).toBe("Meera");
    expect(greetName("Hajjah Siti Nurhaliza binti Haji Tarudin")).toBe("Siti Nurhaliza");
    expect(greetName("Shri Ramesh Patil")).toBe("Ramesh");
    expect(greetName("Smt. Sunita Kale")).toBe("Sunita");
    expect(greetName("Tuan Haji Ahmad bin Ali")).toBe("Ahmad");
    expect(greetName("Puan Farah Lee")).toBe("Farah");
    expect(greetName("Oliver Bennett")).toBe("Oliver");
    expect(greetName("  Asha  ")).toBe("Asha");
  });

  it("uses the name as written when the first word is not what they are called", () => {
    expect(greetName("Nik Muhammad Faiz Hakimi bin Nik Abdul Rahman")).toBe("Nik Muhammad Faiz Hakimi");
    expect(greetName("Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli")).toBe("Wan Nur Aisyah Humaira");
    expect(greetName("Abdul Hafiz bin Zulkifli")).toBe("Abdul Hafiz");
    expect(greetName("K. Ramesh")).toBe("K. Ramesh");
    expect(greetName("Dr. Whitfield")).toBe("Dr. Whitfield");
    expect(greetName("Dr")).toBe("Dr");
  });

  it("drops titles in front only", () => {
    expect(dropTitles("Dr. Mrs. Asha Rao")).toBe("Asha Rao");
    expect(dropTitles("Haji")).toBe("Haji");
    expect(dropTitles("Asha Dr Rao")).toBe("Asha Dr Rao");
  });

  it("knows the same name whatever the capitals, spacing or title", () => {
    expect(sameName("Mrs. Asha  KULKARNI", "asha kulkarni")).toBe(true);
    expect(sameName("Wan Nur Aisyah", "WanNur Aisyah")).toBe(true);
    expect(sameName("José Núñez", "Jose Nunez")).toBe(true);
    expect(sameName("Asha Kulkarni", "Asha Kale")).toBe(false);
    expect(sameName("", "")).toBe(false);
  });

  it("counts the words two names share, leaving the parent's name out", () => {
    expect(nameOverlap("Wan Nur Aisyah", "Wan Nur Aisyah Humaira binti Wan Mohd Zulkifli")).toBe(3);
    expect(nameOverlap("Asha Kulkarni", "Asha R. Kulkarni")).toBe(2);
    expect(nameOverlap("Aisyah", "Wan Nur Aisyah Humaira")).toBe(1);
    expect(nameOverlap("Asha Kulkarni", "Asha Kale")).toBe(0);
    // A father is named inside his son's name, and is not his son
    expect(nameOverlap("Nik Abdul Rahman", "Nik Muhammad Faiz Hakimi bin Nik Abdul Rahman")).toBe(0);
  });

  it("finds a person by part of the name or of the number", () => {
    expect(findsPerson("", "Asha Kulkarni")).toBe(true);
    expect(findsPerson("kul as", "Asha Kulkarni")).toBe(true);
    expect(findsPerson("nunez", "José Núñez")).toBe(true);
    expect(findsPerson("ravi", "Asha Kulkarni")).toBe(false);
    expect(findsPerson("0112", "Asha", "+60 11-1234 5678")).toBe(false);
    expect(findsPerson("1234 5", "Asha", "+60 11-1234 5678")).toBe(true);
  });
});

describe("names in other scripts and orders (AGT-2, AGS-2, AGP-2)", () => {
  it("finds a letter with a stroke from any keyboard", () => {
    expect(findsPerson("lukasz", "Łukasz Nowak")).toBe(true);
    expect(findsPerson("soren", "Søren Dahl")).toBe(true);
    expect(findsPerson("dat", "Đạt Trần")).toBe(true);
    expect(findsPerson("strasse", "Anna Straße")).toBe(true);
    expect(findsPerson("Łukasz", "Lukasz Nowak")).toBe(true);
    expect(sameName("Łukasz Nowak", "Lukasz Nowak")).toBe(true);
  });

  it("two Hindi, Tamil, Bengali or Thai names with other vowels are two people", () => {
    expect(sameName("सीता", "सती")).toBe(false);
    expect(sameName("मीना", "मनु")).toBe(false);
    expect(sameName("மீனா", "மோனி")).toBe(false);
    expect(sameName("মিনা", "মনু")).toBe(false);
    expect(sameName("มานี", "มานะ")).toBe(false);
    expect(sameName("सीता", " सीता ")).toBe(true);
  });

  it("greets by the whole name when the family name stands first", () => {
    for (const name of ["Nguyễn Văn An", "Kim Min-jun", "Wang Xiaoming", "佐藤 健"]) expect(greetName(name)).toBe(name);
    expect(greetName("Asha Kulkarni")).toBe("Asha");
  });
});
