import { cigars } from "../categories/cigars";
import type { AttributeConfig } from "../categories/types";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z\s]+/g, " ");
const first = (list: [string, RegExp][] | undefined, text: string) => list?.find(([, re]) => re.test(text))?.[0] ?? null;

/**
 * The canonical value of an attribute, for filtering and matching ("shade" and "Connecticut Shade" are
 * both Connecticut). Only names actually printed in the field or the title are matched; nothing is
 * guessed from the brand.
 */
export function canonical(a: AttributeConfig, value: string | null | undefined, title: string): string | null {
  const v = norm(value ?? "");
  return first(a.groups, v) ?? first(a.weakGroups, v) ?? first(a.groups, norm(title));
}

const attribute = (key: string) => cigars.attributes.find((a) => a.key === key) as AttributeConfig;
const VITOLA = attribute("vitola");
const WRAPPER = attribute("wrapper");

export const vitolaGroup = (vitola: string | null | undefined, title: string) => canonical(VITOLA, vitola, title);
export const wrapperGroup = (wrapper: string | null | undefined, title: string) => canonical(WRAPPER, wrapper, title);
