const imageTypes = new Set(["image/png", "image/jpeg", "image/webp"]);
const maxImageBytes = 5 * 1024 * 1024;
const maxCsvBytes = 1024 * 1024;
const maxPixels = 8000;

export type CsvRow = string[];
export const parseCsv = (text: string): CsvRow[] => {
  if (!text.includes('"'))
    return text
      .split("\n")
      .filter(
        (line, index, lines) => !(index === lines.length - 1 && line === ""),
      )
      .map((line) =>
        line.endsWith("\r") ? line.slice(0, -1).split(",") : line.split(","),
      );
  const rows: CsvRow[] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') quoted = false;
      else value += character;
    } else if (character === '"' && value === "") quoted = true;
    else if (character === ",") {
      row.push(value);
      value = "";
    } else if (character === "\n") {
      row.push(value.endsWith("\r") ? value.slice(0, -1) : value);
      rows.push(row);
      row = [];
      value = "";
    } else value += character;
  }
  if (quoted) throw new Error("CSVの引用符が不正です");
  if (value !== "" || row.length > 0) {
    row.push(value);
    rows.push(row);
  }
  return rows;
};
const imageSize = (
  mediaType: string,
  bytes: Uint8Array,
): { width: number; height: number } | null => {
  if (
    mediaType === "image/png" &&
    bytes.length >= 24 &&
    bytes
      .slice(0, 8)
      .every((v, i) => v === [137, 80, 78, 71, 13, 10, 26, 10][i])
  )
    return {
      width: new DataView(bytes.buffer, bytes.byteOffset).getUint32(16),
      height: new DataView(bytes.buffer, bytes.byteOffset).getUint32(20),
    };
  if (
    mediaType === "image/jpeg" &&
    bytes.length >= 4 &&
    bytes[0] === 255 &&
    bytes[1] === 216
  ) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 255) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (
        (marker >= 192 && marker <= 195) ||
        (marker >= 5 && marker <= 7) ||
        (marker >= 9 && marker <= 11) ||
        (marker >= 13 && marker <= 15)
      )
        return {
          height: (bytes[offset + 5] << 8) | bytes[offset + 6],
          width: (bytes[offset + 7] << 8) | bytes[offset + 8],
        };
      if (length < 2) break;
      offset += 2 + length;
    }
  }
  if (
    mediaType === "image/webp" &&
    bytes.length >= 30 &&
    new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
    new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP"
  ) {
    const type = new TextDecoder().decode(bytes.slice(12, 16));
    if (type === "VP8X")
      return {
        width: 1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16),
        height: 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16),
      };
    if (type === "VP8L" && bytes[20] === 0x2f)
      return {
        width: 1 + bytes[21] + ((bytes[22] & 0x3f) << 8),
        height:
          1 + ((bytes[22] >> 6) | (bytes[23] << 2) | ((bytes[24] & 0xf) << 10)),
      };
    if (type === "VP8 " && bytes.length >= 30)
      return {
        width: bytes[26] | (bytes[27] << 8),
        height: bytes[28] | (bytes[29] << 8),
      };
  }
  return null;
};
export const validateAttachment = (input: {
  fileName: string;
  mediaType: string;
  bytes: Uint8Array;
}) => {
  const mediaType = input.mediaType.toLowerCase();
  if (imageTypes.has(mediaType)) {
    if (input.bytes.byteLength > maxImageBytes)
      return {
        ok: false as const,
        reason: "画像のサイズが5 MiBを超えています",
      };
    const size = imageSize(mediaType, input.bytes);
    if (!size)
      return {
        ok: false as const,
        reason: "画像の形式またはヘッダーが不正です",
      };
    if (size.width > maxPixels || size.height > maxPixels)
      return {
        ok: false as const,
        reason: "画像のピクセル数が8000pxを超えています",
      };
    return {
      ok: true as const,
      kind: "image" as const,
      mediaType: mediaType as "image/png" | "image/jpeg" | "image/webp",
      imageSize: size,
    };
  }
  if (
    input.fileName.toLowerCase().endsWith(".csv") ||
    mediaType === "text/csv"
  ) {
    if (input.bytes.byteLength > maxCsvBytes)
      return { ok: false as const, reason: "CSVのサイズが1 MiBを超えています" };
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(input.bytes);
    } catch {
      return { ok: false as const, reason: "CSVがUTF-8ではありません" };
    }
    let rows: CsvRow[];
    try {
      rows = parseCsv(text);
    } catch (error) {
      return {
        ok: false as const,
        reason: error instanceof Error ? error.message : "CSVの形式が不正です",
      };
    }
    if (
      rows.length < 2 ||
      rows[0].length === 0 ||
      rows.some((row) => row.length !== rows[0].length)
    )
      return {
        ok: false as const,
        reason: "CSVの行またはヘッダーの列数が不正です",
      };
    if (
      !rows
        .slice(1)
        .every((row) =>
          row.some((value) => Number.isFinite(Number(value.trim()))),
        )
    )
      return { ok: false as const, reason: "CSVに数値列がありません" };
    return { ok: true as const, kind: "csv" as const, mediaType };
  }
  return { ok: false as const, reason: "添付ファイルの種類が対応していません" };
};
export const validateAttachmentSet = (
  files: { fileName: string; mediaType: string; bytes: Uint8Array }[],
) => {
  if (files.length > 5)
    return {
      ok: false as const,
      reason: "添付ファイルの件数が5件を超えています",
    };
  if (
    files.reduce((total, file) => total + file.bytes.byteLength, 0) >
    20 * 1024 * 1024
  )
    return {
      ok: false as const,
      reason: "添付ファイルの合計サイズが20 MiBを超えています",
    };
  const results = files.map(validateAttachment);
  const rejected = results.find((result) => !result.ok);
  return rejected ? rejected : { ok: true as const, results };
};
