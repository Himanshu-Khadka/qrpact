import { ScanLine } from "lucide-react";
import { readPrintedLink } from "../lib/readqr";

/** Picks a photo or screenshot of a printed code and hands back its link. */
export function QRPicture({
  label,
  disabled,
  onLink,
  onError,
}: {
  label: string;
  disabled: boolean;
  onLink: (link: string) => void;
  onError: (message: string) => void;
}) {
  return (
    <label className="btn filePick">
      <ScanLine /> Use a QR picture
      <input
        type="file"
        accept="image/*"
        aria-label={label}
        disabled={disabled}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          // Cleared so the same picture can be picked again.
          e.target.value = "";
          if (!file) return;
          onError("");
          try {
            onLink(await readPrintedLink(file));
          } catch (error) {
            onError((error as Error).message);
          }
        }}
      />
    </label>
  );
}
