import { useState, useEffect, useCallback, useRef } from 'react';
import {
  PlayerCustomizationSettings,
  loadPlayerCustomization,
  savePlayerCustomization,
  applyCustomizationToDom,
  computePerformanceProfileSettings,
  PerformanceProfileId,
} from '../services/player/playerCustomization';
import {
  VisualizerConfig,
  loadVisualizerConfig,
  saveVisualizerConfig,
} from '../services/player/visualizerConfig';

export function usePlayerCustomization() {
  const [customization, setCustomization] = useState<PlayerCustomizationSettings>(() =>
    loadPlayerCustomization()
  );
  const [visualizerConfig, setVisualizerConfig] = useState<VisualizerConfig>(() =>
    loadVisualizerConfig()
  );

  const customizationRef = useRef<PlayerCustomizationSettings>(customization);
  customizationRef.current = customization;

  const visualizerConfigRef = useRef<VisualizerConfig>(visualizerConfig);
  visualizerConfigRef.current = visualizerConfig;

  useEffect(() => {
    applyCustomizationToDom(customization);
  }, [customization]);

  useEffect(() => {
    const onCustom = (e?: Event) => {
      const detail = (e as CustomEvent<PlayerCustomizationSettings>)?.detail;
      if (detail && detail === customizationRef.current) return;
      const next = detail || loadPlayerCustomization();
      customizationRef.current = next;
      setCustomization(next);
    };
    const onVis = (e?: Event) => {
      const detail = (e as CustomEvent<VisualizerConfig>)?.detail;
      if (detail && detail === visualizerConfigRef.current) return;
      const next = detail || loadVisualizerConfig();
      visualizerConfigRef.current = next;
      setVisualizerConfig(next);
    };
    window.addEventListener('novamusic:customization-changed', onCustom);
    window.addEventListener('novamusic:visualizer-changed', onVis);
    return () => {
      window.removeEventListener('novamusic:customization-changed', onCustom);
      window.removeEventListener('novamusic:visualizer-changed', onVis);
    };
  }, []);

  const updateCustomization = useCallback((patch: Partial<PlayerCustomizationSettings>) => {
    const next: PlayerCustomizationSettings = {
      ...customizationRef.current,
      ...patch,
    };
    customizationRef.current = next;
    setCustomization(next);
    queueMicrotask(() => {
      savePlayerCustomization(next);
    });
  }, []);

  const setPerformanceProfile = useCallback(
    (profileId: PerformanceProfileId) => {
      if (profileId === 'custom') {
        updateCustomization({ performanceProfile: 'custom' });
        return;
      }
      const next = computePerformanceProfileSettings(customizationRef.current, profileId);
      customizationRef.current = next;
      setCustomization(next);
      queueMicrotask(() => {
        savePlayerCustomization(next);
      });
    },
    [updateCustomization]
  );

  const updateVisualizerConfig = useCallback((patch: Partial<VisualizerConfig>) => {
    const next: VisualizerConfig = {
      ...visualizerConfigRef.current,
      ...patch,
    };
    visualizerConfigRef.current = next;
    setVisualizerConfig(next);
    queueMicrotask(() => {
      saveVisualizerConfig(next);
    });
  }, []);

  return {
    customization,
    updateCustomization,
    setPerformanceProfile,
    visualizerConfig,
    updateVisualizerConfig,
  };
}
