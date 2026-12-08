import { useEffect, useState } from 'react';
import { loadSettings, onSettingsChanged, parseSettings, saveSettings, type Settings } from '../core/settings';

/** Current settings (null while loading) and a saver. */
export function useSettings(): [Settings | null, (patch: Partial<Settings>) => Promise<void>] {
  const [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    let alive = true;
    void loadSettings().then((s) => alive && setSettings(s));
    const off = onSettingsChanged((s) => alive && setSettings(s));
    return () => {
      alive = false;
      off();
    };
  }, []);
  return [
    settings,
    async (patch) => {
      // Show the change at once (controlled inputs would otherwise snap back
      // until storage answers), then settle on what was actually stored.
      setSettings((s) => (s ? parseSettings({ ...s, ...patch }) : s));
      setSettings(await saveSettings(patch));
    },
  ];
}
