import React from "react";

// Ícone com cara de 3D: peça de vidro/metal com brilho em cima, sombra embaixo e
// inclinação ao passar o mouse. A cor vem do tom; "gold" segue a cor da marca.
const TONES = {
  gold: "var(--brand-rgb)",
  green: "16 185 129",
  blue: "14 165 233",
  violet: "139 92 246",
  amber: "245 158 11",
  red: "239 68 68",
  pink: "236 72 153",
  gray: "163 167 175",
};

const SIZES = {
  sm: { box: "w-10 h-10 rounded-[12px]", icon: 18 },
  md: { box: "w-12 h-12 rounded-[14px]", icon: 22 },
  lg: { box: "w-16 h-16 rounded-[18px]", icon: 28 },
};

export default function Icon3D({ icon: I, tone = "gold", size = "md", iconSize, float = false, className = "" }) {
  const s = SIZES[size] || SIZES.md;
  return (
    <span
      aria-hidden="true"
      className={`icon-3d ${float ? "icon-3d-float" : ""} ${s.box} shrink-0 ${className}`}
      style={{ "--t": TONES[tone] || TONES.gold }}
    >
      <span className="icon-3d-face">
        <I size={iconSize || s.icon} strokeWidth={2.2} className="icon-3d-glyph" />
      </span>
    </span>
  );
}
