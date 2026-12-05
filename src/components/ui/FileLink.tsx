import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getTournamentFileUrl } from "@/lib/nexus-tournament-files.functions";
import { FileDown, FileX } from "lucide-react";

export function FileLink({
  url,
  label = "Descargar",
  size = "sm",
}: {
  url: string | null | undefined;
  label?: string;
  size?: "sm" | "md";
}) {
  const fetchUrl = useServerFn(getTournamentFileUrl);
  const [opening, setOpening] = useState(false);
  const iconSize = size === "md" ? 14 : 12;
  const textCls = size === "md" ? "text-sm" : "text-xs";

  if (!url) {
    return (
      <span className={`inline-flex items-center gap-1 ${textCls} text-gray-500`}>
        <FileX size={iconSize} />
        Sin archivo
      </span>
    );
  }
  const onOpen = async () => {
    setOpening(true);
    try {
      const { base64, contentType, filename } = await fetchUrl({ data: { file: url } });
      const raw = atob(base64);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: contentType }));
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (e: any) {
      toast.error(e?.message ?? "No se pudo abrir el archivo");
    } finally {
      setOpening(false);
    }
  };

  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={opening}
      className={`inline-flex items-center gap-1 ${textCls} text-primary hover:underline disabled:opacity-50`}
    >
      <FileDown size={iconSize} />
      {label}
    </button>
  );
}
