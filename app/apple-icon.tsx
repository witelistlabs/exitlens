import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="#0B0D10"/><path d="M 219.088 430.08 A 22 22 0 0 1 198.355 400.724 A 332.8 332.8 0 0 1 825.645 400.724 A 22 22 0 0 1 804.912 430.08 L 730.728 430.08 A 22 22 0 0 1 710.857 417.521 A 220.16 220.16 0 0 0 313.143 417.521 A 22 22 0 0 1 293.272 430.08 Z M 219.088 593.92 A 22 22 0 0 0 198.355 623.276 A 332.8 332.8 0 0 0 825.645 623.276 A 22 22 0 0 0 804.912 593.92 L 730.728 593.92 A 22 22 0 0 0 710.857 606.479 A 220.16 220.16 0 0 1 313.143 606.479 A 22 22 0 0 0 293.272 593.92 Z" fill="#B8F36B"/><rect x="430.08" y="430.08" width="163.84" height="163.84" rx="22" fill="#B8F36B"/></svg>`;

/** The app icon for home screens: the ExitLens mark, full bleed, so the platform can round it. */
export default function AppleIcon() {
  const src = `data:image/svg+xml;base64,${Buffer.from(MARK).toString("base64")}`;
  return new ImageResponse(
    (
      <img src={src} width={180} height={180} alt="" />
    ),
    size,
  );
}
