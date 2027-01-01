import { useState, useEffect, useRef, useMemo } from "react";
import { Check, ChevronDown, Download, Upload, X } from "lucide-react";
import { draw, readLogo, type Format } from "../lib/qr";
import { colors, darkEnough } from "../lib/shared";
export function QR({
  url,
  color,
  logo,
  label = url,
}: {
  url: string;
  color: string;
  logo: string;
  label?: string;
}) {
  const svg = useMemo(() => draw(url, color, logo), [url, color, logo]);
  return (
    <div
      className="qr"
      role="img"
      aria-label={"QR code for " + label}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialogBody">
        <div className="row">
          <h2>{title}</h2>
          <button
            className="square"
            type="button"
            aria-label="Close"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Design({
  color,
  setColor,
  logo,
  setLogo,
  onError,
}: {
  color: string;
  setColor: (v: string) => void;
  logo: string;
  setLogo: (v: string) => void;
  onError: (s: string) => void;
}) {
  const [drag, setDrag] = useState(false);
  async function upload(file?: File) {
    if (!file) return;
    try {
      setLogo(await readLogo(file));
      onError("");
    } catch (err) {
      onError((err as Error).message);
    }
  }
  return (
    <>
      <div className="group">
        <span className="label">QR color</span>
        <div className="swatches">
          {colors.map((c, i) => (
            <button
              key={c}
              type="button"
              style={{ background: c, "--pick": c } as React.CSSProperties}
              aria-label={
                ["Black", "Blue", "Purple", "Pink", "Orange", "Green"][i]
              }
              aria-pressed={color === c}
              onClick={() => setColor(c)}
            >
              {c === color && <Check size={19} strokeWidth={3} />}
            </button>
          ))}
          <label
            title="Custom color"
            className={"custom " + (!colors.includes(color) ? "picked" : "")}
            style={{ "--pick": color } as React.CSSProperties}
          >
            <input
              aria-label="Custom color"
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </label>
        </div>
        {!darkEnough(color) && (
          <small className="error">
            Choose a darker color for reliable scanning.
          </small>
        )}
      </div>
      <div className="group">
        <span className="label">
          Logo <span className="optional">(optional)</span>
        </span>
        {logo ? (
          <div className="uploaded">
            <img src={logo} alt="Center logo" />
            <b>Logo added</b>
            <button
              type="button"
              className="textBtn"
              onClick={() => setLogo("")}
            >
              <X size={16} />
              Remove
            </button>
          </div>
        ) : (
          <label
            className={"drop " + (drag ? "drag" : "")}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              upload(e.dataTransfer.files[0]);
            }}
          >
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="Upload logo"
              onChange={(e) => upload(e.target.files?.[0])}
            />
            <Upload size={20} />
            <span>Upload logo</span>
            <small>or drag and drop</small>
          </label>
        )}
      </div>
    </>
  );
}
export function DownloadBar({
  action,
  busy,
  label = "Download QR code",
  showFormat = true,
}: {
  action: (f: Format) => void;
  busy: boolean;
  label?: string;
  showFormat?: boolean;
}) {
  const [format, setFormat] = useState<Format>("PNG");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function outside(e: Event) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);
  return (
    <div
      className="download"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <button
        disabled={busy}
        onClick={() => {
          setOpen(false);
          action(format);
        }}
      >
        {showFormat && <Download size={20} />}
        {busy ? "Please wait…" : label}
      </button>
      {showFormat && (
        <>
          <button
            className="format"
            aria-label={"File format: " + format}
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {format}
            <ChevronDown size={17} />
          </button>
          {open && (
            <div className="menu">
              {(["PNG", "SVG", "PDF"] as const).map((f, i) => (
                <button
                  key={f}
                  onClick={() => {
                    setFormat(f);
                    setOpen(false);
                  }}
                >
                  {f} <small>{["2048 px", "Vector", "Print"][i]}</small>
                  {format === f && <Check size={16} />}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
