import type { CSSProperties } from "react";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/types";

/** Orbit's own drawing for each type of expense (public/art, made for this app: no credit needed). */
export const CATEGORY_ART: Record<ExpenseCategory, string> = {
  Food: "/art/cost-food.jpg",
  Stay: "/art/cost-stay.jpg",
  Tickets: "/art/cost-tickets.jpg",
  "Car/Parking": "/art/cost-car.jpg",
  "Fuel & FASTag": "/art/cost-fuel.jpg",
  Misc: "/art/cost-other.jpg",
};

/** The order they are offered in: the everyday ones first. Any type added later comes after them. */
const FIRST: ExpenseCategory[] = ["Food", "Stay", "Tickets", "Car/Parking", "Fuel & FASTag", "Misc"];
export const CATEGORY_ORDER: ExpenseCategory[] = [...FIRST, ...EXPENSE_CATEGORIES.filter((c) => !FIRST.includes(c))];

/** How many characters a figure has, for the styles that size it to its box (.mn-fit in money.css). */
export const len = (text: string): CSSProperties => ({ "--l": Math.max(1, text.length) }) as CSSProperties;
