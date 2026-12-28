import { cn } from "../../ui/cn";
import "./feedback.css";

export const STAR = "M12 2.6l2.9 5.9 6.5.95-4.7 4.6 1.1 6.45L12 17.45 6.2 20.5l1.1-6.45-4.7-4.6 6.5-.95z";

export function StarShape() {
  return (
    <svg aria-hidden viewBox="0 0 24 24">
      <path d={STAR} />
    </svg>
  );
}

const FIVE = [1, 2, 3, 4, 5];
const Row = () => (
  <i>
    {FIVE.map((n) => (
      <StarShape key={n} />
    ))}
  </i>
);

/** Five stars, filled as far as the score goes: 4.6 fills a little more than half of the last one. */
export function StarRow({ value, size }: { value: number; size: number }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="fb-stars" style={{ "--s": `${size}px`, "--v": `${(value / 5) * 100}%` } as React.CSSProperties}>
      <Row />
      <Row />
    </span>
  );
}

/** One question of the form: five stars to tap. `all`: the big one, for the whole trip. */
export function StarPick({ label, note, value, onPick, all }: { label: string; note?: string; value: number; onPick: (stars: number) => void; all?: boolean }) {
  return (
    <div role="radiogroup" aria-label={note ? `${label}, ${note}` : label} className={cn("fb-q", all && "fb-q-all")}>
      <b>{label}</b>
      <span>
        {FIVE.map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n === 1 ? "" : "s"}`} onClick={() => onPick(n)} className={cn(n <= value && "fb-on")}>
            <StarShape />
          </button>
        ))}
      </span>
    </div>
  );
}
