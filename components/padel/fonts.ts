import { Barlow, Barlow_Condensed } from "next/font/google";

/** The broadcast typefaces of the padel match. */
export const padelDisplay = Barlow_Condensed({ subsets: ["latin"], weight: ["700", "800"], variable: "--font-padel-display", display: "swap" });
export const padelBody = Barlow({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-padel-body", display: "swap" });
