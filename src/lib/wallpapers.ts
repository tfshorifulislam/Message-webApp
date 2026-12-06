export type ChatWallpaperPreset = {
  id: string;
  label: string;
  lightClass: string;
  darkClass: string;
  previewColor: string;
};

export const CHAT_WALLPAPERS: ChatWallpaperPreset[] = [
  {
    id: "default",
    label: "Callink Classic",
    lightClass: "chat-wallpaper-doodle",
    darkClass: "chat-wallpaper-doodle",
    previewColor: "#efeae2",
  },
  {
    id: "sage",
    label: "Sage Mist",
    lightClass: "bg-gradient-to-br from-[#eef5dc] via-[#e4efd0] to-[#dcebc2]",
    darkClass: "bg-gradient-to-br from-[#16221c] via-[#131d19] to-[#0f1814]",
    previewColor: "#d9eac0",
  },
  {
    id: "ocean",
    label: "Ocean Slate",
    lightClass: "bg-gradient-to-br from-[#e7f0f8] via-[#dce8f5] to-[#d2e2f2]",
    darkClass: "bg-gradient-to-br from-[#131e29] via-[#162432] to-[#0e1720]",
    previewColor: "#d6e5f3",
  },
  {
    id: "sunset",
    label: "Warm Sand",
    lightClass: "bg-gradient-to-br from-[#f8efe6] via-[#f4e6d8] to-[#eedbcc]",
    darkClass: "bg-gradient-to-br from-[#231b18] via-[#1e1715] to-[#171110]",
    previewColor: "#f3e3d3",
  },
  {
    id: "midnight",
    label: "Minimal Solid",
    lightClass: "bg-[#f4f6f8]",
    darkClass: "bg-[#111921]",
    previewColor: "#1d2a35",
  },
];

export function getWallpaperById(id?: string | null): ChatWallpaperPreset {
  return (
    CHAT_WALLPAPERS.find((w) => w.id === id) ?? CHAT_WALLPAPERS[0]
  );
}
