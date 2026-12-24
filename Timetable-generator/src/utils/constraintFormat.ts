/**
 * The one reader and writer for the scheduling-rule strings stored in constraint_table.
 *
 * Seeded forms (what the writer emits):
 *   periods / venues     CODE(1,2);CODE(3)
 *   exam after exam      A,B;C,D
 *   exclusive/coinciding A,B,C;D,E
 *   plain lists          A;B
 * The reader also accepts A(B) and (a,b), which earlier screens wrote.
 * An entry that cannot be read is kept verbatim, never dropped.
 */

export type RuleKind = "period" | "venue" | "list" | "group" | "sequence";

export const RULE_KINDS = {
  periodIncE: "period",
  periodExcE: "period",
  venueIncE: "venue",
  venueExcE: "venue",
  periodIncV: "period",
  periodExcV: "period",
  examWAftE: "sequence",
  examExcE: "group",
  examWCoinE: "group",
  frontLE: "list",
  staffOmit: "list",
  staffPeriodExcl: "period",
} as const;

export type RuleKey = keyof typeof RULE_KINDS;

export interface ConstraintEntry {
  courseCode: string;
  periods?: number[];
  venues?: string[];
  /** Stored text, written back unchanged. Cleared when the entry is edited. */
  raw?: string;
  unreadable?: boolean;
}

const KEYED = /^([^(),;]+)\(([^()]*)\)$/;
const BARE_GROUP = /^\(([^()]*)\)$/;
const PLAIN = /^[^(),;]+$/;

const splitList = (text: string) =>
  text
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const unreadable = (text: string): ConstraintEntry => ({
  courseCode: text,
  raw: text,
  unreadable: true,
});

function parseEntry(kind: RuleKind, text: string): ConstraintEntry {
  const keyed = text.match(KEYED);

  if (kind === "period") {
    if (!keyed) return unreadable(text);
    const items = splitList(keyed[2]);
    if (!items.length || items.some((item) => !/^\d+$/.test(item))) {
      return unreadable(text);
    }
    return { courseCode: keyed[1].trim(), periods: items.map(Number) };
  }

  if (kind === "venue") {
    const items = keyed ? splitList(keyed[2]) : [];
    if (!keyed || !items.length) return unreadable(text);
    return { courseCode: keyed[1].trim(), venues: items };
  }

  if (kind === "list") {
    return PLAIN.test(text) ? { courseCode: text } : unreadable(text);
  }

  const bare = text.match(BARE_GROUP);
  const codes = keyed
    ? [keyed[1].trim(), ...splitList(keyed[2])]
    : splitList(bare ? bare[1] : text);
  if (codes.length < 2 || (!keyed && !bare && /[()]/.test(text))) {
    return unreadable(text);
  }

  if (kind === "group") return { courseCode: codes[0], venues: codes };

  // One stored entry with several followers has no agreed pair form, so keep it as written.
  const entry = { courseCode: codes[0], venues: codes.slice(1) };
  return codes.length > 2 ? { ...entry, raw: text } : entry;
}

export function parseRule(key: RuleKey, value?: string | null) {
  return (value || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => parseEntry(RULE_KINDS[key], part));
}

function writeEntry(kind: RuleKind, entry: ConstraintEntry): string {
  if (entry.raw !== undefined) return entry.raw;
  switch (kind) {
    case "period":
      return `${entry.courseCode}(${(entry.periods || []).join(",")})`;
    case "venue":
      return `${entry.courseCode}(${(entry.venues || []).join(",")})`;
    case "group":
      return (entry.venues || []).join(",");
    case "sequence":
      return (entry.venues || [])
        .map((follower) => `${entry.courseCode},${follower}`)
        .join(";");
    default:
      return entry.courseCode;
  }
}

export function serializeRule(key: RuleKey, entries: ConstraintEntry[] = []) {
  return entries.map((entry) => writeEntry(RULE_KINDS[key], entry)).join(";");
}

export type RuleSet = Record<RuleKey, ConstraintEntry[]>;

const RULE_KEYS = Object.keys(RULE_KINDS) as RuleKey[];

export function parseRules(source: object): RuleSet {
  const values = source as Partial<Record<RuleKey, string | null>>;
  return RULE_KEYS.reduce((set, key) => {
    set[key] = parseRule(key, values[key]);
    return set;
  }, {} as RuleSet);
}

export function serializeRules(rules: Partial<RuleSet>) {
  return RULE_KEYS.reduce(
    (out, key) => {
      out[key] = serializeRule(key, rules[key]);
      return out;
    },
    {} as Record<RuleKey, string>,
  );
}
