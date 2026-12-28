import { Img, type TripPicture } from "../../paper";
import { cn } from "../../ui/cn";

/** The trip's picture as a postage stamp; without a picture, the place where it will go. */
export function Stamp({ picture }: { picture: TripPicture | null }) {
  return (
    <span className={cn("ah-stamp", !picture && "ah-stamp-none")} aria-hidden>
      <i>{picture && <Img sources={picture.credit ? picture.sources.slice(1) : picture.sources} eager />}</i>
    </span>
  );
}
