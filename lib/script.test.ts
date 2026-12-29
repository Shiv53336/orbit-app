import { describe, expect, it } from "vitest";
import { textLanguage } from "./script";

const lang = (t: string, hint?: string) => textLanguage(t, hint)?.lang ?? null;

describe("textLanguage", () => {
  it("leaves the app's own words alone", () => {
    for (const t of ["Add a stop", "Café Müller, 4:30 PM", "₹1,200", "☕ Tea", "Đà Nẵng", "", "→ 12 km"]) expect(textLanguage(t), t).toBeNull();
  });
  it("knows a language by its letters", () => {
    expect(lang("काशी विश्वनाथ मंदिर")).toBe("hi");
    expect(lang("清水寺")).toBe("zh");
    expect(lang("清水寺の夕日")).toBe("ja");
    expect(lang("서울역")).toBe("ko");
    expect(lang("วัดโพธิ์")).toBe("th");
    expect(lang("Красная площадь")).toBe("ru");
    expect(lang("Київ")).toBe("uk");
    expect(lang("Ακρόπολη")).toBe("el");
    expect(lang("மீனாட்சி அம்மன்")).toBe("ta");
  });
  it("goes by the plan's language where several share the letters", () => {
    expect(lang("काशी विश्वनाथ", "Marathi")).toBe("mr");
    expect(lang("清水寺", "Japanese")).toBe("ja");
    // A hint for other letters says nothing here
    expect(lang("서울역", "Marathi")).toBe("ko");
  });
  it("says which languages are read from the right", () => {
    expect(textLanguage("احجز الفندق.")).toEqual({ lang: "ar", rtl: true });
    expect(textLanguage("ہوٹل بک کریں۔")).toEqual({ lang: "ur", rtl: true });
    expect(textLanguage("להזמין מלון")).toEqual({ lang: "he", rtl: true });
    expect(textLanguage("होटल")?.rtl).toBe(false);
  });
  it("goes by most of the letters", () => {
    expect(lang("Book Hotel Al Noor (النور)")).toBeNull();
    expect(lang("فندق النور الكبير 4:30 PM")).toBe("ar");
  });
});
