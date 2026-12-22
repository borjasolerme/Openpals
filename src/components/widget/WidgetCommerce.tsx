import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode } from "react";
import { MapPin, ShoppingBag, Star } from "lucide-react";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { RECEIPT_SUMS, type ReceiptItem } from "../../../shared/widget-commerce";
import { widgetNumber, widgetString, type WidgetNode } from "../../../shared/widget";
import { ScrollRow } from "../ScrollRow";
import { WidgetBadge, WidgetImage } from "./WidgetContent";
import { useWidgetForm, widgetActionUrl, widgetCanPress, WidgetButton } from "./WidgetControls";
import type { WidgetWhere } from "./WidgetNodes";

const TILE_PAD = 6;
const TILE = "min-w-0 rounded-2xl p-1.5 text-start";
const TILE_LINK = "cursor-pointer transition-colors hover:bg-fill-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus";
const TILE_WIDTH = "basis-50 max-w-72";
const TILE_STEP = 212;

function Rating({ node, className }: { node: WidgetNode; className?: string }) {
  const rating = widgetNumber(node, "rating");
  if (rating === undefined) return null;
  const reviews = widgetNumber(node, "reviews");
  const count = reviews === undefined ? undefined : reviews.toLocaleString();
  return (
    <span
      role="img"
      aria-label={count === undefined ? t("widget.rating", { rating }) : t("widget.ratingCount", { rating, count })}
      className={cn("inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums", className)}
    >
      <Star aria-hidden="true" size={12} fill="currentColor" className="text-warning" />
      <span className="font-medium text-ink">{rating.toFixed(1)}</span>
      {count !== undefined && <span className="text-ink-tertiary">({count})</span>}
    </span>
  );
}

function Media({ node, ratio, where, flush = false }: { node: WidgetNode; ratio: number; where: WidgetWhere; flush?: boolean }) {
  const src = widgetString(node, "image");
  if (!src) {
    return (
      <div aria-hidden="true" className="flex w-full items-center justify-center rounded-2xl bg-inset text-ink-quaternary" style={{ aspectRatio: String(ratio) }}>
        {node.type === "Product" ? <ShoppingBag size={24} /> : <MapPin size={24} />}
      </div>
    );
  }
  const image: WidgetNode = { type: "Image", id: `${node.id}.image`, src, alt: widgetString(node, "name"), aspectRatio: ratio, frame: true, ...(flush ? { flush: true } : { radius: 14 }) };
  return <WidgetImage node={image} where={where} />;
}

/**
 * A tile that opens its link holds the image's own Load button, so it cannot be an anchor around it (no nested
 * interactive content): it takes the link role and the Enter key.
 */
function Tile({ node, className, children }: { node: WidgetNode; className?: string; children: ReactNode }) {
  const form = useWidgetForm();
  const entry = form.actions.get(node.id);
  if (!entry) return <div className={cn(TILE, className)}>{children}</div>;
  const live = widgetCanPress(form, entry);
  const open = (event: MouseEvent<HTMLDivElement>) => {
    if (live && !(event.target as Element).closest("button")) form.press(node.id);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!live || event.target !== event.currentTarget || event.key !== "Enter") return;
    event.preventDefault();
    form.press(node.id);
  };
  return (
    <div
      role="link"
      tabIndex={live ? 0 : -1}
      aria-disabled={!live || undefined}
      aria-label={[widgetString(node, "name"), widgetString(node, "price")].filter(Boolean).join(", ")}
      title={widgetActionUrl(entry)}
      data-widget-ref={node.id}
      onClick={open}
      onKeyDown={onKeyDown}
      className={cn(TILE, live && TILE_LINK, className)}
    >
      {children}
    </div>
  );
}

function Address({ node, className }: { node: WidgetNode; className?: string }) {
  const form = useWidgetForm();
  const map = form.actions.get(`${node.id}.map`);
  const written = widgetString(node, "address");
  const address = written ?? (map ? t("widget.place.map") : undefined);
  if (!address) return null;
  const line = (
    <>
      <MapPin aria-hidden="true" size={13} className="mt-0.5 shrink-0" />
      <span dir="auto" className="min-w-0 break-words">{address}</span>
    </>
  );
  const shape = cn("flex min-w-0 items-start gap-1.5 text-start text-base text-ink-secondary", className);
  if (!map) return <div className={shape}>{line}</div>;
  return (
    <button
      type="button"
      data-widget-ref={`${node.id}.map`}
      disabled={!widgetCanPress(form, map)}
      aria-label={written ? t("widget.place.mapOf", { address: written }) : undefined}
      title={widgetActionUrl(map)}
      onClick={() => form.press(`${node.id}.map`)}
      className={cn(shape, "rounded-md underline decoration-ink/25 underline-offset-2 hover:text-ink hover:decoration-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus")}
    >
      {line}
    </button>
  );
}

function ProductTile({ node, media, className }: { node: WidgetNode; media: boolean; className?: string }) {
  const name = widgetString(node, "name") ?? "";
  const price = widgetString(node, "price");
  const shop = widgetString(node, "shop");
  return (
    <Tile node={node} className={cn("flex flex-col", className)}>
      {media && <Media node={node} ratio={1} where={{ axis: "col", gap: 0 }} />}
      <div dir="auto" title={name} className={cn("line-clamp-2 text-lg font-medium leading-5 text-ink", media && "mt-2.5")}>{name}</div>
      <div className="mt-auto min-w-0 pt-1">
        {price && <div dir="auto" className="text-lg font-semibold tabular-nums text-ink">{price}</div>}
        {shop && <div dir="auto" title={shop} className="truncate text-base text-ink-secondary">{shop}</div>}
        {node.rating !== undefined && <div className="mt-0.5 flex text-base text-ink-secondary"><Rating node={node} /></div>}
      </div>
    </Tile>
  );
}

function PlaceTile({ node, media, className }: { node: WidgetNode; media: boolean; className?: string }) {
  const name = widgetString(node, "name") ?? "";
  const price = widgetString(node, "price");
  return (
    <Tile node={node} className={className}>
      {media && <Media node={node} ratio={4 / 3} where={{ axis: "col", gap: 0 }} />}
      <div dir="auto" title={name} className={cn("line-clamp-2 text-lg font-medium leading-5 text-ink", media && "mt-2.5")}>{name}</div>
      {(price || node.rating !== undefined) && (
        <div className="mt-1 flex min-w-0 items-center gap-2 text-base text-ink-secondary">
          <Rating node={node} />
          {price && <span dir="auto" className="min-w-0 truncate">{price}</span>}
        </div>
      )}
      <Address node={node} className="mt-1" />
    </Tile>
  );
}

/** Tiles side by side: they share the row while it has room, then keep their width and the row scrolls. */
export function WidgetTileRow({ nodes, where }: { nodes: WidgetNode[]; where: WidgetWhere }) {
  const media = nodes.some((node) => typeof node.image === "string");
  const [left, right] = [Math.max(where.card?.left ?? 0, TILE_PAD), Math.max(where.card?.right ?? 0, TILE_PAD)];
  const style: CSSProperties = { marginLeft: -left, marginRight: -right, paddingLeft: left - TILE_PAD, paddingRight: right - TILE_PAD, scrollPaddingInline: left - TILE_PAD };
  return (
    <ScrollRow step={TILE_STEP} role="list" data-widget-tiles="" className="-my-1.5 flex min-w-0 snap-x items-stretch py-1.5" style={style}>
      {nodes.map((node, index) => (
        <div role="listitem" key={node.id ?? index} className={cn("flex min-w-0 shrink-0 grow snap-start", TILE_WIDTH)}>
          {node.type === "Place" ? <PlaceTile node={node} media={media} className="w-full" /> : <ProductTile node={node} media={media} className="w-full" />}
        </div>
      ))}
    </ScrollRow>
  );
}

export function WidgetProduct({ node }: { node: WidgetNode }) {
  return <ProductTile node={node} media={typeof node.image === "string"} className="-m-1.5 w-47 max-w-full" />;
}

export function WidgetPlace({ node, where }: { node: WidgetNode; where: WidgetWhere }) {
  const form = useWidgetForm();
  const name = widgetString(node, "name") ?? "";
  const price = widgetString(node, "price");
  const page = form.actions.get(node.id);
  return (
    <div data-widget-place="" className="min-w-0">
      {typeof node.image === "string" && <Media node={node} ratio={16 / 9} where={where} flush={where.card !== undefined} />}
      <div className={cn("flex min-w-0 items-start gap-3", typeof node.image === "string" && "mt-3.5")}>
        <div dir="auto" className="min-w-0 flex-1 break-words text-xl font-semibold text-ink">{name}</div>
        {price && <div dir="auto" className="shrink-0 whitespace-nowrap text-lg font-semibold tabular-nums text-ink">{price}</div>}
      </div>
      <Rating node={node} className="mt-1 text-base" />
      <Address node={node} className="mt-1.5" />
      {page && (
        <div className="mt-3 flex flex-wrap gap-2">
          <WidgetButton actionRef={node.id} label={t("widget.place.open")} look="secondary" iconEnd="external-link" />
        </div>
      )}
    </div>
  );
}

export function WidgetReceipt({ node }: { node: WidgetNode }) {
  const items = Array.isArray(node.items) ? node.items as ReceiptItem[] : [];
  const counted = items.some((item) => item.quantity !== undefined);
  const merchant = widgetString(node, "merchant") ?? "";
  const caption = widgetString(node, "caption");
  const status = widgetString(node, "status");
  const sums = RECEIPT_SUMS.flatMap((key) => {
    const value = widgetString(node, key);
    return value ? [{ key, value }] : [];
  });
  const rule = "border-t border-dashed border-line-strong";
  return (
    <div data-widget-receipt="" className="min-w-0">
      <div className="flex min-w-0 items-start gap-3">
        <div className="min-w-0 flex-1">
          <div dir="auto" className="break-words text-xl font-semibold text-ink">{merchant}</div>
          {caption && <div dir="auto" className="mt-0.5 text-base text-ink-secondary">{caption}</div>}
        </div>
        {status && <WidgetBadge node={{ type: "Badge", id: `${node.id}.status`, label: status, color: widgetString(node, "statusColor") }} />}
      </div>
      <ul aria-label={t("widget.receipt.items")} className={cn("mt-3.5 flex flex-col gap-2 pt-3.5", rule)}>
        {items.map((item, index) => (
          <li key={index} className="flex min-w-0 items-baseline gap-2 text-lg leading-5">
            {counted && <span className="w-8 shrink-0 tabular-nums text-ink-tertiary">{item.quantity === undefined ? "" : `${item.quantity} ×`}</span>}
            <span dir="auto" className="min-w-0 flex-1 break-words text-ink">{item.name}</span>
            <span dir="auto" className="shrink-0 whitespace-nowrap tabular-nums text-ink">{item.amount}</span>
          </li>
        ))}
      </ul>
      <dl className={cn("mt-3.5 flex flex-col gap-1.5 pt-3.5", rule)}>
        {sums.map(({ key, value }) => (
          <div key={key} className="flex items-baseline justify-between gap-3 text-base text-ink-secondary">
            <dt>{t(`widget.receipt.${key}`)}</dt>
            <dd dir="auto" className="whitespace-nowrap tabular-nums">{value}</dd>
          </div>
        ))}
        <div className={cn("flex items-baseline justify-between gap-3 text-xl font-semibold text-ink", sums.length > 0 && "mt-1")}>
          <dt>{t("widget.receipt.total")}</dt>
          <dd dir="auto" className="whitespace-nowrap tabular-nums">{widgetString(node, "total") ?? ""}</dd>
        </div>
      </dl>
    </div>
  );
}
