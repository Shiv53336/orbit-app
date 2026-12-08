"use client";

import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

/** Field edges pass 3:1 (border-control); text is 16 px everywhere so phones don't zoom in. */
export const fieldCls =
  "w-full px-3.5 py-2.5 rounded-xl bg-warmbg border border-control text-base text-ink placeholder:text-placeholder focus:outline-none focus:border-orbit-600 focus:ring-2 focus:ring-orbit-500/20 aria-[invalid=true]:border-danger transition disabled:opacity-45";
export const fieldLabelCls = "block t-label text-muted mb-1";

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
        <p id={`${id}-msg`} className="t-caption font-semibold text-danger mt-1.5">
          {error}
        </p>
      ) : (
        helper != null && (
          <p id={`${id}-msg`} className="t-caption text-muted mt-1.5">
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
