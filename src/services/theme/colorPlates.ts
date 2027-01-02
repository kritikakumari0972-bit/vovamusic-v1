export type ColorPlateId =
  | 'midnight-violet'
  | 'emerald-pulse'
  | 'crimson-velvet'
  | 'oceanic-abyss'
  | 'sunset-amber'
  | 'obsidian-silver'
  | 'cyber-acid-volt'
  | 'synthwave-laser'
  | 'plasma-lagoon'
  | 'blood-eclipse'
  | 'tokyo-sakura'
  | 'toxic-venom'
  | 'aurora-prism'
  | 'golden-pharaoh'
  | 'solar-flare'
  | 'neon-cobalt'
  | 'arctic-daylight'
  | 'warm-paper-rose'
  | 'mint-sherbet-light'
  | 'lavender-pop-light';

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
  {
    id: 'cyber-acid-volt',
    name: 'Acid Cyber',
    subtitle: 'Hyper magenta & acid volt lime on cyber pitch',
    mode: 'dark',
    swatches: ['#09030f', '#1a0a24', '#db2777', '#a3e635'],
    surfaces: {
      bgBase: '#09030f',
      bgCanvasFrom: '#09030f',
      bgCanvasVia: '#140620',
      bgCanvasTo: '#070f08',
      sidebar: 'rgba(13, 5, 22, 0.95)',
      header: 'rgba(13, 5, 22, 0.95)',
      rightSidebar: 'rgba(13, 5, 22, 0.95)',
      rightCard: 'rgba(28, 10, 42, 0.86)',
      rightCardSecondary: '#150822',
      card: 'rgba(21, 8, 34, 0.92)',
      cardHover: '#230d36',
      cardActive: '#2e1145',
      elevated: 'rgba(24, 9, 38, 0.98)',
      modal: '#190a29',
      miniPlayer: 'rgba(14, 5, 23, 0.96)',
      miniPlayerScrim: 'rgba(9, 3, 15, 0.68)',
      mobileNav: 'rgba(15, 6, 24, 0.97)',
      inputBg: 'rgba(26, 10, 39, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(244, 114, 182, 0.14)',
      borderStrong: 'rgba(163, 230, 53, 0.28)',
      textPrimary: '#fdf4ff',
      textSecondary: '#f5d0fe',
      textMuted: '#a1a1aa',
      heroBg: '#06020b',
      heroScrimStart: 'rgba(9, 3, 15, 0.92)',
      heroScrimMid: 'rgba(20, 6, 32, 0.58)',
      ctaBg: '#a3e635',
      ctaText: '#09090b',
      ctaHover: '#bef264',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #500724 0%, #1a0628 55%, #07020c 100%)',
    },
    accents: {
      primary: {
        50: '#fdf2f8',
        100: '#fce7f3',
        200: '#fbcfe8',
        300: '#f9a8d4',
        400: '#f472b6',
        500: '#ec4899',
        600: '#db2777',
        700: '#be185d',
        800: '#9d174d',
        900: '#831843',
        950: '#500724',
      },
      secondary: {
        50: '#f7fee7',
        100: '#ecfccb',
        200: '#d9f99d',
        300: '#bef264',
        400: '#a3e635',
        500: '#84cc16',
        600: '#65a30d',
        700: '#4d7c0f',
        800: '#3f6212',
        900: '#365314',
        950: '#1a2e05',
      },
      accentGlow: 'rgba(236, 72, 153, 0.48)',
      secondaryGlow: 'rgba(163, 230, 53, 0.42)',
      thumbGlow: 'rgba(163, 230, 53, 0.9)',
      scrollbarThumb: 'rgba(244, 114, 182, 0.24)',
      scrollbarHover: 'rgba(163, 230, 53, 0.55)',
      activeShadow: 'rgba(219, 39, 119, 0.48)',
    },
    particles: {
      rgb: ['236, 72, 153', '163, 230, 53', '244, 114, 182', '132, 204, 22'],
      aurora:
        'radial-gradient(circle at 12% 16%, rgba(236,72,153,0.18) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(163,230,53,0.13) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(219,39,119,0.15) 0%, transparent 46%)',
      sparkFill: '#ecfccb',
      opacityMultiplier: 1.05,
    },
  },
  {
    id: 'synthwave-laser',
    name: 'Synthwave 84',
    subtitle: 'Laser rose & outrun cyan on retro ultraviolet',
    mode: 'dark',
    swatches: ['#090314', '#16092e', '#f43f5e', '#22d3ee'],
    surfaces: {
      bgBase: '#090314',
      bgCanvasFrom: '#090314',
      bgCanvasVia: '#13072b',
      bgCanvasTo: '#061024',
      sidebar: 'rgba(11, 5, 25, 0.95)',
      header: 'rgba(11, 5, 25, 0.95)',
      rightSidebar: 'rgba(11, 5, 25, 0.95)',
      rightCard: 'rgba(24, 10, 50, 0.86)',
      rightCardSecondary: '#14082b',
      card: 'rgba(19, 8, 41, 0.91)',
      cardHover: '#220e4a',
      cardActive: '#2c135c',
      elevated: 'rgba(22, 9, 46, 0.98)',
      modal: '#16092e',
      miniPlayer: 'rgba(12, 5, 28, 0.95)',
      miniPlayerScrim: 'rgba(9, 3, 20, 0.68)',
      mobileNav: 'rgba(14, 6, 32, 0.97)',
      inputBg: 'rgba(24, 10, 48, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(251, 113, 133, 0.14)',
      borderStrong: 'rgba(34, 211, 238, 0.28)',
      textPrimary: '#fdf2f8',
      textSecondary: '#e0f2fe',
      textMuted: '#a5b4fc',
      heroBg: '#070210',
      heroScrimStart: 'rgba(9, 3, 20, 0.92)',
      heroScrimMid: 'rgba(19, 7, 43, 0.58)',
      ctaBg: '#22d3ee',
      ctaText: '#082f49',
      ctaHover: '#67e8f9',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #4c1d95 0%, #170838 55%, #070212 100%)',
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
      accentGlow: 'rgba(244, 63, 94, 0.48)',
      secondaryGlow: 'rgba(34, 211, 238, 0.46)',
      thumbGlow: 'rgba(34, 211, 238, 0.92)',
      scrollbarThumb: 'rgba(165, 180, 252, 0.24)',
      scrollbarHover: 'rgba(34, 211, 238, 0.55)',
      activeShadow: 'rgba(225, 29, 72, 0.48)',
    },
    particles: {
      rgb: ['244, 63, 94', '34, 211, 238', '192, 132, 252', '251, 113, 133'],
      aurora:
        'radial-gradient(circle at 12% 14%, rgba(244,63,94,0.18) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(34,211,238,0.16) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(168,85,247,0.15) 0%, transparent 46%)',
      sparkFill: '#cffafe',
      opacityMultiplier: 1.05,
    },
  },
  {
    id: 'plasma-lagoon',
    name: 'Plasma Reef',
    subtitle: 'Bioluminescent teal & neon coral on abyssal slate',
    mode: 'dark',
    swatches: ['#030c10', '#091c22', '#0d9488', '#fb7185'],
    surfaces: {
      bgBase: '#030c10',
      bgCanvasFrom: '#030c10',
      bgCanvasVia: '#06171d',
      bgCanvasTo: '#120812',
      sidebar: 'rgba(4, 14, 19, 0.95)',
      header: 'rgba(4, 14, 19, 0.95)',
      rightSidebar: 'rgba(4, 14, 19, 0.95)',
      rightCard: 'rgba(9, 28, 34, 0.86)',
      rightCardSecondary: '#07171c',
      card: 'rgba(8, 24, 30, 0.91)',
      cardHover: '#0d2e38',
      cardActive: '#123b47',
      elevated: 'rgba(9, 26, 33, 0.98)',
      modal: '#091c22',
      miniPlayer: 'rgba(5, 17, 22, 0.95)',
      miniPlayerScrim: 'rgba(3, 12, 16, 0.68)',
      mobileNav: 'rgba(6, 19, 24, 0.97)',
      inputBg: 'rgba(9, 27, 34, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(94, 234, 212, 0.12)',
      borderStrong: 'rgba(251, 113, 133, 0.26)',
      textPrimary: '#f0fdfa',
      textSecondary: '#ccfbf1',
      textMuted: '#94a3b8',
      heroBg: '#02090c',
      heroScrimStart: 'rgba(3, 12, 16, 0.92)',
      heroScrimMid: 'rgba(6, 23, 29, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#042f2e',
      ctaHover: '#f0fdfa',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #134e4a 0%, #071e24 55%, #02090c 100%)',
    },
    accents: {
      primary: {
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
      secondary: {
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
      accentGlow: 'rgba(20, 184, 166, 0.45)',
      secondaryGlow: 'rgba(251, 113, 133, 0.42)',
      thumbGlow: 'rgba(45, 212, 191, 0.9)',
      scrollbarThumb: 'rgba(94, 234, 212, 0.22)',
      scrollbarHover: 'rgba(251, 113, 133, 0.52)',
      activeShadow: 'rgba(13, 148, 136, 0.46)',
    },
    particles: {
      rgb: ['45, 212, 191', '251, 113, 133', '20, 184, 166', '253, 164, 175'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(20,184,166,0.17) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(251,113,133,0.14) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(13,148,136,0.14) 0%, transparent 46%)',
      sparkFill: '#f0fdfa',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'blood-eclipse',
    name: 'Blood Eclipse',
    subtitle: 'Infrared scarlet & electric indigo on obsidian',
    mode: 'dark',
    swatches: ['#0c0406', '#1c090d', '#dc2626', '#818cf8'],
    surfaces: {
      bgBase: '#0c0406',
      bgCanvasFrom: '#0c0406',
      bgCanvasVia: '#18060a',
      bgCanvasTo: '#090918',
      sidebar: 'rgba(15, 5, 8, 0.95)',
      header: 'rgba(15, 5, 8, 0.95)',
      rightSidebar: 'rgba(15, 5, 8, 0.95)',
      rightCard: 'rgba(28, 9, 13, 0.86)',
      rightCardSecondary: '#16070a',
      card: 'rgba(24, 8, 12, 0.91)',
      cardHover: '#2b0e15',
      cardActive: '#36121b',
      elevated: 'rgba(26, 9, 13, 0.98)',
      modal: '#1c090d',
      miniPlayer: 'rgba(16, 6, 9, 0.96)',
      miniPlayerScrim: 'rgba(12, 4, 6, 0.68)',
      mobileNav: 'rgba(18, 6, 10, 0.97)',
      inputBg: 'rgba(28, 9, 13, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(248, 113, 113, 0.13)',
      borderStrong: 'rgba(129, 140, 248, 0.25)',
      textPrimary: '#fef2f2',
      textSecondary: '#fecaca',
      textMuted: '#a1a1aa',
      heroBg: '#090304',
      heroScrimStart: 'rgba(12, 4, 6, 0.92)',
      heroScrimMid: 'rgba(24, 6, 10, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#18060a',
      ctaHover: '#fee2e2',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #7f1d1d 0%, #24070d 55%, #090204 100%)',
    },
    accents: {
      primary: {
        50: '#fef2f2',
        100: '#fee2e2',
        200: '#fecaca',
        300: '#fca5a5',
        400: '#f87171',
        500: '#ef4444',
        600: '#dc2626',
        700: '#b91c1c',
        800: '#991b1b',
        900: '#7f1d1d',
        950: '#450a0a',
      },
      secondary: {
        50: '#eef2ff',
        100: '#e0e7ff',
        200: '#c7d2fe',
        300: '#a5b4fc',
        400: '#818cf8',
        500: '#6366f1',
        600: '#4f46e5',
        700: '#4338ca',
        800: '#3730a3',
        900: '#312e81',
        950: '#1e1b4b',
      },
      accentGlow: 'rgba(239, 68, 68, 0.46)',
      secondaryGlow: 'rgba(129, 140, 248, 0.42)',
      thumbGlow: 'rgba(248, 113, 113, 0.9)',
      scrollbarThumb: 'rgba(248, 113, 113, 0.22)',
      scrollbarHover: 'rgba(129, 140, 248, 0.52)',
      activeShadow: 'rgba(220, 38, 38, 0.46)',
    },
    particles: {
      rgb: ['239, 68, 68', '129, 140, 248', '248, 113, 113', '99, 102, 241'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(239,68,68,0.17) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(129,140,248,0.14) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(220,38,38,0.14) 0%, transparent 46%)',
      sparkFill: '#fef2f2',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'tokyo-sakura',
    name: 'Tokyo Neon',
    subtitle: 'Electric cherry sakura & neon sky on night ink',
    mode: 'dark',
    swatches: ['#090611', '#150d24', '#db2777', '#38bdf8'],
    surfaces: {
      bgBase: '#090611',
      bgCanvasFrom: '#090611',
      bgCanvasVia: '#120a21',
      bgCanvasTo: '#06111e',
      sidebar: 'rgba(11, 8, 21, 0.95)',
      header: 'rgba(11, 8, 21, 0.95)',
      rightSidebar: 'rgba(11, 8, 21, 0.95)',
      rightCard: 'rgba(21, 13, 36, 0.86)',
      rightCardSecondary: '#110b1f',
      card: 'rgba(18, 12, 31, 0.91)',
      cardHover: '#21153a',
      cardActive: '#2a1a4a',
      elevated: 'rgba(20, 13, 34, 0.98)',
      modal: '#150d24',
      miniPlayer: 'rgba(12, 9, 23, 0.95)',
      miniPlayerScrim: 'rgba(9, 6, 17, 0.68)',
      mobileNav: 'rgba(13, 9, 25, 0.97)',
      inputBg: 'rgba(21, 13, 36, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(244, 114, 182, 0.13)',
      borderStrong: 'rgba(56, 189, 248, 0.25)',
      textPrimary: '#fdf2f8',
      textSecondary: '#fbcfe8',
      textMuted: '#94a3b8',
      heroBg: '#06040c',
      heroScrimStart: 'rgba(9, 6, 17, 0.92)',
      heroScrimMid: 'rgba(18, 10, 33, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#0f172a',
      ctaHover: '#fce7f3',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #701a75 0%, #1d0c30 55%, #07040e 100%)',
    },
    accents: {
      primary: {
        50: '#fdf2f8',
        100: '#fce7f3',
        200: '#fbcfe8',
        300: '#f9a8d4',
        400: '#f472b6',
        500: '#ec4899',
        600: '#db2777',
        700: '#be185d',
        800: '#9d174d',
        900: '#831843',
        950: '#500724',
      },
      secondary: {
        50: '#f0f9ff',
        100: '#e0f2fe',
        200: '#bae6fd',
        300: '#7dd3fc',
        400: '#38bdf8',
        500: '#0ea5e9',
        600: '#0284c7',
        700: '#0369a1',
        800: '#075985',
        900: '#0c4a6e',
        950: '#082f49',
      },
      accentGlow: 'rgba(236, 72, 153, 0.45)',
      secondaryGlow: 'rgba(56, 189, 248, 0.44)',
      thumbGlow: 'rgba(244, 114, 182, 0.9)',
      scrollbarThumb: 'rgba(244, 114, 182, 0.22)',
      scrollbarHover: 'rgba(56, 189, 248, 0.52)',
      activeShadow: 'rgba(219, 39, 119, 0.45)',
    },
    particles: {
      rgb: ['244, 114, 182', '56, 189, 248', '236, 72, 153', '125, 211, 252'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(244,114,182,0.16) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(56,189,248,0.15) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(219,39,119,0.13) 0%, transparent 46%)',
      sparkFill: '#fdf2f8',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'toxic-venom',
    name: 'Venom Matrix',
    subtitle: 'Radioactive green & ultraviolet on pitch onyx',
    mode: 'dark',
    swatches: ['#030905', '#091a0e', '#16a34a', '#c084fc'],
    surfaces: {
      bgBase: '#030905',
      bgCanvasFrom: '#030905',
      bgCanvasVia: '#06140a',
      bgCanvasTo: '#10071a',
      sidebar: 'rgba(4, 12, 7, 0.95)',
      header: 'rgba(4, 12, 7, 0.95)',
      rightSidebar: 'rgba(4, 12, 7, 0.95)',
      rightCard: 'rgba(9, 26, 14, 0.86)',
      rightCardSecondary: '#07150b',
      card: 'rgba(8, 22, 12, 0.91)',
      cardHover: '#0d2b15',
      cardActive: '#12381c',
      elevated: 'rgba(9, 24, 14, 0.98)',
      modal: '#091a0e',
      miniPlayer: 'rgba(5, 14, 8, 0.96)',
      miniPlayerScrim: 'rgba(3, 9, 5, 0.68)',
      mobileNav: 'rgba(6, 16, 9, 0.97)',
      inputBg: 'rgba(9, 26, 14, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(74, 222, 128, 0.12)',
      borderStrong: 'rgba(192, 132, 252, 0.25)',
      textPrimary: '#f0fdf4',
      textSecondary: '#dcfce7',
      textMuted: '#9ca3af',
      heroBg: '#020704',
      heroScrimStart: 'rgba(3, 9, 5, 0.92)',
      heroScrimMid: 'rgba(6, 20, 10, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#052e16',
      ctaHover: '#dcfce7',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #14532d 0%, #071b0d 55%, #020703 100%)',
    },
    accents: {
      primary: {
        50: '#f0fdf4',
        100: '#dcfce7',
        200: '#bbf7d0',
        300: '#86efac',
        400: '#4ade80',
        500: '#22c55e',
        600: '#16a34a',
        700: '#15803d',
        800: '#166534',
        900: '#14532d',
        950: '#052e16',
      },
      secondary: {
        50: '#faf5ff',
        100: '#f3e8ff',
        200: '#e9d5ff',
        300: '#d8b4fe',
        400: '#c084fc',
        500: '#a855f7',
        600: '#9333ea',
        700: '#7e22ce',
        800: '#6b21a8',
        900: '#581c87',
        950: '#3b0764',
      },
      accentGlow: 'rgba(34, 197, 94, 0.45)',
      secondaryGlow: 'rgba(192, 132, 252, 0.42)',
      thumbGlow: 'rgba(74, 222, 128, 0.9)',
      scrollbarThumb: 'rgba(74, 222, 128, 0.22)',
      scrollbarHover: 'rgba(192, 132, 252, 0.52)',
      activeShadow: 'rgba(22, 163, 74, 0.45)',
    },
    particles: {
      rgb: ['74, 222, 128', '192, 132, 252', '34, 197, 94', '216, 180, 254'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(34,197,94,0.16) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(192,132,252,0.15) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(22,163,74,0.14) 0%, transparent 46%)',
      sparkFill: '#f0fdf4',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'aurora-prism',
    name: 'Aurora Prism',
    subtitle: 'Northern mint & electric cobalt on polar night',
    mode: 'dark',
    swatches: ['#030812', '#091526', '#059669', '#60a5fa'],
    surfaces: {
      bgBase: '#030812',
      bgCanvasFrom: '#030812',
      bgCanvasVia: '#061321',
      bgCanvasTo: '#041418',
      sidebar: 'rgba(4, 10, 20, 0.95)',
      header: 'rgba(4, 10, 20, 0.95)',
      rightSidebar: 'rgba(4, 10, 20, 0.95)',
      rightCard: 'rgba(9, 21, 38, 0.86)',
      rightCardSecondary: '#071120',
      card: 'rgba(8, 19, 34, 0.91)',
      cardHover: '#0d2542',
      cardActive: '#112f54',
      elevated: 'rgba(9, 21, 37, 0.98)',
      modal: '#091526',
      miniPlayer: 'rgba(5, 13, 25, 0.95)',
      miniPlayerScrim: 'rgba(3, 8, 18, 0.68)',
      mobileNav: 'rgba(6, 14, 26, 0.97)',
      inputBg: 'rgba(9, 21, 38, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(52, 211, 153, 0.12)',
      borderStrong: 'rgba(96, 165, 250, 0.25)',
      textPrimary: '#f0fdfa',
      textSecondary: '#dbeafe',
      textMuted: '#94a3b8',
      heroBg: '#02060e',
      heroScrimStart: 'rgba(3, 8, 18, 0.92)',
      heroScrimMid: 'rgba(6, 19, 33, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#081226',
      ctaHover: '#ecfdf5',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #065f46 0%, #0a1b36 55%, #02060e 100%)',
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
      accentGlow: 'rgba(16, 185, 129, 0.45)',
      secondaryGlow: 'rgba(96, 165, 250, 0.44)',
      thumbGlow: 'rgba(52, 211, 153, 0.9)',
      scrollbarThumb: 'rgba(110, 231, 183, 0.22)',
      scrollbarHover: 'rgba(96, 165, 250, 0.52)',
      activeShadow: 'rgba(5, 150, 105, 0.45)',
    },
    particles: {
      rgb: ['52, 211, 153', '96, 165, 250', '45, 212, 191', '147, 197, 253'],
      aurora:
        'radial-gradient(circle at 12% 14%, rgba(16,185,129,0.16) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(96,165,250,0.16) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(45,212,191,0.13) 0%, transparent 46%)',
      sparkFill: '#ecfdf5',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'golden-pharaoh',
    name: 'Royal Pharaoh',
    subtitle: 'Imperial amethyst & 24K gold on obsidian bronze',
    mode: 'dark',
    swatches: ['#0c0710', '#1c1224', '#9333ea', '#fbbf24'],
    surfaces: {
      bgBase: '#0c0710',
      bgCanvasFrom: '#0c0710',
      bgCanvasVia: '#160d1e',
      bgCanvasTo: '#140e06',
      sidebar: 'rgba(15, 9, 20, 0.95)',
      header: 'rgba(15, 9, 20, 0.95)',
      rightSidebar: 'rgba(15, 9, 20, 0.95)',
      rightCard: 'rgba(28, 18, 36, 0.86)',
      rightCardSecondary: '#160e1d',
      card: 'rgba(23, 14, 30, 0.91)',
      cardHover: '#2b1a38',
      cardActive: '#362147',
      elevated: 'rgba(25, 15, 33, 0.98)',
      modal: '#1c1224',
      miniPlayer: 'rgba(16, 10, 22, 0.96)',
      miniPlayerScrim: 'rgba(12, 7, 16, 0.68)',
      mobileNav: 'rgba(18, 11, 24, 0.97)',
      inputBg: 'rgba(28, 18, 36, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(192, 132, 252, 0.14)',
      borderStrong: 'rgba(251, 191, 36, 0.28)',
      textPrimary: '#fffbeb',
      textSecondary: '#fde68a',
      textMuted: '#a8a29e',
      heroBg: '#09050c',
      heroScrimStart: 'rgba(12, 7, 16, 0.92)',
      heroScrimMid: 'rgba(22, 13, 30, 0.58)',
      ctaBg: '#fbbf24',
      ctaText: '#1c1003',
      ctaHover: '#fcd34d',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #581c87 0%, #24122e 55%, #09050c 100%)',
    },
    accents: {
      primary: {
        50: '#faf5ff',
        100: '#f3e8ff',
        200: '#e9d5ff',
        300: '#d8b4fe',
        400: '#c084fc',
        500: '#a855f7',
        600: '#9333ea',
        700: '#7e22ce',
        800: '#6b21a8',
        900: '#581c87',
        950: '#3b0764',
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
      accentGlow: 'rgba(168, 85, 247, 0.46)',
      secondaryGlow: 'rgba(251, 191, 36, 0.44)',
      thumbGlow: 'rgba(251, 191, 36, 0.9)',
      scrollbarThumb: 'rgba(192, 132, 252, 0.24)',
      scrollbarHover: 'rgba(251, 191, 36, 0.52)',
      activeShadow: 'rgba(147, 51, 234, 0.46)',
    },
    particles: {
      rgb: ['192, 132, 252', '251, 191, 36', '168, 85, 247', '245, 158, 11'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(168,85,247,0.16) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(251,191,36,0.14) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(147,51,234,0.14) 0%, transparent 46%)',
      sparkFill: '#fef3c7',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'solar-flare',
    name: 'Magma Nova',
    subtitle: 'Blazing magma orange & cyber violet on volcanic ash',
    mode: 'dark',
    swatches: ['#120705', '#240f0a', '#ea580c', '#a855f7'],
    surfaces: {
      bgBase: '#120705',
      bgCanvasFrom: '#120705',
      bgCanvasVia: '#1f0c08',
      bgCanvasTo: '#15081d',
      sidebar: 'rgba(22, 9, 6, 0.95)',
      header: 'rgba(22, 9, 6, 0.95)',
      rightSidebar: 'rgba(22, 9, 6, 0.95)',
      rightCard: 'rgba(36, 15, 10, 0.86)',
      rightCardSecondary: '#1c0b08',
      card: 'rgba(30, 12, 8, 0.91)',
      cardHover: '#30140d',
      cardActive: '#3d1911',
      elevated: 'rgba(32, 13, 9, 0.98)',
      modal: '#240f0a',
      miniPlayer: 'rgba(24, 9, 7, 0.96)',
      miniPlayerScrim: 'rgba(18, 7, 5, 0.68)',
      mobileNav: 'rgba(24, 10, 7, 0.97)',
      inputBg: 'rgba(36, 15, 10, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(251, 146, 60, 0.13)',
      borderStrong: 'rgba(168, 85, 247, 0.26)',
      textPrimary: '#fff7ed',
      textSecondary: '#fed7aa',
      textMuted: '#a8a29e',
      heroBg: '#0d0503',
      heroScrimStart: 'rgba(18, 7, 5, 0.92)',
      heroScrimMid: 'rgba(31, 12, 8, 0.58)',
      ctaBg: '#ffffff',
      ctaText: '#1c0a05',
      ctaHover: '#ffedd5',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #7c2d12 0%, #260d09 55%, #0d0403 100%)',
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
        50: '#faf5ff',
        100: '#f3e8ff',
        200: '#e9d5ff',
        300: '#d8b4fe',
        400: '#c084fc',
        500: '#a855f7',
        600: '#9333ea',
        700: '#7e22ce',
        800: '#6b21a8',
        900: '#581c87',
        950: '#3b0764',
      },
      accentGlow: 'rgba(249, 115, 22, 0.46)',
      secondaryGlow: 'rgba(192, 132, 252, 0.42)',
      thumbGlow: 'rgba(251, 146, 60, 0.9)',
      scrollbarThumb: 'rgba(251, 146, 60, 0.22)',
      scrollbarHover: 'rgba(168, 85, 247, 0.52)',
      activeShadow: 'rgba(234, 88, 12, 0.46)',
    },
    particles: {
      rgb: ['249, 115, 22', '192, 132, 252', '251, 146, 60', '168, 85, 247'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(249,115,22,0.17) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(168,85,247,0.15) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(234,88,12,0.14) 0%, transparent 46%)',
      sparkFill: '#fff7ed',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'neon-cobalt',
    name: 'Cobalt Lime',
    subtitle: 'Electric royal cobalt & hyper lime on midnight blue',
    mode: 'dark',
    swatches: ['#04091a', '#0c1633', '#2563eb', '#84cc16'],
    surfaces: {
      bgBase: '#04091a',
      bgCanvasFrom: '#04091a',
      bgCanvasVia: '#08122e',
      bgCanvasTo: '#06150f',
      sidebar: 'rgba(6, 12, 31, 0.95)',
      header: 'rgba(6, 12, 31, 0.95)',
      rightSidebar: 'rgba(6, 12, 31, 0.95)',
      rightCard: 'rgba(12, 22, 51, 0.86)',
      rightCardSecondary: '#09132e',
      card: 'rgba(10, 19, 44, 0.91)',
      cardHover: '#11224f',
      cardActive: '#172d66',
      elevated: 'rgba(11, 21, 48, 0.98)',
      modal: '#0c1633',
      miniPlayer: 'rgba(7, 14, 35, 0.95)',
      miniPlayerScrim: 'rgba(4, 9, 26, 0.68)',
      mobileNav: 'rgba(8, 16, 38, 0.97)',
      inputBg: 'rgba(12, 22, 51, 0.90)',
      subtle: 'rgba(255, 255, 255, 0.05)',
      subtleHover: 'rgba(255, 255, 255, 0.11)',
      border: 'rgba(96, 165, 250, 0.13)',
      borderStrong: 'rgba(163, 230, 53, 0.26)',
      textPrimary: '#f8fafc',
      textSecondary: '#dbeafe',
      textMuted: '#94a3b8',
      heroBg: '#030714',
      heroScrimStart: 'rgba(4, 9, 26, 0.92)',
      heroScrimMid: 'rgba(8, 18, 46, 0.58)',
      ctaBg: '#a3e635',
      ctaText: '#09090b',
      ctaHover: '#bef264',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #1e3a8a 0%, #091536 55%, #030714 100%)',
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
        50: '#f7fee7',
        100: '#ecfccb',
        200: '#d9f99d',
        300: '#bef264',
        400: '#a3e635',
        500: '#84cc16',
        600: '#65a30d',
        700: '#4d7c0f',
        800: '#3f6212',
        900: '#365314',
        950: '#1a2e05',
      },
      accentGlow: 'rgba(59, 130, 246, 0.46)',
      secondaryGlow: 'rgba(163, 230, 53, 0.42)',
      thumbGlow: 'rgba(163, 230, 53, 0.9)',
      scrollbarThumb: 'rgba(96, 165, 250, 0.22)',
      scrollbarHover: 'rgba(163, 230, 53, 0.55)',
      activeShadow: 'rgba(37, 99, 235, 0.46)',
    },
    particles: {
      rgb: ['96, 165, 250', '163, 230, 53', '59, 130, 246', '132, 204, 22'],
      aurora:
        'radial-gradient(circle at 12% 14%, rgba(37,99,235,0.17) 0%, transparent 45%), radial-gradient(circle at 86% 24%, rgba(163,230,53,0.13) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(59,130,246,0.14) 0%, transparent 46%)',
      sparkFill: '#ecfccb',
      opacityMultiplier: 1,
    },
  },
  {
    id: 'mint-sherbet-light',
    name: 'Mint Fizz',
    subtitle: 'Frosted mint canvas with deep emerald & cobalt',
    mode: 'light',
    swatches: ['#ecfbf4', '#ffffff', '#059669', '#2563eb'],
    surfaces: {
      bgBase: '#ecfbf4',
      bgCanvasFrom: '#f2fdf7',
      bgCanvasVia: '#e8faf0',
      bgCanvasTo: '#e5f3fb',
      sidebar: 'rgba(255, 255, 255, 0.95)',
      header: 'rgba(255, 255, 255, 0.93)',
      rightSidebar: 'rgba(255, 255, 255, 0.95)',
      rightCard: '#ffffff',
      rightCardSecondary: '#f3fcf7',
      card: 'rgba(255, 255, 255, 0.94)',
      cardHover: '#f2fcf6',
      cardActive: '#dcfce7',
      elevated: 'rgba(255, 255, 255, 0.99)',
      modal: '#ffffff',
      miniPlayer: 'rgba(255, 255, 255, 0.96)',
      miniPlayerScrim: 'rgba(236, 251, 244, 0.88)',
      mobileNav: 'rgba(255, 255, 255, 0.97)',
      inputBg: '#e8f7ef',
      subtle: 'rgba(6, 78, 59, 0.05)',
      subtleHover: 'rgba(6, 78, 59, 0.10)',
      border: 'rgba(6, 78, 59, 0.10)',
      borderStrong: 'rgba(6, 78, 59, 0.20)',
      textPrimary: '#052e16',
      textSecondary: '#14532d',
      textMuted: '#4b5563',
      heroBg: '#062c1c',
      heroScrimStart: 'rgba(4, 34, 22, 0.90)',
      heroScrimMid: 'rgba(6, 54, 35, 0.56)',
      ctaBg: '#052e16',
      ctaText: '#ffffff',
      ctaHover: '#14532d',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #065f46 0%, #064e3b 55%, #022c22 100%)',
    },
    accents: {
      primary: {
        50: '#ecfdf5',
        100: '#064e3b',
        200: '#065f46',
        300: '#047857',
        400: '#059669',
        500: '#059669',
        600: '#047857',
        700: '#065f46',
        800: '#064e3b',
        900: '#022c22',
        950: '#022c22',
      },
      secondary: {
        50: '#eff6ff',
        100: '#1e3a8a',
        200: '#1e40af',
        300: '#1d4ed8',
        400: '#2563eb',
        500: '#2563eb',
        600: '#1d4ed8',
        700: '#1e40af',
        800: '#1e3a8a',
        900: '#172554',
        950: '#172554',
      },
      accentGlow: 'rgba(5, 150, 105, 0.28)',
      secondaryGlow: 'rgba(37, 99, 235, 0.24)',
      thumbGlow: 'rgba(5, 150, 105, 0.65)',
      scrollbarThumb: 'rgba(6, 78, 59, 0.18)',
      scrollbarHover: 'rgba(5, 150, 105, 0.45)',
      activeShadow: 'rgba(5, 150, 105, 0.25)',
    },
    particles: {
      rgb: ['16, 185, 129', '37, 99, 235', '5, 150, 105', '56, 189, 248'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(16,185,129,0.11) 0%, transparent 45%), radial-gradient(circle at 86% 28%, rgba(37,99,235,0.09) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(5,150,105,0.08) 0%, transparent 46%)',
      sparkFill: '#059669',
      opacityMultiplier: 0.7,
    },
  },
  {
    id: 'lavender-pop-light',
    name: 'Lilac Pop',
    subtitle: 'Soft lilac quartz with vivid berry & sky sapphire',
    mode: 'light',
    swatches: ['#f6f1fc', '#ffffff', '#c026d3', '#0284c7'],
    surfaces: {
      bgBase: '#f6f1fc',
      bgCanvasFrom: '#faf6ff',
      bgCanvasVia: '#f3ebfc',
      bgCanvasTo: '#edf4fc',
      sidebar: 'rgba(255, 255, 255, 0.95)',
      header: 'rgba(255, 255, 255, 0.93)',
      rightSidebar: 'rgba(255, 255, 255, 0.95)',
      rightCard: '#ffffff',
      rightCardSecondary: '#faf7ff',
      card: 'rgba(255, 255, 255, 0.94)',
      cardHover: '#faf5ff',
      cardActive: '#fae8ff',
      elevated: 'rgba(255, 255, 255, 0.99)',
      modal: '#ffffff',
      miniPlayer: 'rgba(255, 255, 255, 0.96)',
      miniPlayerScrim: 'rgba(246, 241, 252, 0.88)',
      mobileNav: 'rgba(255, 255, 255, 0.97)',
      inputBg: '#f1e9fb',
      subtle: 'rgba(74, 4, 78, 0.05)',
      subtleHover: 'rgba(74, 4, 78, 0.10)',
      border: 'rgba(74, 4, 78, 0.10)',
      borderStrong: 'rgba(74, 4, 78, 0.19)',
      textPrimary: '#1e1b4b',
      textSecondary: '#4c1d95',
      textMuted: '#64748b',
      heroBg: '#2e1065',
      heroScrimStart: 'rgba(46, 16, 101, 0.90)',
      heroScrimMid: 'rgba(76, 29, 149, 0.56)',
      ctaBg: '#2e1065',
      ctaText: '#ffffff',
      ctaHover: '#4c1d95',
      loaderGradient: 'radial-gradient(circle at 50% 50%, #701a75 0%, #4c1d95 55%, #1e1b4b 100%)',
    },
    accents: {
      primary: {
        50: '#fdf4ff',
        100: '#701a75',
        200: '#86198f',
        300: '#a21caf',
        400: '#c026d3',
        500: '#c026d3',
        600: '#a21caf',
        700: '#86198f',
        800: '#701a75',
        900: '#4a044e',
        950: '#4a044e',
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
      accentGlow: 'rgba(192, 38, 211, 0.28)',
      secondaryGlow: 'rgba(2, 132, 199, 0.24)',
      thumbGlow: 'rgba(192, 38, 211, 0.65)',
      scrollbarThumb: 'rgba(74, 4, 78, 0.18)',
      scrollbarHover: 'rgba(192, 38, 211, 0.45)',
      activeShadow: 'rgba(192, 38, 211, 0.25)',
    },
    particles: {
      rgb: ['192, 38, 211', '2, 132, 199', '168, 85, 247', '56, 189, 248'],
      aurora:
        'radial-gradient(circle at 14% 16%, rgba(192,38,211,0.10) 0%, transparent 45%), radial-gradient(circle at 86% 28%, rgba(2,132,199,0.09) 0%, transparent 48%), radial-gradient(circle at 50% 88%, rgba(168,85,247,0.08) 0%, transparent 46%)',
      sparkFill: '#c026d3',
      opacityMultiplier: 0.7,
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

    // Accent & Glow Tokens (plus raw RGB triples for Chrome/Android WebView compatibility without color-mix)
    const hexToRgbTuple = (hex: string, fallback: string): string => {
      const m = String(hex || '').trim().match(/^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i);
      if (!m) return fallback;
      return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
    };
    s.setProperty('--nm-accent-primary', plate.accents.primary[500]);
    s.setProperty('--nm-accent-primary-strong', plate.accents.primary[600]);
    s.setProperty('--nm-accent-primary-rgb', hexToRgbTuple(plate.accents.primary[500], '139, 92, 246'));
    s.setProperty('--nm-accent-secondary', plate.accents.secondary[400]);
    s.setProperty('--nm-accent-secondary-rgb', hexToRgbTuple(plate.accents.secondary[400], '34, 211, 238'));
    s.setProperty('--nm-accent-glow', plate.accents.accentGlow);
    s.setProperty('--nm-secondary-glow', plate.accents.secondaryGlow);
    s.setProperty('--nm-thumb-glow', plate.accents.thumbGlow);
    s.setProperty('--nm-scrollbar-thumb', plate.accents.scrollbarThumb);
    s.setProperty('--nm-scrollbar-hover', plate.accents.scrollbarHover);
    s.setProperty('--nm-active-shadow', plate.accents.activeShadow);

    if (typeof document.querySelector === 'function') {
      const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
      if (colorSchemeMeta) {
        colorSchemeMeta.setAttribute('content', plate.mode === 'light' ? 'light' : 'dark');
      }
      const themeColorMeta = document.querySelector('meta[name="theme-color"]');
      if (themeColorMeta) {
        themeColorMeta.setAttribute('content', plate.surfaces.bgBase);
      }
    }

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
