"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { MAX_TRIP_DAYS, addDays, fmtDateRange, fmtTripRange, spanDays, toISODate } from "@/lib/dates";
import { forgetBlobUrl, useOnline } from "@/lib/hooks";
import { newId } from "@/lib/ids";
import { COVER_PRESETS, renderCoverPreset, type CoverPreset } from "@/lib/cover-presets";
import { squareCover } from "@/lib/image";
import { defaultBadge } from "@/lib/migrate";
import { formatBytes } from "@/lib/money";
import { setOutcome } from "@/lib/onboarding";
import { patchTripUI } from "@/lib/ui-state";
import { cachedPhoto, creditLine, fetchPlacePhoto, photoKey, rememberPhoto, type PlacePhoto } from "@/lib/placePhoto";
import { fitDays, spanLabel, toDestinations, type PlaceStay } from "@/lib/destinations";
import { searchPlaces, type PlaceHit } from "@/lib/geo";
import { repo } from "@/lib/repo";
import { codeFromInput, navigate } from "@/lib/router";
import { BADGE_COLOR_CLASS } from "@/lib/theme";
import { BADGE_COLORS, BADGE_ICONS, type AppUser, type BadgeColor, type BadgeIcon, type Photo, type Trip, type TripBadge, type TripTheme } from "@/lib/types";
import { Icon } from "../ui/Icon";
import { Avatar } from "../ui/Avatar";
import { DateRangeSheet } from "../ui/DateRangeSheet";
import { Sheet } from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { BADGE_ICON_META, BadgeGlyph, BadgeTile } from "../ui/TripBadge";
import { Segmented } from "../ui/Segmented";
import { cn } from "../ui/cn";
import { inputCls, labelCls, primaryBtn } from "../ui/form";

/** `cover.source` when the cover is the photo Orbit found for the trip's name */
const PLACE_COVER = "place";

const COLOR_THEME: Record<BadgeColor, TripTheme> = { indigo: "orbit", amber: "sunset", emerald: "forest", sky: "ocean", rose: "blossom", violet: "orbit" };

function Thumb({ photo, onPick, active }: { photo: Photo; onPick: (blob: Blob) => void; active: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    let u: string | null = null;
    repo()
      .getBlob(photo.thumbKey)
      .then((b) => {
        if (!alive || !b) return;
        u = URL.createObjectURL(b);
        setUrl(u);
      });
    return () => {
      alive = false;
      if (u) URL.revokeObjectURL(u);
    };
  }, [photo.thumbKey]);
  return (
    <button
      type="button"
      onClick={async () => {
        const b = await repo().getBlob(photo.blobKey);
        if (b) onPick(b);
      }}
      aria-label={`Use ${photo.caption || photo.fileName} as the badge`}
      className={cn("relative h-16 rounded-xl overflow-hidden border-2 transition bg-well", active ? "border-orbit-600 ring-2 ring-orbit-500/30" : "border-transparent")}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" className="w-full h-full object-cover" />}
    </button>
  );
}

/** A suggested trip that fills in the New trip form; nothing is created until the person taps Create trip. */
export type TripDraft = { name: string; start: string; end: string; icon: BadgeIcon; color: BadgeColor; hint?: string };

/**
 * Screen 2 "New trip" / "Edit Badge": name + dates, and a badge that's
 * either a vector icon on a colour or a 256×256 photo compressed on the device.
 */
export function OrbitEditorSheet({ user, trip, photos = [], draft, onClose }: { user: AppUser; trip?: Trip; photos?: Photo[]; draft?: TripDraft; onClose: () => void }) {
  const editing = !!trip;
  const current = trip ? trip.badge ?? defaultBadge(trip.theme) : null;
  const currentPhoto = current?.kind === "photo" ? current : null;
  const [name, setName] = useState(draft?.name ?? "");
  const [start, setStart] = useState(() => draft?.start ?? toISODate(addDays(new Date(), 7)));
  const [end, setEnd] = useState(() => draft?.end ?? toISODate(addDays(new Date(), 10)));
  const [tab, setTab] = useState<"icon" | "photo">(currentPhoto ? "photo" : "icon");
  const [icon, setIcon] = useState<BadgeIcon>(current?.kind === "icon" ? current.icon : draft?.icon ?? "compass");
  const [color, setColor] = useState<BadgeColor>(current?.kind === "icon" ? current.color : draft?.color ?? "indigo");
  const [cover, setCover] = useState<{ blob: Blob; url: string; source: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // A new trip named after a place gets that place's photo as its cover, until the person picks something themselves
  const online = useOnline();
  const [place, setPlace] = useState<PlacePhoto | null>(null);
  const [chose, setChose] = useState(false);

  /** The photo found for the name, kept outside state so "Create trip" can use it even if it lands while saving */
  const auto = useRef<{ photo: PlacePhoto; blob: Blob } | null>(null);
  /** Settles when the lookup in progress ends, whatever the outcome */
  const pending = useRef<Promise<void> | null>(null);
  /** Editing a badge: a photo of the place the trip is named after, offered but not applied */
  const [suggest, setSuggest] = useState<{ photo: PlacePhoto; blob: Blob; url: string } | null>(null);

  useEffect(() => {
    if (!online || (!editing && chose) || (editing && suggest)) return;
    const q = (trip ? trip.name : name).trim();
    if (!editing) {
      auto.current = null;
      setPlace(null);
      setCover((c) => (c?.source === PLACE_COVER ? null : c));
      setTab((t) => (t === "photo" ? "icon" : t));
    }
    if (q.length < 3) return;
    const ctrl = new AbortController();
    let done = () => {};
    const job = new Promise<void>((r) => (done = r));
    pending.current = job;
    const timer = setTimeout(
      async () => {
        try {
          const photo = await fetchPlacePhoto(q, null, ctrl.signal, 640);
          if (ctrl.signal.aborted) return;
          // Remembered for the trip itself: "Pick places" on its empty plan uses the same answer
          rememberPhoto(photoKey(q), photo);
          if (!photo) return;
          const res = await fetch(photo.thumb, { signal: ctrl.signal, referrerPolicy: "no-referrer" });
          if (!res.ok) return;
          const blob = await squareCover(await res.blob());
          if (ctrl.signal.aborted) return;
          if (editing) {
            setSuggest({ photo, blob, url: URL.createObjectURL(blob) });
            return;
          }
          auto.current = { photo, blob };
          setCover({ blob, url: URL.createObjectURL(blob), source: PLACE_COVER });
          setPlace(photo);
          setTab("photo");
        } catch {
          // No photo: the trip keeps its icon.
        } finally {
          done();
          if (pending.current === job) pending.current = null;
        }
      },
      editing ? 0 : 700,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
      done();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, editing, chose, online]);

  useEffect(
    () => () => {
      if (suggest) URL.revokeObjectURL(suggest.url);
    },
    [suggest],
  );

  useEffect(
    () => () => {
      if (cover) URL.revokeObjectURL(cover.url);
    },
    [cover],
  );

  const [picking, setPicking] = useState(false);
  const span = spanDays(start, end);
  const datesOk = span >= 1;
  const days = Math.max(1, Math.min(MAX_TRIP_DAYS, span));
  const keepPhoto = tab === "photo" && !cover && !!currentPhoto;

  // A trip to several places: each one with its days, in order. Only kept when there are two or more.
  const [multi, setMulti] = useState(false);
  const [stays, setStays] = useState<PlaceStay[]>([]);
  const [placeQ, setPlaceQ] = useState("");
  const [placeHits, setPlaceHits] = useState<PlaceHit[]>([]);
  const staysTotal = stays.reduce((a, b) => a + b.days, 0);
  const staysOk = !multi || stays.length < 2 || staysTotal === days;
  // New dates: the stays follow, changing as little as possible
  useEffect(() => {
    setStays((list) => {
      const fit = fitDays(
        list.map((x) => x.days),
        days,
      );
      return fit.every((d, i) => d === list[i].days) ? list : list.map((x, i) => ({ ...x, days: fit[i] }));
    });
  }, [days]);
  useEffect(() => {
    const q = placeQ.trim();
    if (!online || q.length < 2) {
      setPlaceHits([]);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      const near = [...stays].reverse().find((x) => x.coords)?.coords ?? null;
      searchPlaces(q, near, ctrl.signal)
        .then((res) => !ctrl.signal.aborted && setPlaceHits(res.filter((h) => !stays.some((x) => x.name === h.label)).slice(0, 4)))
        .catch(() => !ctrl.signal.aborted && setPlaceHits([]));
    }, 400);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeQ, online]);

  function startMulti() {
    setMulti(true);
    if (!stays.length && place) setStays([{ id: newId(), name: place.title, coords: place.at ?? null, days }]);
  }
  function addStay(h: PlaceHit) {
    const next = [...stays, { id: newId(), name: h.label, coords: h.coords, days: 1 }];
    const fit = fitDays(
      next.map((x) => x.days),
      days,
    );
    setStays(next.map((x, i) => ({ ...x, days: fit[i] })));
    setPlaceQ("");
    setPlaceHits([]);
  }
  function removeStay(id: string) {
    const next = stays.filter((x) => x.id !== id);
    const fit = fitDays(
      next.map((x) => x.days),
      days,
    );
    setStays(next.map((x, i) => ({ ...x, days: fit[i] })));
  }
  const stepStay = (id: string, by: number) => setStays((list) => list.map((x) => (x.id === id ? { ...x, days: Math.max(1, Math.min(days, x.days + by)) } : x)));
  const previewBadge: TripBadge =
    tab === "photo" && cover ? { kind: "photo", blobKey: "", bytes: cover.blob.size } : keepPhoto && currentPhoto ? currentPhoto : { kind: "icon", icon, color };

  async function pickPhoto(file: Blob, source: string) {
    try {
      const blob = await squareCover(file);
      setChose(true);
      setPlace(null);
      setCover({ blob, url: URL.createObjectURL(blob), source });
      setTab("photo");
    } catch {
      toast("Couldn't read that image");
    }
  }

  async function pickPreset(p: CoverPreset) {
    try {
      const blob = await renderCoverPreset(p);
      setChose(true);
      setPlace(null);
      setCover({ blob, url: URL.createObjectURL(blob), source: p.id });
    } catch {
      toast("Couldn't draw that cover");
    }
  }

  async function storeCover(): Promise<TripBadge | null> {
    if (!cover) return null;
    const blobKey = `badge-${newId()}`;
    await repo().putBlob(blobKey, cover.blob);
    return { kind: "photo", blobKey, bytes: cover.blob.size, ...(place && cover.source === PLACE_COVER ? { credit: { text: creditLine(place), url: place.source } } : {}) };
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (trip) {
        let badge: TripBadge = { kind: "icon", icon, color };
        if (tab === "photo") badge = (await storeCover()) ?? currentPhoto ?? badge;
        if (currentPhoto && (badge.kind !== "photo" || badge.blobKey !== currentPhoto.blobKey)) {
          await repo().deleteBlob(currentPhoto.blobKey);
          forgetBlobUrl(currentPhoto.blobKey);
        }
        await repo().updateTrip(trip.id, { badge, ...(badge.kind === "icon" ? { theme: COLOR_THEME[badge.color] } : {}) });
        toast("Trip badge updated");
        onClose();
        return;
      }
      if (!datesOk) {
        toast("End date is before the start date");
        return;
      }
      if (!staysOk) {
        toast(`The places add up to ${staysTotal} days. Make them ${days}.`);
        return;
      }
      const destinations = multi && stays.length > 1 ? toDestinations(stays) : undefined;
      // Tapped Create while the photo for this name was still on its way: give it a moment
      if (!chose && pending.current) await Promise.race([pending.current, new Promise((r) => setTimeout(r, 3000))]);
      const late = !chose && !(tab === "photo" && cover) ? auto.current : null;
      let photoBadge: TripBadge | null = null;
      if (late) {
        const blobKey = `badge-${newId()}`;
        await repo().putBlob(blobKey, late.blob);
        photoBadge = { kind: "photo", blobKey, bytes: late.blob.size, credit: { text: creditLine(late.photo), url: late.photo.source } };
      } else if (tab === "photo") photoBadge = await storeCover();
      const created = await repo().createTrip(
        { name: name.trim(), startDate: start, dayCount: days, travelerNames: [], theme: COLOR_THEME[color], badge: photoBadge ?? { kind: "icon", icon, color }, destinations },
        user,
      );
      toast(`Created “${created.name}”`);
      // Named after a place: its empty plan opens with places to pick there
      // (A trip to several places offers places on each one's first day instead)
      if (!destinations && cachedPhoto(photoKey(created.name))?.at) patchTripUI(created.id, { pickPlaces: true });
      onClose();
      navigate({ name: "trip", tripId: created.id, tab: "itinerary" });
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const [showBadge, setShowBadge] = useState(false);
  const canSubmit = !busy && (editing || (!!name.trim() && datesOk && staysOk)) && !(tab === "photo" && !cover && !keepPhoto);
  const coverBytes = cover ? cover.blob.size : keepPhoto ? currentPhoto?.bytes ?? 0 : 0;

  return (
    <Sheet
      open
      onClose={onClose}
      title={trip ? `Edit badge · ${trip.name}` : "New trip"}
      footer={
        <button type="submit" form="orbit-form" disabled={!canSubmit} className={primaryBtn}>
          {busy ? "Saving…" : editing ? "Save badge" : "Create trip"}
        </button>
      }
    >
      <form id="orbit-form" onSubmit={submit} className="space-y-4">
        <div className="flex items-center gap-3">
          <BadgeTile badge={previewBadge} previewUrl={tab === "photo" ? cover?.url : null} />
          {trip ? (
            <p className="text-xs text-muted leading-relaxed">Shown on the Home card for everyone in {trip.name}.</p>
          ) : (
            <input required autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., Lisbon long weekend" aria-label="Trip name" className={cn(inputCls, "flex-1 min-w-0 font-semibold")} />
          )}
        </div>

        {!editing && place && cover?.source === PLACE_COVER && (
          <div className="relative h-32 rounded-2xl overflow-hidden border border-line bg-well">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover.url} alt={`Photo of ${place.title}`} className="absolute inset-0 w-full h-full object-cover" />
            <div className="absolute inset-0 bg-linear-to-t from-stone-950/75 via-stone-950/10 to-transparent" aria-hidden />
            <div className="absolute left-3 right-12 bottom-2.5 text-white">
              <p className="t-label font-extrabold truncate">{place.title}</p>
              <a href={place.source} target="_blank" rel="noopener noreferrer" className="block t-caption font-medium text-white/85 truncate underline-offset-2 hover:underline">
                {creditLine(place)}
              </a>
            </div>
            <button
              type="button"
              onClick={() => {
                setChose(true);
                setPlace(null);
                setCover(null);
                setTab("icon");
              }}
              aria-label="Don't use this photo"
              className="absolute top-2 right-2 w-9 h-9 rounded-full bg-stone-950/55 text-white flex items-center justify-center hover:bg-stone-950/75 transition"
            >
              <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
            </button>
          </div>
        )}
        {editing && suggest && cover?.source !== PLACE_COVER && currentPhoto?.credit?.url !== suggest.photo.source && (
          <div className="flex items-center gap-3 p-2.5 rounded-2xl border border-line bg-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={suggest.url} alt={`Photo of ${suggest.photo.title}`} className="w-14 h-14 rounded-xl object-cover bg-well shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block t-label font-extrabold text-ink truncate">Photo of {suggest.photo.title}</span>
              <span className="block t-caption font-medium text-muted truncate">{creditLine(suggest.photo)}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setChose(true);
                setPlace(suggest.photo);
                setCover({ blob: suggest.blob, url: URL.createObjectURL(suggest.blob), source: PLACE_COVER });
                setTab("photo");
              }}
              className="min-h-10 px-3.5 rounded-full bg-orbit-600 hover:bg-orbit-700 text-white t-caption font-extrabold transition shrink-0"
            >
              Use photo
            </button>
          </div>
        )}
        {editing && currentPhoto?.credit && tab === "photo" && !cover && (
          <a href={currentPhoto.credit.url} target="_blank" rel="noopener noreferrer" className="block t-caption font-medium text-muted underline-offset-2 hover:underline">
            {currentPhoto.credit.text}
          </a>
        )}

        {!editing && (
          <div>
            <span className={cn(labelCls, "font-bold")} id="orb-dates-label">
              Dates
            </span>
            <button
              type="button"
              onClick={() => setPicking(true)}
              aria-labelledby="orb-dates-label orb-dates-value"
              className={cn(inputCls, "min-h-12 flex items-center justify-between gap-2 text-left font-semibold")}
            >
              <span id="orb-dates-value" className="flex items-center gap-2 min-w-0">
                <Icon name="calendar" className="w-4.5 h-4.5 text-orbit-600 shrink-0" strokeWidth={2} />
                <span className="truncate">{fmtDateRange(start, end, true)}</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-gold-50 text-gold-800 t-caption font-bold shrink-0">
                {days} {days === 1 ? "day" : "days"}
              </span>
            </button>
            {draft?.hint && <p className="t-caption font-medium text-muted mt-1.5 leading-relaxed">{draft.hint}</p>}
          </div>
        )}
        {picking && (
          <DateRangeSheet
            start={start}
            end={end}
            title="Trip dates"
            onConfirm={(a, b) => {
              setStart(a);
              setEnd(b);
            }}
            onClose={() => setPicking(false)}
          />
        )}

        {!editing && !multi && (
          <button type="button" onClick={startMulti} className="w-full min-h-11 flex items-center gap-2 t-label font-bold text-orbit-700">
            <Icon name="pin" className="w-4 h-4 shrink-0" strokeWidth={2.2} />
            Going to more than one place?
          </button>
        )}
        {!editing && multi && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className={cn(labelCls, "font-bold mb-0")}>Places, in order</span>
              {stays.length > 1 && (
                <span className={cn("px-2.5 py-0.5 rounded-full t-caption font-extrabold", staysOk ? "bg-gold-50 text-gold-800" : "bg-rose-50 text-rose-800 dark:bg-rose-500/15 dark:text-rose-200")}>
                  {staysTotal} of {days} days
                </span>
              )}
            </div>
            <ul className="space-y-2">
              {toDestinations(stays).map((d, i) => {
                const stay = stays[i];
                return (
                  <li key={d.id} className="flex items-center gap-2.5 p-2.5 rounded-2xl border border-line bg-card">
                    <span className="w-9 h-9 rounded-full bg-orbit-50 text-orbit-700 flex items-center justify-center shrink-0 t-label font-extrabold" aria-hidden>
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block t-label font-extrabold text-ink truncate">{d.name}</span>
                      <span className="block t-caption font-medium text-muted">{spanLabel(d.fromDay, d.toDay)}</span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => stepStay(stay.id, -1)} disabled={stay.days <= 1} aria-label={`One day less in ${d.name}`} className="w-9 h-9 rounded-full border border-control text-ink flex items-center justify-center disabled:opacity-40">
                        <Icon name="minus" className="w-4 h-4" strokeWidth={2.4} />
                      </button>
                      <span className="w-12 text-center t-label font-bold text-ink" aria-live="polite">
                        {stay.days} {stay.days === 1 ? "day" : "days"}
                      </span>
                      <button type="button" onClick={() => stepStay(stay.id, 1)} disabled={stay.days >= days} aria-label={`One day more in ${d.name}`} className="w-9 h-9 rounded-full border border-control text-ink flex items-center justify-center disabled:opacity-40">
                        <Icon name="plus" className="w-4 h-4" strokeWidth={2.4} />
                      </button>
                      <button type="button" onClick={() => removeStay(stay.id)} aria-label={`Remove ${d.name}`} className="w-9 h-9 rounded-full text-muted hover:text-ink flex items-center justify-center">
                        <Icon name="x" className="w-4 h-4" strokeWidth={2.4} />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
            <input
              value={placeQ}
              onChange={(e) => setPlaceQ(e.target.value)}
              placeholder={stays.length ? "+ Add a place" : "Search for the first place"}
              aria-label="Add a place"
              aria-describedby={placeHits.length ? "trip-place-hits" : undefined}
              className={cn(inputCls, "mt-2")}
            />
            {!online && <p className="t-caption font-medium text-muted mt-1.5">Searching for places needs the internet.</p>}
            {placeHits.length > 0 && (
              <ul id="trip-place-hits" className="mt-1.5 rounded-2xl border border-line bg-card divide-y divide-line overflow-hidden">
                {placeHits.map((h, i) => (
                  <li key={`${h.label}-${i}`}>
                    <button type="button" onClick={() => addStay(h)} className="w-full min-h-12 px-3 py-2 flex items-center gap-2.5 text-left hover:bg-well">
                      <Icon name="pin" className="w-4 h-4 text-orbit-600 shrink-0" strokeWidth={2.2} />
                      <span className="min-w-0 flex-1">
                        <span className="block t-label font-bold text-ink truncate">{h.label}</span>
                        {h.detail && <span className="block t-caption font-medium text-muted truncate">{h.detail}</span>}
                      </span>
                      <span className="t-caption font-extrabold text-orbit-700 shrink-0">Add</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {stays.length > 1 && !staysOk && (
              <p className="t-caption font-semibold text-rose-800 dark:text-rose-200 mt-1.5">
                {stays.length > days ? `That's more places than days. Remove one, or make the trip longer.` : `Make the places add up to ${days} days.`}
              </p>
            )}
          </div>
        )}

        {!editing && (
          <button type="button" onClick={() => setShowBadge((v) => !v)} aria-expanded={showBadge} className="w-full min-h-11 flex items-center justify-between gap-2 t-label font-bold text-orbit-700">
            <span>{showBadge ? "Hide icon and colour" : "Choose an icon and colour (optional)"}</span>
            <Icon name="chevronDown" className={cn("w-4 h-4 transition-transform", showBadge && "rotate-180")} strokeWidth={2.4} />
          </button>
        )}
        {(editing || showBadge) && (
        <div className="bg-well rounded-2xl p-3 border border-line space-y-3">
          <Segmented
            options={[
              { key: "icon", label: "Icon" },
              { key: "photo", label: "Photo" },
            ]}
            value={tab}
            onChange={(t) => {
              setChose(true);
              setTab(t);
            }}
          />
          {tab === "icon" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-4 gap-2">
                {BADGE_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => {
                      setChose(true);
                      setIcon(ic);
                    }}
                    aria-pressed={icon === ic}
                    className={cn("py-2 px-1 rounded-xl border flex flex-col items-center gap-1 transition", icon === ic ? BADGE_COLOR_CLASS[color].pick : "bg-card border-line text-muted hover:border-line")}
                  >
                    <BadgeGlyph icon={ic} className="w-5 h-5" />
                    <span className="text-xs font-bold leading-none">{BADGE_ICON_META[ic].label}</span>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-between pt-2.5 border-t border-line">
                <span className="t-eyebrow text-muted">Accent colour</span>
                <div className="flex items-center gap-3">
                  {BADGE_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      aria-label={c}
                      aria-pressed={color === c}
                      className={cn("relative w-7 h-7 rounded-full transition before:absolute before:-inset-2 before:content-['']", BADGE_COLOR_CLASS[c].dot, color === c ? cn("ring-2 ring-offset-2 scale-105", BADGE_COLOR_CLASS[c].ring) : "opacity-90 hover:opacity-100")}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="block w-full py-3 px-3 rounded-xl border-2 border-dashed border-orbit-300 bg-orbit-50/60 text-center hover:bg-orbit-50 cursor-pointer transition">
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void pickPhoto(f, "device");
                  }}
                />
                <span className="block text-xs font-bold text-orbit-600">+ Choose a cover photo</span>
                <span className="block text-xs text-muted mt-0.5">Cropped to a square</span>
              </label>

              <div className="flex items-center justify-between">
                <span className="t-eyebrow text-muted">Quick presets</span>
                <span className={cn("px-2 py-0.5 rounded-md text-xs font-bold", coverBytes ? "bg-emerald-50 text-emerald-700" : "bg-well text-muted")}>
                  256×256{coverBytes ? ` · ${formatBytes(coverBytes)}` : ""}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {COVER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => pickPreset(p)}
                    aria-pressed={cover?.source === p.id}
                    aria-label={`${p.label} cover`}
                    className={cn("h-14 rounded-xl flex flex-col items-center justify-center gap-0.5 border-2 transition", p.css, cover?.source === p.id ? "border-orbit-600 ring-2 ring-orbit-500/30" : "border-transparent")}
                  >
                    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      {p.paths.map((d) => (
                        <path key={d} d={d} />
                      ))}
                    </svg>
                    <span className="text-xs font-bold text-white/95">{p.label}</span>
                  </button>
                ))}
              </div>

              {photos.length > 0 && (
                <div>
                  <p className="t-eyebrow text-muted mb-1.5">From this trip&apos;s photos</p>
                  <div className="grid grid-cols-3 gap-2">
                    {photos.slice(0, 6).map((p) => (
                      <Thumb key={p.id} photo={p} active={cover?.source === p.id} onPick={(b) => pickPhoto(b, p.id)} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        )}
      </form>
    </Sheet>
  );
}

/** Join by invite code or a pasted WhatsApp invite link. */
export function JoinOrbitSheet({ user, onClose }: { user: AppUser; onClose: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Trip | null>(null);
  const [claim, setClaim] = useState("new");
  const [busy, setBusy] = useState(false);

  function openTrip(t: Trip) {
    onClose();
    navigate({ name: "trip", tripId: t.id, tab: "itinerary" });
  }

  async function lookup(input = code) {
    if (input.trim().length < 3) {
      setError("Enter the invite code your group shared, or paste the WhatsApp invite link");
      return;
    }
    const c = codeFromInput(input);
    let t: Trip | null;
    try {
      t = await repo().findTripByCode(c);
    } catch (err) {
      setError((err as Error).message);
      return;
    }
    if (!t) {
      setError(repo().kind === "local" ? `No trip with code ${c} on this device yet.` : `No trip found with code ${c}. Check the code with whoever shared it.`);
      return;
    }
    setError(null);
    if (t.memberUserIds.includes(user.id)) {
      openTrip(t);
      toast(`Switched to ${t.name}`);
      return;
    }
    if ((t.joinRequests ?? []).some((r) => r.userId === user.id)) {
      onClose();
      setOutcome({ kind: "requested", tripId: t.id });
      return;
    }
    const slot = t.members.find((m) => m.userId === null && m.name.toLowerCase() === user.name.toLowerCase());
    setClaim(slot?.id ?? "new");
    setFound(t);
  }

  async function paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        toast("Clipboard is empty");
        return;
      }
      setCode(text.trim());
      await lookup(text);
    } catch {
      toast("Paste into the box (long-press → Paste)");
    }
  }

  async function join() {
    if (!found) return;
    setBusy(true);
    try {
      if ((found.joinPolicy ?? "open") === "approval") {
        await repo().requestToJoin(found.id, user);
        onClose();
        setOutcome({ kind: "requested", tripId: found.id });
        return;
      }
      await repo().joinTrip(found.id, user, claim === "new" ? null : claim);
      toast(`Joined ${found.name}`);
      openTrip(found);
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const openSlots = found?.members.filter((m) => m.userId === null) ?? [];
  const locked = (found?.joinPolicy ?? "open") === "approval";
  const admin = found?.members.find((m) => m.role === "owner")?.name ?? "the admin";

  return (
    <Sheet open onClose={onClose} title={found ? `Join ${found.name}` : "Join a trip"}>
      {found ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-orbit-200 bg-orbit-50 p-3.5">
            <p className="t-eyebrow text-orbit-700/80">{found.code}</p>
            <p className="text-sm font-extrabold text-ink">{found.name}</p>
            <p className="text-xs text-muted">
              {fmtTripRange(found)} · Admin: {admin}
            </p>
          </div>
          {locked ? (
            <p className="text-xs text-gold-800 dark:text-amber-200 bg-gold-50 dark:bg-amber-500/15 border border-gold-200 dark:border-amber-500/30 rounded-xl p-3 leading-relaxed">{admin} approves each new member of this trip. You&apos;ll get access once they approve your request.</p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs font-bold text-ink">Which member are you?</p>
              {openSlots.map((m) => (
                <label key={m.id} className={cn("flex items-center gap-2.5 p-2.5 rounded-xl border transition", claim === m.id ? "border-orbit-500 bg-orbit-50" : "border-line bg-card")}>
                  <input type="radio" name="claim" className="accent-orbit-600" checked={claim === m.id} onChange={() => setClaim(m.id)} />
                  <Avatar member={m} />
                  <span className="text-sm font-bold text-ink">I&apos;m {m.name}</span>
                </label>
              ))}
              <label className={cn("flex items-center gap-2.5 p-2.5 rounded-xl border transition", claim === "new" ? "border-orbit-500 bg-orbit-50" : "border-line bg-card")}>
                <input type="radio" name="claim" className="accent-orbit-600" checked={claim === "new"} onChange={() => setClaim("new")} />
                <span className="text-sm font-bold text-ink">Join as a new member ({user.name})</span>
              </label>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setFound(null)} className="py-3 rounded-2xl bg-well text-ink font-bold text-sm">
              Back
            </button>
            <button type="button" onClick={join} disabled={busy} className="py-3 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white font-bold text-sm disabled:opacity-50">
              {locked ? "Request access" : "Join trip"}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void lookup();
          }}
        >
          <input
            autoFocus
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setError(null);
            }}
            placeholder="Enter invite code or paste WhatsApp link"
            aria-label="Invite code or link"
            autoCapitalize="characters"
            className="w-full px-4 py-3 rounded-2xl bg-well border border-control text-base md:text-xs font-bold text-ink focus:outline-none focus:border-orbit-500"
          />
          {error && <p className="text-xs font-semibold text-gold-800 leading-relaxed">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button type="submit" className="py-3 rounded-2xl bg-orbit-600 hover:bg-orbit-700 text-white text-xs font-bold shadow-sm transition">
              Join trip
            </button>
            <button type="button" onClick={paste} className="py-3 rounded-2xl bg-well text-ink text-xs font-bold transition">
              Paste link
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}
