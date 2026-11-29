import sunset from "../assets/dusk/sunset.webp";
import sunsetThumb from "../assets/dusk/sunset-thumb.webp";
import rain from "../assets/dusk/rain.webp";
import rainThumb from "../assets/dusk/rain-thumb.webp";
import morning from "../assets/dusk/morning.webp";
import morningThumb from "../assets/dusk/morning-thumb.webp";
import { k } from "./i18n";

export const DUSK_BACKGROUNDS = [
  { id: "sunset", name: k("海沿いの夕焼け"), image: sunset, thumb: sunsetThumb },
  { id: "rain", name: k("雨の夜景"), image: rain, thumb: rainThumb },
  { id: "morning", name: k("海沿いの朝"), image: morning, thumb: morningThumb },
] as const;

export type DuskBackground = (typeof DUSK_BACKGROUNDS)[number]["id"];

export function duskBackground(value: unknown) {
  return DUSK_BACKGROUNDS.find(({ id }) => id === value) ?? DUSK_BACKGROUNDS[0];
}
