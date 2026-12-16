import { useEffect, useState } from "react";
import { t } from "../i18n.ts";

/**
 * A QR code, made in the browser: the link never goes to a QR service. Always black on white, so it
 * can be scanned in the dark colour scheme too. The text itself must stand next to it.
 */
export function QrCode({ text, label, fileName }: { text: string; label: string; fileName?: string }) {
  const [image, setImage] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    // Loaded only where a QR code is shown.
    import("qrcode")
      .then((qr) => qr.toDataURL(text, { margin: 2, errorCorrectionLevel: "M", width: 1024 }))
      .then((url) => !cancelled && setImage(url))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [text]);

  if (failed) return <p role="alert" className="error">{t.helpers.qrFailed}</p>;
  if (!image) return <div className="qr-code" />;
  return (
    <div className="qr-code">
      <img src={image} alt={label} width="200" height="200" />
      {fileName && <a href={image} download={`${fileName}.png`} aria-label={t.helpers.downloadLabel(label)}>
        {t.helpers.download}
      </a>}
    </div>
  );
}

/**
 * Folded QR code for pages with several. The shared name lets the browser keep only one open: next to
 * each other a phone might read the wrong one.
 */
export function FoldedQrCode({ title, ...code }: { title: string } & Parameters<typeof QrCode>[0]) {
  return (
    <details name="qr-code">
      <summary>{title}</summary>
      <QrCode {...code} />
    </details>
  );
}
