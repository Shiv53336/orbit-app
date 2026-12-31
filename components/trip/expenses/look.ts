import type { CSSProperties } from "react";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/types";

/** Orbit's own drawing for each type of expense (public/art, made for this app: no credit needed). Each says its type anywhere in the world; food is drawn as it is where the trip is (lib/stopArt.ts mealArt). */
export const CATEGORY_ART: Record<Exclude<ExpenseCategory, "Food">, string> = {
  Stay: "/art/cost-stay.jpg",
  Travel: "/art/cost-travel.jpg",
  Tickets: "/art/cost-tickets.jpg",
  Shopping: "/art/cost-shopping.jpg",
  "Car/Parking": "/art/cost-car.jpg",
  "Fuel & FASTag": "/art/cost-fuel.jpg",
  Misc: "/art/cost-other.jpg",
};

/** The order they are offered in: the everyday ones first. Any type added later comes after them. */
const FIRST: ExpenseCategory[] = ["Food", "Stay", "Travel", "Tickets", "Shopping", "Car/Parking", "Fuel & FASTag", "Misc"];
export const CATEGORY_ORDER: ExpenseCategory[] = [...FIRST, ...EXPENSE_CATEGORIES.filter((c) => !FIRST.includes(c))];

/** How many characters a figure has, for the styles that size it to its box (money.css). */
export const len = (text: string): CSSProperties => ({ "--l": Math.max(1, text.length) }) as CSSProperties;

/** The longest word in these names, for the grids that must not break one in two (money.css .mn-cats, .mn-g4). */
export const longest = (names: string[]): CSSProperties => ({ "--n": Math.min(14, Math.max(4, ...names.flatMap((n) => n.split(/[\s/]+/).map((w) => w.length)))) }) as CSSProperties;
