import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  COLOR_PLATES,
  COLOR_PLATE_EVENT,
  COLOR_PLATE_STORAGE_KEY,
  DEFAULT_COLOR_PLATE_ID,
  applyColorPlate,
  getColorPlateById,
  getStoredColorPlateId,
} from '../services/theme/colorPlates';

describe('Color Plates Registry & Theme Applier', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('provides distinct dark and light color plates with complete surface and accent definitions', () => {
    expect(COLOR_PLATES.length).toBeGreaterThanOrEqual(20);

    const ids = new Set(COLOR_PLATES.map((p) => p.id));
    expect(ids.size).toBe(COLOR_PLATES.length);

    const darkPlates = COLOR_PLATES.filter((p) => p.mode === 'dark');
    const lightPlates = COLOR_PLATES.filter((p) => p.mode === 'light');
    expect(darkPlates.length).toBeGreaterThanOrEqual(16);
    expect(lightPlates.length).toBeGreaterThanOrEqual(4);

    for (const plate of COLOR_PLATES) {
      expect(plate.swatches).toHaveLength(4);
      expect(plate.particles.rgb).toHaveLength(4);
      expect(plate.surfaces.bgBase).toBeTruthy();
      expect(plate.surfaces.sidebar).toBeTruthy();
      expect(plate.surfaces.miniPlayer).toBeTruthy();
      expect(plate.accents.primary[500]).toMatch(/^#[0-9a-f]{6}$/i);
      expect(plate.accents.secondary[400]).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('falls back to default Midnight Violet for missing or unknown plate IDs', () => {
    expect(getColorPlateById(undefined).id).toBe(DEFAULT_COLOR_PLATE_ID);
    expect(getColorPlateById('nonexistent-plate').id).toBe(DEFAULT_COLOR_PLATE_ID);
    expect(getColorPlateById('emerald-pulse').id).toBe('emerald-pulse');
    expect(getColorPlateById('arctic-daylight').mode).toBe('light');
  });

  it('applies CSS variables, root theme attributes, persistence, and theme change event', () => {
    const props = new Map<string, string>();
    const attrs = new Map<string, string>();
    const classSet = new Set<string>(['dark']);
    const storageMap = new Map<string, string>();
    const dispatchSpy = vi.fn();

    vi.stubGlobal('document', {
      documentElement: {
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        style: {
          colorScheme: '',
          setProperty: (k: string, v: string) => props.set(k, v),
          removeProperty: (k: string) => props.delete(k),
        },
        classList: {
          add: (c: string) => classSet.add(c),
          remove: (c: string) => classSet.delete(c),
        },
      },
    });

    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => storageMap.set(k, v),
      },
      dispatchEvent: dispatchSpy,
    });

    vi.stubGlobal(
      'CustomEvent',
      class {
        type: string;
        detail: unknown;
        constructor(type: string, init?: { detail?: unknown }) {
          this.type = type;
          this.detail = init?.detail;
        }
      }
    );

    const lightPlate = applyColorPlate('arctic-daylight');
    expect(lightPlate.id).toBe('arctic-daylight');
    expect(attrs.get('data-theme-plate')).toBe('arctic-daylight');
    expect(attrs.get('data-theme-mode')).toBe('light');
    expect(classSet.has('dark')).toBe(false);
    expect(storageMap.get(COLOR_PLATE_STORAGE_KEY)).toBe('arctic-daylight');
    expect(getStoredColorPlateId()).toBe('arctic-daylight');
    expect(props.get('--nm-bg-base')).toBe('#f1f5f9');
    expect(props.get('--color-violet-500')).toBe(lightPlate.accents.primary[500]);
    expect(props.get('--color-cyan-400')).toBe(lightPlate.accents.secondary[400]);
    expect(props.get('--color-neutral-100')).toBe('#0f172a');
    expect(dispatchSpy).toHaveBeenCalledTimes(1);
    expect(dispatchSpy.mock.calls[0][0].type).toBe(COLOR_PLATE_EVENT);

    // Switching back to a dark plate clears light-mode neutral overrides cleanly
    const darkPlate = applyColorPlate('crimson-velvet');
    expect(attrs.get('data-theme-mode')).toBe('dark');
    expect(classSet.has('dark')).toBe(true);
    expect(props.has('--color-neutral-100')).toBe(false);
    expect(props.get('--color-violet-500')).toBe(darkPlate.accents.primary[500]);
  });
});
