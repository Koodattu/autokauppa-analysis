const DAY = 86_400_000;

export type PricePoint = { day: number; value: number };

export const toDay = (date: string) => Math.floor(Date.parse(date.slice(0, 10)) / DAY);
export const fromDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);

/** Last day of a day, week or month that starts on `bucket`. */
export function periodEnd(bucket: string, interval: "day" | "week" | "month") {
  const end = new Date(`${bucket.slice(0, 10)}T00:00:00Z`);
  if (interval === "month") end.setUTCMonth(end.getUTCMonth() + 1);
  else end.setUTCDate(end.getUTCDate() + (interval === "week" ? 7 : 1));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

/**
 * Price on one day. Between two recorded points it lies on the straight line the chart draws;
 * before the first and after the last there is nothing to draw, so there is no price.
 */
export function priceOnDay(points: PricePoint[], day: number) {
  const next = points.findIndex((point) => point.day >= day);
  if (next < 0) return null;
  if (points[next].day === day) return { value: points[next].value, estimated: false };
  if (next === 0) return null;
  const from = points[next - 1];
  const to = points[next];
  return {
    value: from.value + ((to.value - from.value) * (day - from.day)) / (to.day - from.day),
    estimated: true,
  };
}
