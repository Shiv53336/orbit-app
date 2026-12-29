"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

/** White with round corners under a bold label, as the fields of a stop or a booking. Field edges pass 3:1 (border-control); text is 16 px everywhere so phones don't zoom in. */
export const fieldCls =
  "w-full min-h-[54px] px-4 py-2.5 rounded-2xl bg-card border-[1.5px] border-control text-base font-semibold text-ink placeholder:text-placeholder placeholder:font-medium focus:outline-2 focus:-outline-offset-1 focus:outline-orbit-600 aria-[invalid=true]:border-danger transition disabled:opacity-45";
export const fieldLabelCls = "block t-label font-bold text-ink mb-1.5";

interface Slots {
  label?: ReactNode;
  /** Shown under the field */
  helper?: ReactNode;
  /** Replaces the helper and marks the field invalid */
  error?: ReactNode;
  wrapperClassName?: string;
}

function FieldShell({ id, label, helper, error, wrapperClassName, children }: Slots & { id: string; children: ReactNode }) {
  return (
    <div className={wrapperClassName}>
      {label != null && (
        <label htmlFor={id} className={fieldLabelCls}>
          {label}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-msg`} className="t-label font-semibold text-danger mt-1.5">
          {error}
        </p>
      ) : (
        helper != null && (
          <p id={`${id}-msg`} className="t-label text-muted mt-1.5">
            {helper}
          </p>
        )
      )}
    </div>
  );
}

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & Slots>(function TextField({ label, helper, error, wrapperClassName, className, id, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell id={fid} label={label} helper={helper} error={error} wrapperClassName={wrapperClassName}>
      <input ref={ref} id={fid} aria-invalid={error ? true : undefined} aria-describedby={error || helper ? `${fid}-msg` : undefined} className={cn(fieldCls, className)} {...rest} />
    </FieldShell>
  );
});

export const TextArea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & Slots>(function TextArea({ label, helper, error, wrapperClassName, className, id, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell id={fid} label={label} helper={helper} error={error} wrapperClassName={wrapperClassName}>
      <textarea ref={ref} id={fid} aria-invalid={error ? true : undefined} aria-describedby={error || helper ? `${fid}-msg` : undefined} className={cn(fieldCls, "resize-none", className)} {...rest} />
    </FieldShell>
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & Slots>(function Select({ label, helper, error, wrapperClassName, className, id, children, ...rest }, ref) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell id={fid} label={label} helper={helper} error={error} wrapperClassName={wrapperClassName}>
      <select ref={ref} id={fid} aria-invalid={error ? true : undefined} aria-describedby={error || helper ? `${fid}-msg` : undefined} className={cn(fieldCls, "px-3", className)} {...rest}>
        {children}
      </select>
    </FieldShell>
  );
});
