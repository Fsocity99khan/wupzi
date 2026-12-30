import { t } from "./i18n";

/** The shop's rates in rupees, keyed like "A4-bw-single", "idcard-color" or "passport-12". */
export type Prices = Record<string, number>;

export const PAPERS = ["A4", "A3", "Legal"];
export const COLOURS = [["bw", "Black & white"], ["color", "Colour"]];
export const SIDES = [["single", "Single side"], ["double", "Back to back"]];
export const PIECES = [6, 12, 18];

const colourName = (c: string) => t(c === "color" ? "Colour" : "Black & white");

/** Every priced service as an invoice line, for adding to a bill by hand. */
export function priceList(prices: Prices) {
  const all = [
    ...PAPERS.flatMap((p) => COLOURS.flatMap(([c]) => SIDES.map(([s, side]) => [`${p}-${c}-${s}`, `${p} · ${colourName(c)} · ${t(side)}`]))),
    ...COLOURS.map(([c]) => [`idcard-${c}`, `${t("ID card copy")} · ${colourName(c)}`]),
    ...PIECES.map((n) => [`passport-${n}`, `${t("Passport photo")} (${n})`]),
  ];
  return all.filter(([key]) => prices[key] !== undefined).map(([key, description]) => ({ description, rate: prices[key] }));
}

/** The first line of the bill for a customer's order. A missing rate stays blank for the owner to type. */
export function orderLine(o: any, prices: Prices) {
  const colour = colourName(o.color), copies: number = o.copies;
  const line = (description: string, qty: number, key: string) =>
    ({ description, qty: String(qty), rate: prices[key] === undefined ? "" : String(prices[key]), checkPages: false });

  if (o.service === "idcard") return line(`${t("ID card copy")} · ${colour}`, copies, `idcard-${o.color}`);
  if (o.service === "passport") return line(o.pieces ? `${t("Passport photo")} (${o.pieces})` : t("Passport photo"), copies, `passport-${o.pieces}`);

  const pages: number[] | undefined = o.filePages;
  // Back to back is charged per sheet; without that rate, each printed page is charged at the single rate.
  const perSheet = o.sides === "double" && prices[`${o.paperSize}-${o.color}-double`] !== undefined;
  const units = pages?.reduce((n, p) => n + (perSheet ? Math.ceil(p / 2) : p), 0) ?? 1;
  const description = `${o.paperSize} · ${colour} · ${t(o.sides === "double" ? "Back to back" : "Single side")}`;
  return { ...line(description, units * copies, `${o.paperSize}-${o.color}-${perSheet ? "double" : "single"}`), checkPages: !pages };
}
