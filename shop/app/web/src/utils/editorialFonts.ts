const EDITORIAL_FONTS_LINK_ID = 'ht-editorial-fonts-stylesheet';
const EDITORIAL_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Merriweather:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,400;0,600;0,700;1,400&family=Playfair+Display:ital,wght@0,600;0,700;0,800;1,400&family=JetBrains+Mono:wght@400;500;700&display=swap';

export function ensureEditorialFontsLoaded(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(EDITORIAL_FONTS_LINK_ID)) return;

  const link = document.createElement('link');
  link.id = EDITORIAL_FONTS_LINK_ID;
  link.rel = 'stylesheet';
  link.href = EDITORIAL_FONTS_HREF;
  document.head.appendChild(link);
}
