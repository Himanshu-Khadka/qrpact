import test from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import QRCode from "qrcode";
import { encode, hasLink, type Kind } from "../lib/content";
const fails = (kind: Kind, fields: Record<string, string>, message: RegExp) =>
  assert.throws(() => encode(kind, fields), message);

test("Wi-Fi codes escape separators and check the password", () => {
  assert.equal(
    encode("wifi", { ssid: "Café; Guest", password: 'a:b,c\\d"e;' }),
    'WIFI:T:WPA;S:Café\\; Guest;P:a\\:b\\,c\\\\d\\"e\\;;;',
  );
  assert.equal(
    encode("wifi", { ssid: "Open", security: "nopass", password: "ignored" }),
    "WIFI:T:nopass;S:Open;;",
  );
  assert.equal(
    encode("wifi", { ssid: "Home", password: "12345678", hidden: "yes" }),
    "WIFI:T:WPA;S:Home;P:12345678;H:true;;",
  );
  fails("wifi", { password: "12345678" }, /network name/);
  fails("wifi", { ssid: "Home", password: "1234567" }, /8 to 63/);
  fails("wifi", { ssid: "é".repeat(17), password: "12345678" }, /32/);
});
test("contact cards cannot be given extra lines", () => {
  const card = encode("contact", {
    first: "Ana\nTEL:999",
    last: "Roy; Jr",
    phone: "+1 (780) 555-0100",
    email: "ana@example.com",
    company: "Roy, Inc",
    website: "example.com",
  });
  assert.deepEqual(card.split("\r\n"), [
    "BEGIN:VCARD",
    "VERSION:3.0",
    "N:Roy\\; Jr;Ana TEL:999;;;",
    "FN:Ana TEL:999 Roy\\; Jr",
    "ORG:Roy\\, Inc",
    "TEL;TYPE=CELL:+17805550100",
    "EMAIL:ana@example.com",
    "URL:https://example.com/",
    "END:VCARD",
  ]);
  fails("contact", { phone: "7805550100" }, /name or a company/);
  fails("contact", { first: "Ana" }, /phone number or an email/);
  fails(
    "contact",
    { first: "Ana", phone: "7805550100", website: "javascript:alert(1)" },
    /website/,
  );
});
test("calls, messages, email, places and events", () => {
  assert.equal(encode("phone", { phone: "780 555-0100" }), "tel:7805550100");
  fails("phone", { phone: "call me" }, /phone number/);
  assert.equal(
    encode("sms", { phone: "+17805550100", message: "JOIN now" }),
    "SMSTO:+17805550100:JOIN now",
  );
  assert.equal(
    encode("whatsapp", { phone: "+977 981-2345678", message: "Hi & hello" }),
    "https://wa.me/9779812345678?text=Hi%20%26%20hello",
  );
  assert.equal(
    encode("whatsapp", { phone: "009779812345678" }),
    "https://wa.me/9779812345678",
  );
  fails("whatsapp", { phone: "9812345678" }, /country code/);
  assert.equal(
    encode("email", { email: "a@example.com", subject: "Hi?&bcc=x@y.zz" }),
    "mailto:a@example.com?subject=Hi%3F%26bcc%3Dx%40y.zz",
  );
  fails("email", { email: "a@example.com?bcc=x@y.zz" }, /email/);
  assert.equal(
    encode("location", { place: "53.5461, -113.4938" }),
    "https://www.google.com/maps/search/?api=1&query=53.5461%2C%20-113.4938",
  );
  const event = encode("event", {
    title: "Open day",
    start: "2027-02-03T18:30",
    end: "2027-02-03T20:00",
    place: "Hall 2, Main St",
  });
  assert.match(
    event,
    /\r\nDTSTART:20270203T183000\r\nDTEND:20270203T200000\r\n/,
  );
  assert.match(event, /LOCATION:Hall 2\\, Main St/);
  fails(
    "event",
    { title: "A", start: "2027-02-03T18:30", end: "2027-02-03T18:30" },
    /after/,
  );
  fails("event", { title: "A" }, /starts/);
});
test("text cannot be used to skip the link check", () => {
  for (const s of [
    "go to https://a.example.org",
    "www.a.org",
    "bit.ly/x",
    "javascript:x",
  ])
    assert.ok(hasLink(s), s);
  for (const s of ["Serial: 1234", "Table 4", "नमस्ते", "Opens 9:30"])
    assert.ok(!hasLink(s), s);
  fails("text", { text: "See https://a.example.org" }, /Website/);
  fails("text", { text: "न".repeat(300) }, /Shorten/);
});
test("the longest card still reads back from the drawn code", async () => {
  const text = encode("contact", {
    first: "न".repeat(20),
    last: "L".repeat(50),
    phone: "+17805550100",
    email: "a".repeat(100) + "@example.com",
    company: "C".repeat(60),
    title: "T".repeat(60),
    website: "https://example.com/" + "p".repeat(100),
  });
  const { modules: m } = QRCode.create(text, { errorCorrectionLevel: "M" });
  const scale = 4,
    size = (m.size + 8) * scale;
  const px = new Uint8ClampedArray(size * size * 4).fill(255);
  for (let y = 0; y < m.size * scale; y++)
    for (let x = 0; x < m.size * scale; x++)
      if (m.get((y / scale) | 0, (x / scale) | 0))
        px.fill(
          0,
          ((y + 4 * scale) * size + x + 4 * scale) * 4,
          ((y + 4 * scale) * size + x + 4 * scale) * 4 + 3,
        );
  const read = jsQR(px, size, size);
  assert.equal(
    new TextDecoder().decode(new Uint8Array(read!.binaryData)),
    text,
  );
});
