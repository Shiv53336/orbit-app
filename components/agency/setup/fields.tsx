"use client";

import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";
import { withCountryCode } from "@/lib/agencySetup";
import { callableProblem, deviceRegion } from "@/lib/phone";

export type DetailKey = "name" | "city" | "phone";

/** The three things typed in: the same words, limits and keyboards in the first setup and in later edits */
export const DETAILS: Record<DetailKey, { label: string; short: string; hint: string; input: InputHTMLAttributes<HTMLInputElement> }> = {
  name: { label: "Agency name", short: "Name", hint: "Changes on your trips now and to come. Finished trips keep the old name.", input: { placeholder: "Shree Yatra Travels", maxLength: 50, autoComplete: "organization", autoCapitalize: "words" } },
  city: { label: "City", short: "City", hint: "Shows with your agency's name.", input: { placeholder: "Pune", maxLength: 40, autoComplete: "address-level2", autoCapitalize: "words" } },
  phone: { label: "Contact number", short: "Contact number", hint: "Travellers can call this number from their trip.", input: { placeholder: "+91 90000 20001", type: "tel", inputMode: "tel", maxLength: 20, autoComplete: "tel" } },
};

export const NAME_PROBLEM = "Enter your agency name.";
export const nameProblem = (name: string): string | null => (name.trim().length < 2 ? NAME_PROBLEM : null);

/** A field with the hint, or what is wrong with it, under it. */
export const Field = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { id: string; hint?: string; problem?: string | null; after?: ReactNode }>(function Field({ id, hint, problem, after, ...rest }, ref) {
  return (
    <>
      <input ref={ref} id={id} className="su-field" aria-invalid={problem ? true : undefined} aria-describedby={problem || hint ? `${id}-hint` : undefined} {...rest} />
      {problem ? (
        <p id={`${id}-hint`} role="alert" className="su-problem">
          {problem}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="su-hint">
            {hint}
          </p>
        )
      )}
      {after}
    </>
  );
});

/** One tap puts the country code in front, when the number is plainly one from the country this phone is in. */
export function CodeFix({ phone, onFix }: { phone: string; onFix: (phone: string) => void }) {
  const fixed = withCountryCode(phone, deviceRegion());
  if (!fixed || callableProblem(fixed)) return null;
  return (
    <button type="button" className="pp-quiet su-fix" onClick={() => onFix(fixed)}>
      Use {fixed}
    </button>
  );
}
