import {
  CalendarDays,
  Contact,
  Link2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquareText,
  Phone,
  Text,
  Wifi,
  X,
} from "lucide-react";
import { editable, type Fields, type Kind } from "../lib/content";

const kinds: [Kind, string, typeof Wifi][] = [
  ["link", "Website", Link2],
  ["wifi", "Wi-Fi", Wifi],
  ["contact", "Contact", Contact],
  ["whatsapp", "WhatsApp", MessageCircle],
  ["phone", "Call", Phone],
  ["sms", "SMS", MessageSquareText],
  ["email", "Email", Mail],
  ["location", "Location", MapPin],
  ["event", "Event", CalendarDays],
  ["text", "Text", Text],
];
type Input = {
  name: string;
  label: string;
  max: number;
  placeholder?: string;
  type?: string;
  wide?: boolean;
  optional?: boolean;
  area?: boolean;
};
const inputs: Partial<Record<Kind, Input[]>> = {
  contact: [
    { name: "first", label: "First name", max: 50 },
    { name: "last", label: "Last name", max: 50 },
    {
      name: "phone",
      label: "Phone",
      max: 30,
      type: "tel",
      placeholder: "+1 780 555 0100",
    },
    {
      name: "email",
      label: "Email",
      max: 120,
      type: "email",
      placeholder: "you@company.com",
    },
    { name: "company", label: "Company", max: 60, optional: true },
    { name: "title", label: "Job title", max: 60, optional: true },
    {
      name: "website",
      label: "Website",
      max: 200,
      wide: true,
      optional: true,
      placeholder: "https://example.com",
    },
  ],
  whatsapp: [
    {
      name: "phone",
      label: "WhatsApp number",
      max: 30,
      type: "tel",
      wide: true,
      placeholder: "+1 780 555 0100",
    },
    {
      name: "message",
      label: "First message",
      max: 200,
      wide: true,
      optional: true,
      area: true,
      placeholder: "Hi, I’d like to book a table",
    },
  ],
  phone: [
    {
      name: "phone",
      label: "Phone number",
      max: 30,
      type: "tel",
      wide: true,
      placeholder: "+1 780 555 0100",
    },
  ],
  sms: [
    {
      name: "phone",
      label: "Phone number",
      max: 30,
      type: "tel",
      wide: true,
      placeholder: "+1 780 555 0100",
    },
    {
      name: "message",
      label: "Message",
      max: 300,
      wide: true,
      optional: true,
      area: true,
    },
  ],
  email: [
    {
      name: "email",
      label: "Send to",
      max: 120,
      type: "email",
      wide: true,
      placeholder: "hello@company.com",
    },
    { name: "subject", label: "Subject", max: 100, wide: true, optional: true },
    {
      name: "body",
      label: "Message",
      max: 300,
      wide: true,
      optional: true,
      area: true,
    },
  ],
  location: [
    {
      name: "place",
      label: "Address, place or coordinates",
      max: 200,
      wide: true,
      placeholder: "10155 102 St NW, Edmonton",
    },
  ],
  event: [
    { name: "title", label: "Event name", max: 80, wide: true },
    { name: "start", label: "Starts", max: 30, type: "datetime-local" },
    {
      name: "end",
      label: "Ends",
      max: 30,
      type: "datetime-local",
      optional: true,
    },
    { name: "place", label: "Where", max: 120, wide: true, optional: true },
    {
      name: "details",
      label: "Details",
      max: 200,
      wide: true,
      optional: true,
      area: true,
    },
  ],
  text: [
    { name: "text", label: "Your text", max: 500, wide: true, area: true },
  ],
};
const hints: Record<Kind, string> = {
  link: "Static codes link directly to your URL and can’t be edited.",
  wifi: "Made in your browser. Your Wi-Fi password is never sent to QRpact. Anyone who scans the code can join, so a guest network is safest.",
  contact: "People scan it to save your details. Made in your browser.",
  whatsapp: "Opens a chat with this number. Include the country code.",
  phone: "Opens the phone’s dialer with this number ready to call.",
  sms: "Opens a text message that’s ready to send.",
  email: "Opens an email that’s ready to send.",
  location: "Opens the place in Google Maps.",
  event: "Adds the event to a calendar, at the time you type here.",
  text: "Shows this text. It works with no internet.",
};
export function KindPicker({
  kind,
  dynamic,
  pick,
}: {
  kind: Kind;
  dynamic: boolean;
  pick: (k: Kind) => void;
}) {
  return (
    <div
      className={"kinds" + (dynamic ? " few" : "")}
      role="group"
      aria-label="What should the code do?"
    >
      {kinds
        .filter(([k]) => !dynamic || editable.includes(k))
        .map(([k, label, Icon]) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => pick(k)}
          >
            <Icon />
            {label}
          </button>
        ))}
    </div>
  );
}
export function ContentFields({
  kind,
  dynamic,
  fields,
  set,
  submit,
  field,
}: {
  kind: Kind;
  dynamic: boolean;
  fields: Fields;
  set: (name: string, value: string) => void;
  submit: () => void;
  field: React.RefObject<HTMLInputElement | null>;
}) {
  const hint = (
    <small>
      {!dynamic
        ? hints[kind]
        : kind === "wifi"
          ? "Opens a page with the current password to copy, so guests need mobile data. Anyone with the code can see it. Use Static QR for one-tap joining."
          : "Change your link after printing and track scans."}
    </small>
  );
  const enter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") submit();
  };
  if (kind === "link")
    return (
      <div className="group">
        <label className="label" htmlFor="target">
          Destination URL
        </label>
        <div className="urlField">
          <Link2 size={21} />
          <input
            id="target"
            ref={field}
            inputMode="url"
            autoComplete="url"
            placeholder="https://example.com"
            value={fields.url || ""}
            maxLength={1150}
            onChange={(e) => set("url", e.target.value)}
            onKeyDown={enter}
          />
          {fields.url && (
            <button
              aria-label="Clear destination"
              onClick={() => set("url", "")}
            >
              <X size={17} />
            </button>
          )}
        </div>
        {hint}
      </div>
    );
  return (
    <div className="group">
      {/* Autofill is off so a saved password is never put into a printed code. */}
      <div className="fields">
        {kind === "wifi" ? (
          <>
            <label className="wide">
              Network name
              <input
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={32}
                value={fields.ssid || ""}
                onChange={(e) => set("ssid", e.target.value)}
                onKeyDown={enter}
              />
            </label>
            <label>
              Security
              <select
                value={fields.security || "WPA"}
                onChange={(e) => set("security", e.target.value)}
              >
                <option value="WPA">WPA, WPA2 or WPA3</option>
                <option value="WEP">WEP (old)</option>
                <option value="nopass">No password</option>
              </select>
            </label>
            {fields.security !== "nopass" && (
              <label>
                Password
                <input
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={64}
                  value={fields.password || ""}
                  onChange={(e) => set("password", e.target.value)}
                  onKeyDown={enter}
                />
              </label>
            )}
            <label className="tick wide">
              <input
                type="checkbox"
                checked={!!fields.hidden}
                onChange={(e) => set("hidden", e.target.checked ? "yes" : "")}
              />
              This network is hidden
            </label>
          </>
        ) : (
          inputs[kind]!.map((i) => (
            <label key={kind + i.name} className={i.wide ? "wide" : ""}>
              <span>
                {i.label}
                {i.optional && <span className="optional"> (optional)</span>}
              </span>
              {i.area ? (
                <textarea
                  maxLength={i.max}
                  placeholder={i.placeholder}
                  value={fields[i.name] || ""}
                  onChange={(e) => set(i.name, e.target.value)}
                />
              ) : (
                <input
                  type={i.type || "text"}
                  maxLength={i.max}
                  autoComplete="off"
                  placeholder={i.placeholder}
                  value={fields[i.name] || ""}
                  onChange={(e) => set(i.name, e.target.value)}
                  onKeyDown={enter}
                />
              )}
            </label>
          ))
        )}
      </div>
      {hint}
    </div>
  );
}
