'use client';

// The theme switch of the sidebar footer (requirement 134): one icon button that says what it
// will do, the moon in light mode and the sun in dark mode. It reads and writes the theme through
// useTheme(); the provider stamps the attribute and persists it.

import { IconButton } from '@/shared/components/ui/IconButton';
import { useTheme } from '../../context/ThemeProvider';

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <IconButton
      icon={isDark ? 'sun' : 'moon'}
      label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      tone="sidebar"
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
    />
  );
}
