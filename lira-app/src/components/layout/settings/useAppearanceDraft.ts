import { useState } from 'react';
import { notifySaved } from '../../common/savedToastStore';
import { applyTheme, getPalette, getTheme, isThemeChange, type Theme } from '../../../utils/theme';
import type { ThemeName } from '../../../theme/palette';

// One palette per theme, so switching between Dark and Light keeps what was picked for each
const savedPalettes = (): Record<Theme, ThemeName> => ({ dark: getPalette('dark'), light: getPalette('light') });

/** The theme and palette choices of the settings dialog; both are drafts until Save is pressed. */
export function useAppearanceDraft(onClose: () => void) {
  const [theme, setTheme] = useState<Theme>(getTheme);
  const [palettes, setPalettes] = useState(savedPalettes);
  const choosePalette = (palette: ThemeName) => setPalettes(p => ({ ...p, [theme]: palette }));
  /** An unsaved choice from last time is dropped when the dialog opens again. */
  const resetAppearance = () => { setTheme(getTheme()); setPalettes(savedPalettes()); };
  const appearanceChanged = isThemeChange(theme, palettes[theme]);

  const handleSaveAppearance = () => {
    if (!appearanceChanged) { onClose(); return; }
    applyTheme(theme, palettes[theme]);
    notifySaved('Appearance saved');
    onClose();
  };

  return { theme, setTheme, palettes, choosePalette, appearanceChanged, handleSaveAppearance, resetAppearance };
}
