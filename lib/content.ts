import { normalize } from "./shared";

// Free codes are made in the browser. Only website links are sent for a safety
// check, so Wi-Fi passwords, contacts and messages never leave the device.
// The Worker also uses encode() to validate changeable Wi-Fi codes.
export type Kind =
  | "link"
  | "wifi"
  | "contact"
  | "whatsapp"
  | "phone"
  | "sms"
  | "email"
  | "location"
  | "event"
  | "text";
export type Fields = Record<string, string>;
// Printed codes of these kinds can be changed later. Three are ordinary web
// links. Wi-Fi opens a QRpact page that shows the current details.
export const editable: Kind[] = ["link", "wifi", "whatsapp", "location"];

const encoder = new TextEncoder();
const bytes = (s: string) => encoder.encode(s).length;
const line = (s = "") => s.replace(/[\r\n]+/g, " ").trim();
function need(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message);
}
function phone(input = "", international = false) {
  const raw = line(input);
  const digits = raw.replace(/\D/g, "");
  need(
    /^\+?[\d\s().-]+$/.test(raw) && digits.length >= 3 && digits.length <= 15,
    "Enter a valid phone number.",
  );
  if (!international) return (raw.startsWith("+") ? "+" : "") + digits;
  const full = digits.replace(/^00/, "");
  need(
    (raw.startsWith("+") || digits.startsWith("00")) &&
      full.length >= 7 &&
      !full.startsWith("0"),
    "Start the number with + and the country code, like +1.",
  );
  return full;
}
function mail(input = "") {
  const email = line(input);
  need(
    email.length <= 254 &&
      /^[^@\s<>,;?&]+@[^@\s<>,;?&]+\.[^@\s<>,;?&]+$/.test(email),
    "Enter a valid email address.",
  );
  return email;
}
// Wi-Fi codes escape their separators with a backslash.
const wifiText = (s: string) => s.replace(/([\\;,":])/g, "\\$1");
// Contact and calendar text share one escaping rule.
const cardText = (s = "") =>
  s
    .trim()
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n|\r/g, "\\n")
    .replace(/([;,])/g, "\\$1");
function when(input = "") {
  const m = input.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/);
  // No time zone is added, so phones show the time as it was typed.
  return m ? `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}00` : "";
}
export const hasLink = (s: string) =>
  /(^|\s)(https?:\/\/|www\.)\S/i.test(s) ||
  /^(javascript|data|intent|ftp):/i.test(s.trim()) ||
  (!/\s/.test(s.trim()) && !!normalize(s));

const makers: Record<Kind, (f: Fields) => string> = {
  link(f) {
    const url = normalize(f.url);
    need(url, "Enter a valid website URL first.");
    return url;
  },
  wifi(f) {
    const name = f.ssid || "",
      password = f.password || "",
      type = ["WEP", "nopass"].includes(f.security) ? f.security : "WPA";
    need(name.trim(), "Enter the network name.");
    need(bytes(name) <= 32, "A network name can be up to 32 characters.");
    if (type === "WPA")
      need(
        (password.length >= 8 && password.length <= 63) ||
          /^[a-f\d]{64}$/i.test(password),
        "A Wi-Fi password has 8 to 63 characters.",
      );
    if (type === "WEP") need(password, "Enter the Wi-Fi password.");
    return (
      `WIFI:T:${type};S:${wifiText(name)};` +
      (type === "nopass" ? "" : `P:${wifiText(password)};`) +
      (f.hidden ? "H:true;" : "") +
      ";"
    );
  },
  contact(f) {
    const first = line(f.first),
      last = line(f.last),
      company = line(f.company);
    need(first || last || company, "Enter a name or a company.");
    need(
      line(f.phone) || line(f.email),
      "Add a phone number or an email address.",
    );
    const site = line(f.website) && normalize(f.website);
    need(!line(f.website) || site, "Enter a valid website address.");
    return [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `N:${cardText(last)};${cardText(first)};;;`,
      "FN:" + cardText([first, last].filter(Boolean).join(" ") || company),
      company && "ORG:" + cardText(company),
      line(f.title) && "TITLE:" + cardText(line(f.title)),
      line(f.phone) && "TEL;TYPE=CELL:" + phone(f.phone),
      line(f.email) && "EMAIL:" + mail(f.email),
      site && "URL:" + site,
      "END:VCARD",
    ]
      .filter(Boolean)
      .join("\r\n");
  },
  whatsapp(f) {
    const message = (f.message || "").trim();
    return (
      "https://wa.me/" +
      phone(f.phone, true) +
      (message ? "?text=" + encodeURIComponent(message) : "")
    );
  },
  phone: (f) => "tel:" + phone(f.phone),
  sms: (f) => "SMSTO:" + phone(f.phone) + ":" + (f.message || "").trim(),
  email(f) {
    const query = (["subject", "body"] as const)
      .filter((k) => (f[k] || "").trim())
      .map((k) => k + "=" + encodeURIComponent(f[k].trim()))
      .join("&");
    return "mailto:" + mail(f.email) + (query && "?" + query);
  },
  location(f) {
    const place = line(f.place);
    need(place, "Enter an address, a place or coordinates.");
    return (
      "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(place)
    );
  },
  event(f) {
    const start = when(f.start),
      end = when(f.end);
    need(line(f.title), "Enter the event name.");
    need(start, "Choose when the event starts.");
    need(!f.end || end > start, "The event has to end after it starts.");
    return [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      "SUMMARY:" + cardText(line(f.title)),
      "DTSTART:" + start,
      end && "DTEND:" + end,
      line(f.place) && "LOCATION:" + cardText(line(f.place)),
      (f.details || "").trim() && "DESCRIPTION:" + cardText(f.details),
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .filter(Boolean)
      .join("\r\n");
  },
  text(f) {
    const text = (f.text || "").trim();
    need(text, "Enter some text.");
    need(
      !hasLink(text),
      "This text has a link in it. Choose Website so we can check it.",
    );
    return text;
  },
};
export function encode(kind: Kind, fields: Fields) {
  const text = makers[kind](fields);
  // Denser codes get hard to scan from a printed card.
  need(
    kind === "link" || bytes(text) <= 700,
    "That’s too much for one code. Shorten it so phones can scan it.",
  );
  return text;
}
/** A short description that never contains a password or personal details. */
export const summaries: Record<Kind, string> = {
  link: "Opens a website",
  wifi: "Joins a Wi-Fi network",
  contact: "Saves a contact",
  whatsapp: "Starts a WhatsApp chat",
  phone: "Calls a phone number",
  sms: "Starts a text message",
  email: "Starts an email",
  location: "Opens a place in Google Maps",
  event: "Adds an event to a calendar",
  text: "Shows text",
};
