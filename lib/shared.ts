export type Account = {
  email: string;
  plan: 0 | 10 | 100;
  domain: string | null;
  domain_id: string | null;
  verified: number;
  accepted?: string | null;
  accepted_at?: number | null;
  id?: string;
};
export type Code = {
  id: string;
  origin: string;
  target: string;
  color: string;
  logo: string;
  created: number;
  unsafe: number;
  suspended?: number;
  archived?: number;
  name?: string;
  folder?: string;
  hits: number;
  wifi?: boolean;
};
export type WifiDetails = {
  ssid: string;
  password: string;
  security: string;
  hidden: string;
};
export type Scan = { code: string; day: string; country: string; hits: number };
export type State = {
  account: Account | null;
  codes: Code[];
  stopsAt?: number | null;
  demo: boolean;
  admin?: boolean;
  sales?: number;
  domainScreening?: boolean;
  orders?: Order[];
};
export const linkFor = (c: Pick<Code, "origin" | "id">) =>
  c.origin + "/r/" + c.id;
export function normalize(input: unknown) {
  if (typeof input !== "string" || !input.trim() || input.length > 1150)
    return "";
  const raw = input.trim();
  try {
    const u = new URL(/^[a-z][a-z\d+.-]*:/i.test(raw) ? raw : "https://" + raw);
    if (
      !["https:", "http:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      !hostOK(u.hostname) ||
      u.href.length > 1150
    )
      return "";
    return u.href;
  } catch {
    return "";
  }
}
export function hostOK(host: string) {
  return (
    host.length < 254 &&
    /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/i.test(
      host,
    ) &&
    !/(^|\.)(local|internal|localhost)$/i.test(host)
  );
}
export const colors = [
  "#151515",
  "#2159df",
  "#773bd9",
  "#ce2566",
  "#d94912",
  "#00855f",
];
export function darkEnough(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
  const rgb = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] < 0.29;
}

export type Order = {
  id: string;
  plan: number;
  paid_at: number | null;
  amount: number | null;
  currency: string | null;
  status: string;
  upgrade: number;
  receipt: string | null;
};
export type Ticket = {
  id: string;
  email: string;
  message: string;
  category: string;
  created: number;
  resolved: number;
};
export type Report = {
  id: number;
  link: string;
  reason: string;
  created: number;
  resolved: number;
};
export type PersonRow = {
  email: string;
  clerk_id: string | null;
  plan: number;
  codes: number;
  accepted_at: number | null;
};
export type Person = {
  account: PersonRow & {
    domain: string | null;
    accepted: string | null;
  };
  orders: Order[];
  codes: {
    id: string;
    link: string;
    target: string;
    name: string;
    created: number;
    archived: number;
    unsafe: number;
    suspended: number;
    hits: number;
    reports: number;
  }[];
};
export type Access = {
  id: number;
  actor: string;
  event: string;
  item: string;
  created: number;
};
export type Ops = {
  access: Access[];
  totals: {
    customers: number;
    paid: number;
    codes: number;
    scans: number;
    overdue: number;
    lastCheck: number | null;
  };
  tickets: Ticket[];
  reports: Report[];
  recent: (Order & { email: string })[];
  revenue: { currency: string; amount: number }[];
};
export const categories = [
  "Product help",
  "Billing or refund",
  "Account recovery",
  "Privacy request",
  "Delete my account",
  "Appeal a block",
  "Other",
];

export type SignedRecord = { record: string; signature: string; key: string };
export type HistoryEntry = SignedRecord & {
  valid?: boolean;
  actor?: {
    ip: string;
    browser: string;
    country: string;
    session: string;
    email: string;
  };
};
export type HistoryData = {
  intact: boolean;
  entries: HistoryEntry[];
  summary: SignedRecord;
  owner?: string;
  link?: string;
};
export type ChangeRecord = {
  at: string;
  seq: number;
  event: "created" | "changed" | "blocked" | "unblocked";
  by: "owner" | "operator";
  account: string;
  code: string;
  link: string;
  from: string;
  to: string;
  previous: string;
};
