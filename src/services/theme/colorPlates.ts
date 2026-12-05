export type ColorPlateId =
  | 'midnight-violet'
  | 'emerald-pulse'
  | 'crimson-velvet'
  | 'oceanic-abyss'
  | 'sunset-amber'
  | 'obsidian-silver'
  | 'arctic-daylight'
  | 'warm-paper-rose';

export type ColorPlateMode = 'dark' | 'light';

export interface ColorShadeRamp {
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
  950: string;
}

export interface ColorPlate {
  id: ColorPlateId;
  name: string;
  subtitle: string;
  mode: ColorPlateMode;
  swatches: [string, string, string, string];
  surfaces: {
    bgBase: string;
    bgCanvasFrom: string;
    bgCanvasVia: string;
    bgCanvasTo: string;
    sidebar: string;
    header: string;
    rightSidebar: string;
    rightCard: string;
    rightCardSecondary: string;
    card: string;
    cardHover: string;
    cardActive: string;
    elevated: string;
    modal: string;
    miniPlayer: string;
    miniPlayerScrim: string;
    mobileNav: string;
    inputBg: string;
    subtle: string;
    subtleHover: string;
    border: string;
    borderStrong: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    heroBg: string;
    heroScrimStart: string;
    heroScrimMid: string;
    ctaBg: string;
    ctaText: string;
    ctaHover: string;
    loaderGradient: string;
  };
  accents: {
    primary: ColorShadeRamp;
    secondary: ColorShadeRamp;
    accentGlow: string;
    secondaryGlow: string;
    thumbGlow: string;
    scrollbarThumb: string;
    scrollbarHover: string;
    activeShadow: string;
  };
  particles: {
    rgb: [string, string, string, string];
    aurora: string;
    sparkFill: string;
    opacityMultiplier: number;
  };
}

export const COLOR_PLATE_STORAGE_KEY = 'novamusic_color_plate';
export const DEFAULT_COLOR_PLATE_ID: ColorPlateId = 'midnight-violet';
export const COLOR_PLATE_EVENT = 'novamusic:theme-plate-changed';

export const COLOR_PLATES: ColorPlate[] = [
  {
    id: 'midnight-violet',
    name: 'Midnight Violet',
    subtitle: 'Cosmic violet & cyan on deep obsidian',
    mode: 'dark',
    swatches: ['#070412', '#121530', '#7c3aed', '#22d3ee'],
    surfaces: {
      bgBase: '#070412',
      bgCanvasFrom: '#070412',
      bgCanvasVia: '#0c061d',
      bgCanvasTo: '#060917',
      sidebar: 'rgba(8, 5, 22, 0.94)',
      header: 'rgba(8, 5, 22, 0.94)',
      rightSidebar: 'rgba(8, 5, 22, 0.94)',
      rightCard: 'rgba(16, 10, 38, 0.82)',
      rightCardSecondary: '#0d0f22',
      card: 'rgba(12, 14, 34, 0.90)',
      cardHover: '#121530',
      cardActive: '#121636',
      elevated: 'rgba(13, 15, 36, 0.98)',
      modal: '#101222',
      miniPlayer: 'rgba(9, 11, 24, 0.94)',
      miniPlayerScrim: 'rgba(7, 9, 20, 0.65)',
      mobileNav: 'rgba(13, 14, 23, 0.97)',
      inputBg: 'rgba(16, 10, 36, 0.88)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.10)',
      border: 'rgba(255, 255, 255, 0.09)',
      borderStrong: 'rgba(255, 255, 255, 0.16)',
      textPrimary: '#ffffff',
      textSecondary: '#d4d4d8',
      textMuted: '#a1a1aa',
      heroBg: '#060311',
      heroScrimStart: 'rgba(6, 3, 17, 0.92)',
      heroScrimMid: 'rgba(9, 4, 25, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#09090b',
      ctaHover: '#e4e4e7',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #1B1040 0%, #0A0720 55%, #050310 100%)',
    },
    accents: {
      primary: {
        50: '#f5f3ff',
        100: '#ede9fe',
        200: '#ddd6fe',
        300: '#c4b5fd',
        400: '#a78bfa',
        500: '#8b5cf6',
        600: '#7c3aed',
        700: '#6d28d9',
        800: '#5b21b6',
        900: '#4c1d95',
        950: '#2e1065',
      },
      secondary: {
        50: '#ecfeff',
        100: '#cffafe',
        200: '#a5f3fc',
        300: '#67e8f9',
        400: '#22d3ee',
        500: '#06b6d4',
        600: '#0891b2',
        700: '#0e7490',
        800: '#155e75',
        900: '#164e63',
        950: '#083344',
      },
      accentGlow: 'rgba(139, 92, 246, 0.45)',
      secondaryGlow: 'rgba(34, 211, 238, 0.42)',
      thumbGlow: 'rgba(192, 132, 252, 0.9)',
      scrollbarThumb: 'rgba(255, 255, 255, 0.16)',
      scrollbarHover: 'rgba(139, 92, 246, 0.5)',
      activeShadow: 'rgba(124, 58, 237, 0.48)',
    },
    particles: {
      rgb: ['244, 114, 182', '232, 121, 249', '167, 139, 250', '103, 232, 249'],
      aurora:
        'radial-gradient(circle at 12% 14%, rgba(236,72,153,0.14) 0%, transparent 44%), radial-gradient(circle at 86% 28%, rgba(139,92,246,0.15) 0%, transparent 48%), radial-gradient(circle at 52% 88%, rgba(99,102,241,0.12) 0%, transparent 46%)',
      sparkFill: '#ffffff',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'emerald-pulse',
    name: 'Emerald Pulse',
    subtitle: 'Studio emerald & mint aura on deep forest',
    mode: 'dark',
    swatches: ['#030d09', '#091f17', '#10b981', '#2dd4bf'],
    surfaces: {
      bgBase: '#030d09',
      bgCanvasFrom: '#030d09',
      bgCanvasVia: '#061812',
      bgCanvasTo: '#030b10',
      sidebar: 'rgba(4, 16, 12, 0.95)',
      header: 'rgba(4, 16, 12, 0.95)',
      rightSidebar: 'rgba(4, 16, 12, 0.95)',
      rightCard: 'rgba(8, 28, 21, 0.85)',
      rightCardSecondary: '#071913',
      card: 'rgba(7, 24, 18, 0.90)',
      cardHover: '#0c291f',
      cardActive: '#0f3327',
      elevated: 'rgba(8, 26, 20, 0.98)',
      modal: '#091f17',
      miniPlayer: 'rgba(5, 19, 14, 0.95)',
      miniPlayerScrim: 'rgba(3, 12, 9, 0.68)',
      mobileNav: 'rgba(6, 20, 15, 0.97)',
      inputBg: 'rgba(8, 26, 20, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(167, 243, 208, 0.10)',
      borderStrong: 'rgba(110, 231, 183, 0.22)',
      textPrimary: '#f8fafc',
      textSecondary: '#d1fae5',
      textMuted: '#9ca3af',
      heroBg: '#020a07',
      heroScrimStart: 'rgba(2, 12, 8, 0.92)',
      heroScrimMid: 'rgba(5, 22, 16, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#052e16',
      ctaHover: '#ecfdf5',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #064e3b 0%, #041d15 55%, #020a07 100%)',
    },
    accents: {
      primary: {
        50: '#ecfdf5',
        100: '#d1fae5',
        200: '#a7f3d0',
        300: '#6ee7b7',
        400: '#34d399',
        500: '#10b981',
        600: '#059669',
        700: '#047857',
        800: '#065f46',
        900: '#064e3b',
        950: '#022c22',
      },
      secondary: {
        50: '#f0fdfa',
        100: '#ccfbf1',
        200: '#99f6e4',
        300: '#5eead4',
        400: '#2dd4bf',
        500: '#14b8a6',
        600: '#0d9488',
        700: '#0f766e',
        800: '#115e59',
        900: '#134e4a',
        950: '#042f2e',
      },
      accentGlow: 'rgba(16, 185, 129, 0.45)',
      secondaryGlow: 'rgba(45, 212, 191, 0.42)',
      thumbGlow: 'rgba(52, 211, 153, 0.9)',
      scrollbarThumb: 'rgba(110, 231, 183, 0.22)',
      scrollbarHover: 'rgba(16, 185, 129, 0.55)',
      activeShadow: 'rgba(5, 150, 105, 0.45)',
    },
    particles: {
      rgb: ['52, 211, 153', '45, 212, 191', '16, 185, 129', '163, 230, 53'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(16,185,129,0.16) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(45,212,191,0.14) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(5,150,105,0.14) 0%, transparent 46%)',
      sparkFill: '#ecfdf5',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'crimson-velvet',
    name: 'Crimson Velvet',
    subtitle: 'Velvet ruby & warm gold on dark bordeaux',
    mode: 'dark',
    swatches: ['#110408', '#240b14', '#f43f5e', '#fbbf24'],
    surfaces: {
      bgBase: '#110408',
      bgCanvasFrom: '#110408',
      bgCanvasVia: '#1b070e',
      bgCanvasTo: '#0d050c',
      sidebar: 'rgba(20, 6, 12, 0.95)',
      header: 'rgba(20, 6, 12, 0.95)',
      rightSidebar: 'rgba(20, 6, 12, 0.95)',
      rightCard: 'rgba(36, 10, 20, 0.85)',
      rightCardSecondary: '#1c0811',
      card: 'rgba(28, 9, 17, 0.90)',
      cardHover: '#2b0e1a',
      cardActive: '#361121',
      elevated: 'rgba(30, 10, 18, 0.98)',
      modal: '#220a14',
      miniPlayer: 'rgba(22, 7, 13, 0.95)',
      miniPlayerScrim: 'rgba(17, 4, 8, 0.68)',
      mobileNav: 'rgba(22, 8, 14, 0.97)',
      inputBg: 'rgba(34, 10, 19, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(253, 164, 175, 0.11)',
      borderStrong: 'rgba(251, 113, 133, 0.24)',
      textPrimary: '#fff1f2',
      textSecondary: '#fecdd3',
      textMuted: '#a8a29e',
      heroBg: '#0d0306',
      heroScrimStart: 'rgba(17, 4, 8, 0.92)',
      heroScrimMid: 'rgba(28, 7, 14, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#1c060c',
      ctaHover: '#ffe4e6',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #4c0519 0%, #240711 55%, #0c0205 100%)',
    },
    accents: {
      primary: {
        50: '#fff1f2',
        100: '#ffe4e6',
        200: '#fecdd3',
        300: '#fda4af',
        400: '#fb7185',
        500: '#f43f5e',
        600: '#e11d48',
        700: '#be123c',
        800: '#9f1239',
        900: '#881337',
        950: '#4c0519',
      },
      secondary: {
        50: '#fffbeb',
        100: '#fef3c7',
        200: '#fde68a',
        300: '#fcd34d',
        400: '#fbbf24',
        500: '#f59e0b',
        600: '#d97706',
        700: '#b45309',
        800: '#92400e',
        900: '#78350f',
        950: '#451a03',
      },
      accentGlow: 'rgba(244, 63, 94, 0.45)',
      secondaryGlow: 'rgba(251, 191, 36, 0.40)',
      thumbGlow: 'rgba(251, 113, 133, 0.9)',
      scrollbarThumb: 'rgba(253, 164, 175, 0.22)',
      scrollbarHover: 'rgba(244, 63, 94, 0.55)',
      activeShadow: 'rgba(225, 29, 72, 0.45)',
    },
    particles: {
      rgb: ['251, 113, 133', '244, 63, 94', '251, 191, 36', '249, 115, 22'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(244,63,94,0.16) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(251,191,36,0.12) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(225,29,72,0.14) 0%, transparent 46%)',
      sparkFill: '#fff1f2',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'oceanic-abyss',
    name: 'Oceanic Abyss',
    subtitle: 'Cobalt sapphire & arctic aqua on deep navy',
    mode: 'dark',
    swatches: ['#040a16', '#0a162c', '#3b82f6', '#22d3ee'],
    surfaces: {
      bgBase: '#040a16',
      bgCanvasFrom: '#040a16',
      bgCanvasVia: '#071226',
      bgCanvasTo: '#040d1c',
      sidebar: 'rgba(5, 12, 26, 0.95)',
      header: 'rgba(5, 12, 26, 0.95)',
      rightSidebar: 'rgba(5, 12, 26, 0.95)',
      rightCard: 'rgba(10, 22, 46, 0.85)',
      rightCardSecondary: '#081329',
      card: 'rgba(9, 19, 39, 0.90)',
      cardHover: '#0f2144',
      cardActive: '#132954',
      elevated: 'rgba(10, 20, 42, 0.98)',
      modal: '#0b1832',
      miniPlayer: 'rgba(6, 15, 32, 0.95)',
      miniPlayerScrim: 'rgba(4, 10, 22, 0.68)',
      mobileNav: 'rgba(7, 16, 34, 0.97)',
      inputBg: 'rgba(10, 21, 45, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(147, 197, 253, 0.11)',
      borderStrong: 'rgba(96, 165, 250, 0.24)',
      textPrimary: '#f8fafc',
      textSecondary: '#dbeafe',
      textMuted: '#94a3b8',
      heroBg: '#030812',
      heroScrimStart: 'rgba(4, 10, 22, 0.92)',
      heroScrimMid: 'rgba(7, 18, 38, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#081226',
      ctaHover: '#eff6ff',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #172554 0%, #091430 55%, #030712 100%)',
    },
    accents: {
      primary: {
        50: '#eff6ff',
        100: '#dbeafe',
        200: '#bfdbfe',
        300: '#93c5fd',
        400: '#60a5fa',
        500: '#3b82f6',
        600: '#2563eb',
        700: '#1d4ed8',
        800: '#1e40af',
        900: '#1e3a8a',
        950: '#172554',
      },
      secondary: {
        50: '#ecfeff',
        100: '#cffafe',
        200: '#a5f3fc',
        300: '#67e8f9',
        400: '#22d3ee',
        500: '#06b6d4',
        600: '#0891b2',
        700: '#0e7490',
        800: '#155e75',
        900: '#164e63',
        950: '#083344',
      },
      accentGlow: 'rgba(59, 130, 246, 0.46)',
      secondaryGlow: 'rgba(34, 211, 238, 0.42)',
      thumbGlow: 'rgba(96, 165, 250, 0.9)',
      scrollbarThumb: 'rgba(147, 197, 253, 0.22)',
      scrollbarHover: 'rgba(59, 130, 246, 0.55)',
      activeShadow: 'rgba(37, 99, 235, 0.46)',
    },
    particles: {
      rgb: ['96, 165, 250', '56, 189, 248', '34, 211, 238', '129, 140, 248'],
      aurora:
        'radial-gradient(circle at 12% 14%, rgba(59,130,246,0.16) 0%, transparent 44%), radial-gradient(circle at 86% 28%, rgba(34,211,238,0.15) 0%, transparent 48%), radial-gradient(circle at 52% 88%, rgba(37,99,235,0.14) 0%, transparent 46%)',
      sparkFill: '#eff6ff',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'sunset-amber',
    name: 'Sunset Amber',
    subtitle: 'Golden solar flare & ember on espresso onyx',
    mode: 'dark',
    swatches: ['#110803', '#231207', '#f97316', '#facc15'],
    surfaces: {
      bgBase: '#110803',
      bgCanvasFrom: '#110803',
      bgCanvasVia: '#1c0e05',
      bgCanvasTo: '#120709',
      sidebar: 'rgba(20, 10, 4, 0.95)',
      header: 'rgba(20, 10, 4, 0.95)',
      rightSidebar: 'rgba(20, 10, 4, 0.95)',
      rightCard: 'rgba(34, 17, 7, 0.86)',
      rightCardSecondary: '#1c0f06',
      card: 'rgba(28, 15, 6, 0.90)',
      cardHover: '#2b1709',
      cardActive: '#381e0c',
      elevated: 'rgba(30, 16, 7, 0.98)',
      modal: '#221208',
      miniPlayer: 'rgba(22, 11, 5, 0.95)',
      miniPlayerScrim: 'rgba(17, 8, 3, 0.68)',
      mobileNav: 'rgba(22, 12, 5, 0.97)',
      inputBg: 'rgba(34, 17, 7, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(253, 186, 116, 0.12)',
      borderStrong: 'rgba(251, 146, 60, 0.25)',
      textPrimary: '#fffbeb',
      textSecondary: '#fed7aa',
      textMuted: '#a8a29e',
      heroBg: '#0e0602',
      heroScrimStart: 'rgba(17, 8, 3, 0.92)',
      heroScrimMid: 'rgba(28, 14, 5, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#1f0d03',
      ctaHover: '#fff7ed',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #431407 0%, #240c04 55%, #0c0401 100%)',
    },
    accents: {
      primary: {
        50: '#fff7ed',
        100: '#ffedd5',
        200: '#fed7aa',
        300: '#fdba74',
        400: '#fb923c',
        500: '#f97316',
        600: '#ea580c',
        700: '#c2410c',
        800: '#9a3412',
        900: '#7c2d12',
        950: '#431407',
      },
      secondary: {
        50: '#fefce8',
        100: '#fef9c3',
        200: '#fef08a',
        300: '#fde047',
        400: '#facc15',
        500: '#eab308',
        600: '#ca8a04',
        700: '#a16207',
        800: '#854d0e',
        900: '#713f12',
        950: '#422006',
      },
      accentGlow: 'rgba(249, 115, 22, 0.45)',
      secondaryGlow: 'rgba(250, 204, 21, 0.40)',
      thumbGlow: 'rgba(251, 146, 60, 0.9)',
      scrollbarThumb: 'rgba(253, 186, 116, 0.22)',
      scrollbarHover: 'rgba(249, 115, 22, 0.55)',
      activeShadow: 'rgba(234, 88, 12, 0.45)',
    },
    particles: {
      rgb: ['251, 146, 60', '249, 115, 22', '250, 204, 21', '251, 113, 133'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(249,115,22,0.16) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(250,204,21,0.12) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(234,88,12,0.14) 0%, transparent 46%)',
      sparkFill: '#fff7ed',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'obsidian-silver',
    name: 'Obsidian Silver',
    subtitle: 'Pure monochrome graphite & crisp platinum',
    mode: 'dark',
    swatches: ['#09090b', '#18181b', '#e4e4e7', '#a1a1aa'],
    surfaces: {
      bgBase: '#09090b',
      bgCanvasFrom: '#09090b',
      bgCanvasVia: '#111114',
      bgCanvasTo: '#09090b',
      sidebar: 'rgba(12, 12, 15, 0.96)',
      header: 'rgba(12, 12, 15, 0.96)',
      rightSidebar: 'rgba(12, 12, 15, 0.96)',
      rightCard: 'rgba(24, 24, 27, 0.88)',
      rightCardSecondary: '#121215',
      card: 'rgba(20, 20, 24, 0.92)',
      cardHover: '#1f1f24',
      cardActive: '#27272d',
      elevated: 'rgba(22, 22, 26, 0.98)',
      modal: '#16161a',
      miniPlayer: 'rgba(14, 14, 18, 0.96)',
      miniPlayerScrim: 'rgba(9, 9, 11, 0.68)',
      mobileNav: 'rgba(14, 14, 17, 0.97)',
      inputBg: 'rgba(24, 24, 27, 0.92)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.12)',
      border: 'rgba(255, 255, 255, 0.10)',
      borderStrong: 'rgba(255, 255, 255, 0.22)',
      textPrimary: '#fafafa',
      textSecondary: '#e4e4e7',
      textMuted: '#a1a1aa',
      heroBg: '#09090b',
      heroScrimStart: 'rgba(9, 9, 11, 0.92)',
      heroScrimMid: 'rgba(18, 18, 22, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#09090b',
      ctaHover: '#e4e4e7',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #27272a 0%, #141417 55%, #070709 100%)',
    },
    accents: {
      primary: {
        50: '#fafafa',
        100: '#f4f4f5',
        200: '#e4e4e7',
        300: '#d4d4d8',
        400: '#a1a1aa',
        500: '#71717a',
        600: '#52525b',
        700: '#3f3f46',
        800: '#27272a',
        900: '#18181b',
        950: '#09090b',
      },
      secondary: {
        50: '#f8fafc',
        100: '#f1f5f9',
        200: '#e2e8f0',
        300: '#cbd5e1',
        400: '#94a3b8',
        500: '#64748b',
        600: '#475569',
        700: '#334155',
        800: '#1e293b',
        900: '#0f172a',
        950: '#020617',
      },
      accentGlow: 'rgba(228, 228, 231, 0.32)',
      secondaryGlow: 'rgba(148, 163, 184, 0.35)',
      thumbGlow: 'rgba(228, 228, 231, 0.85)',
      scrollbarThumb: 'rgba(255, 255, 255, 0.20)',
      scrollbarHover: 'rgba(212, 212, 216, 0.50)',
      activeShadow: 'rgba(113, 113, 122, 0.45)',
    },
    particles: {
      rgb: ['244, 244, 245', '212, 212, 216', '161, 161, 170', '148, 163, 184'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(255,255,255,0.07) 0%, transparent 44%), radial-gradient(circle at 86% 28%, rgba(161,161,170,0.08) 0%, transparent 48%), radial-gradient(circle at 52% 88%, rgba(113,113,122,0.08) 0%, transparent 46%)',
      sparkFill: '#ffffff',
      opacityMultiplier: 0.85,
    },
  },
  {
    id: 'arctic-daylight',
    name: 'Arctic Daylight',
    subtitle: 'Crisp alabaster white with deep indigo & sky',
    mode: 'light',
    swatches: ['#f1f5f9', '#ffffff', '#4f46e5', '#0284c7'],
    surfaces: {
      bgBase: '#f1f5f9',
      bgCanvasFrom: '#f4f7fc',
      bgCanvasVia: '#eef2f9',
      bgCanvasTo: '#e8eef8',
      sidebar: 'rgba(255, 255, 255, 0.94)',
      header: 'rgba(255, 255, 255, 0.92)',
      rightSidebar: 'rgba(255, 255, 255, 0.94)',
      rightCard: '#ffffff',
      rightCardSecondary: '#f8fafc',
      card: 'rgba(255, 255, 255, 0.94)',
      cardHover: '#f8fafc',
      cardActive: '#eef2ff',
      elevated: 'rgba(255, 255, 255, 0.99)',
      modal: '#ffffff',
      miniPlayer: 'rgba(255, 255, 255, 0.95)',
      miniPlayerScrim: 'rgba(241, 245, 249, 0.88)',
      mobileNav: 'rgba(255, 255, 255, 0.97)',
      inputBg: '#f1f5f9',
      subtle: 'rgba(15, 23, 42, 0.05)',
      subtleHover: 'rgba(15, 23, 42, 0.10)',
      border: 'rgba(15, 23, 42, 0.10)',
      borderStrong: 'rgba(15, 23, 42, 0.18)',
      textPrimary: '#0f172a',
      textSecondary: '#334155',
      textMuted: '#64748b',
      heroBg: '#0f172a',
      heroScrimStart: 'rgba(15, 23, 42, 0.90)',
      heroScrimMid: 'rgba(30, 41, 59, 0.56)',
      ctaBg: '#0f172a',
      ctaText: '#ffffff',
      ctaHover: '#1e293b',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #312e81 0%, #1e1b4b 55%, #0f172a 100%)',
    },
    accents: {
      // High-contrast ink-oriented jewel shades for crisp text & controls on light backgrounds
      primary: {
        50: '#eef2ff',
        100: '#312e81',
        200: '#3730a3',
        300: '#4338ca',
        400: '#4f46e5',
        500: '#4f46e5',
        600: '#4338ca',
        700: '#3730a3',
        800: '#312e81',
        900: '#1e1b4b',
        950: '#1e1b4b',
      },
      secondary: {
        50: '#f0f9ff',
        100: '#0c4a6e',
        200: '#075985',
        300: '#0369a1',
        400: '#0284c7',
        500: '#0284c7',
        600: '#0369a1',
        700: '#075985',
        800: '#0c4a6e',
        900: '#082f49',
        950: '#082f49',
      },
      accentGlow: 'rgba(79, 70, 229, 0.28)',
      secondaryGlow: 'rgba(2, 132, 199, 0.25)',
      thumbGlow: 'rgba(79, 70, 229, 0.65)',
      scrollbarThumb: 'rgba(15, 23, 42, 0.18)',
      scrollbarHover: 'rgba(79, 70, 229, 0.45)',
      activeShadow: 'rgba(79, 70, 229, 0.26)',
    },
    particles: {
      rgb: ['99, 102, 241', '56, 189, 248', '79, 70, 229', '14, 165, 233'],
      aurora:
        'radial-gradient(circle at 12% 14%, rgba(99,102,241,0.11) 0%, transparent 44%), radial-gradient(circle at 86% 28%, rgba(14,165,233,0.10) 0%, transparent 48%), radial-gradient(circle at 52% 88%, rgba(79,70,229,0.08) 0%, transparent 46%)',
      sparkFill: '#4f46e5',
      opacityMultiplier: 0.72,
    },
  },
  {
    id: 'warm-paper-rose',
    name: 'Rosewood Paper',
    subtitle: 'Editorial warm cream with ruby & terracotta',
    mode: 'light',
    swatches: ['#faf6f2', '#ffffff', '#e11d48', '#ea580c'],
    surfaces: {
      bgBase: '#faf6f2',
      bgCanvasFrom: '#fbf8f4',
      bgCanvasVia: '#f7f1ea',
      bgCanvasTo: '#f4ebe2',
      sidebar: 'rgba(255, 253, 250, 0.95)',
      header: 'rgba(255, 253, 250, 0.93)',
      rightSidebar: 'rgba(255, 253, 250, 0.95)',
      rightCard: '#ffffff',
      rightCardSecondary: '#fcf9f5',
      card: 'rgba(255, 255, 255, 0.94)',
      cardHover: '#fcf7f2',
      cardActive: '#fff1f2',
      elevated: 'rgba(255, 253, 250, 0.99)',
      modal: '#ffffff',
      miniPlayer: 'rgba(255, 253, 250, 0.96)',
      miniPlayerScrim: 'rgba(250, 245, 240, 0.88)',
      mobileNav: 'rgba(255, 253, 250, 0.97)',
      inputBg: '#f5efe8',
      subtle: 'rgba(28, 25, 23, 0.05)',
      subtleHover: 'rgba(28, 25, 23, 0.10)',
      border: 'rgba(28, 25, 23, 0.10)',
      borderStrong: 'rgba(28, 25, 23, 0.18)',
      textPrimary: '#1c1917',
      textSecondary: '#44403c',
      textMuted: '#78716c',
      heroBg: '#1c0b10',
      heroScrimStart: 'rgba(28, 10, 16, 0.90)',
      heroScrimMid: 'rgba(46, 16, 25, 0.56)',
      ctaBg: '#1c1917',
      ctaText: '#ffffff',
      ctaHover: '#292524',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #881337 0%, #4c0519 55%, #1c050a 100%)',
    },
    accents: {
      primary: {
        50: '#fff1f2',
        100: '#881337',
        200: '#9f1239',
        300: '#be123c',
        400: '#e11d48',
        500: '#e11d48',
        600: '#be123c',
        700: '#9f1239',
        800: '#881337',
        900: '#4c0519',
        950: '#4c0519',
      },
      secondary: {
        50: '#fff7ed',
        100: '#7c2d12',
        200: '#9a3412',
        300: '#c2410c',
        400: '#ea580c',
        500: '#ea580c',
        600: '#c2410c',
        700: '#9a3412',
        800: '#7c2d12',
        900: '#431407',
        950: '#431407',
      },
      accentGlow: 'rgba(225, 29, 72, 0.28)',
      secondaryGlow: 'rgba(234, 88, 12, 0.24)',
      thumbGlow: 'rgba(225, 29, 72, 0.65)',
      scrollbarThumb: 'rgba(28, 25, 23, 0.18)',
      scrollbarHover: 'rgba(225, 29, 72, 0.45)',
      activeShadow: 'rgba(225, 29, 72, 0.26)',
    },
    particles: {
      rgb: ['225, 29, 72', '234, 88, 12', '244, 63, 94', '217, 119, 6'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(225,29,72,0.09) 0%, transparent 45%), radial-gradient(circle at 86% 28%, rgba(234,88,12,0.09) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(244,63,94,0.07) 0%, transparent 46%)',
      sparkFill: '#e11d48',
      opacityMultiplier: 0.68,
    },
  },
];

export function getColorPlateById(id?: string | null): ColorPlate {
  if (!id) return COLOR_PLATES[0];
  return COLOR_PLATES.find((p) => p.id === id) ?? COLOR_PLATES[0];
}

export function getStoredColorPlateId(): ColorPlateId {
  if (typeof window === 'undefined') return DEFAULT_COLOR_PLATE_ID;
  try {
    const raw = window.localStorage?.getItem(COLOR_PLATE_STORAGE_KEY);
    return getColorPlateById(raw).id;
  } catch {
    return DEFAULT_COLOR_PLATE_ID;
  }
}

const SHADE_KEYS: (keyof ColorShadeRamp)[] = [
  50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950,
];

const PRIMARY_FAMILY_TOKENS = ['violet', 'indigo', 'purple', 'fuchsia', 'pink'] as const;
const SECONDARY_FAMILY_TOKENS = ['cyan', 'sky'] as const;

export function applyColorPlate(
  plateOrId: ColorPlateId | ColorPlate,
  options?: { persist?: boolean; emit?: boolean }
): ColorPlate {
  const plate = typeof plateOrId === 'string' ? getColorPlateById(plateOrId) : plateOrId;
  const persist = options?.persist !== false;
  const emit = options?.emit !== false;

  if (persist && typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(COLOR_PLATE_STORAGE_KEY, plate.id);
    } catch {
      // Ignore private-browsing storage restrictions
    }
  }

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme-plate', plate.id);
    root.setAttribute('data-theme-mode', plate.mode);
    root.style.colorScheme = plate.mode;

    if (plate.mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    const s = root.style;

    // Semantic NovaMusic Surface & Text Variables
    s.setProperty('--nm-bg-base', plate.surfaces.bgBase);
    s.setProperty('--nm-bg-canvas-from', plate.surfaces.bgCanvasFrom);
    s.setProperty('--nm-bg-canvas-via', plate.surfaces.bgCanvasVia);
    s.setProperty('--nm-bg-canvas-to', plate.surfaces.bgCanvasTo);
    s.setProperty('--nm-surface-sidebar', plate.surfaces.sidebar);
    s.setProperty('--nm-surface-header', plate.surfaces.header);
    s.setProperty('--nm-surface-right-sidebar', plate.surfaces.rightSidebar);
    s.setProperty('--nm-surface-right-card', plate.surfaces.rightCard);
    s.setProperty('--nm-surface-right-card-2', plate.surfaces.rightCardSecondary);
    s.setProperty('--nm-surface-card', plate.surfaces.card);
    s.setProperty('--nm-surface-card-hover', plate.surfaces.cardHover);
    s.setProperty('--nm-surface-card-active', plate.surfaces.cardActive);
    s.setProperty('--nm-surface-elevated', plate.surfaces.elevated);
    s.setProperty('--nm-surface-modal', plate.surfaces.modal);
    s.setProperty('--nm-surface-mini-player', plate.surfaces.miniPlayer);
    s.setProperty('--nm-surface-mini-scrim', plate.surfaces.miniPlayerScrim);
    s.setProperty('--nm-surface-mobile-nav', plate.surfaces.mobileNav);
    s.setProperty('--nm-surface-input', plate.surfaces.inputBg);
    s.setProperty('--nm-surface-subtle', plate.surfaces.subtle);
    s.setProperty('--nm-surface-subtle-hover', plate.surfaces.subtleHover);
    s.setProperty('--nm-border', plate.surfaces.border);
    s.setProperty('--nm-border-strong', plate.surfaces.borderStrong);
    s.setProperty('--nm-text-primary', plate.surfaces.textPrimary);
    s.setProperty('--nm-text-secondary', plate.surfaces.textSecondary);
    s.setProperty('--nm-text-muted', plate.surfaces.textMuted);
    s.setProperty('--nm-hero-bg', plate.surfaces.heroBg);
    s.setProperty('--nm-hero-scrim-start', plate.surfaces.heroScrimStart);
    s.setProperty('--nm-hero-scrim-mid', plate.surfaces.heroScrimMid);
    s.setProperty('--nm-cta-bg', plate.surfaces.ctaBg);
    s.setProperty('--nm-cta-text', plate.surfaces.ctaText);
    s.setProperty('--nm-cta-hover', plate.surfaces.ctaHover);
    s.setProperty('--nm-loader-bg', plate.surfaces.loaderGradient);

    // Accent & Glow Tokens
    s.setProperty('--nm-accent-primary', plate.accents.primary[500]);
    s.setProperty('--nm-accent-primary-strong', plate.accents.primary[600]);
    s.setProperty('--nm-accent-secondary', plate.accents.secondary[400]);
    s.setProperty('--nm-accent-glow', plate.accents.accentGlow);
    s.setProperty('--nm-secondary-glow', plate.accents.secondaryGlow);
    s.setProperty('--nm-thumb-glow', plate.accents.thumbGlow);
    s.setProperty('--nm-scrollbar-thumb', plate.accents.scrollbarThumb);
    s.setProperty('--nm-scrollbar-hover', plate.accents.scrollbarHover);
    s.setProperty('--nm-active-shadow', plate.accents.activeShadow);

    // Tailwind v4 Color Scale Dynamic Overrides (transforms all accent classes across every view)
    for (const family of PRIMARY_FAMILY_TOKENS) {
      for (const shade of SHADE_KEYS) {
        s.setProperty(`--color-${family}-${shade}`, plate.accents.primary[shade]);
      }
    }
    for (const family of SECONDARY_FAMILY_TOKENS) {
      for (const shade of SHADE_KEYS) {
        s.setProperty(`--color-${family}-${shade}`, plate.accents.secondary[shade]);
      }
    }

    // In light mode, orient Tailwind's neutral scale so muted/secondary neutral text renders crisp & readable
    if (plate.mode === 'light') {
      s.setProperty('--color-neutral-50', '#020617');
      s.setProperty('--color-neutral-100', '#0f172a');
      s.setProperty('--color-neutral-200', '#1e293b');
      s.setProperty('--color-neutral-300', '#334155');
      s.setProperty('--color-neutral-400', '#475569');
      s.setProperty('--color-neutral-500', '#64748b');
      s.setProperty('--color-neutral-600', '#94a3b8');
      s.setProperty('--color-neutral-700', '#cbd5e1');
      s.setProperty('--color-neutral-800', '#e2e8f0');
      s.setProperty('--color-neutral-900', '#e2e8f0');
      s.setProperty('--color-neutral-950', '#ffffff');
    } else {
      s.removeProperty('--color-neutral-50');
      s.removeProperty('--color-neutral-100');
      s.removeProperty('--color-neutral-200');
      s.removeProperty('--color-neutral-300');
      s.removeProperty('--color-neutral-400');
      s.removeProperty('--color-neutral-500');
      s.removeProperty('--color-neutral-600');
      s.removeProperty('--color-neutral-700');
      s.removeProperty('--color-neutral-800');
      s.removeProperty('--color-neutral-900');
      s.removeProperty('--color-neutral-950');
    }
  }

  if (emit && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COLOR_PLATE_EVENT, { detail: { plate } }));
  }

  return plate;
}

export function initColorPlate(): ColorPlate {
  const id = getStoredColorPlateId();
  return applyColorPlate(id, { persist: false, emit: false });
}
