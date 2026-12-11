import { Settings as SettingsIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { Appearance, BoardTheme, Preferences } from '../game/storage';
import { Segmented } from './Segmented';
import './Settings.css';

const BOARD_THEMES: { value: BoardTheme; name: string }[] = [
  { value: 'petrole', name: 'Pétrole' },
  { value: 'tournoi', name: 'Tournoi' },
  { value: 'noyer', name: 'Noyer' },
  { value: 'ardoise', name: 'Ardoise' },
];

const APPEARANCES: { value: Appearance; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'light', label: 'Clair' },
  { value: 'dark', label: 'Sombre' },
];

interface SettingsProps {
  preferences: Preferences;
  onChange: (changes: Partial<Preferences>) => void;
}

export function Settings({ preferences, onChange }: SettingsProps) {
  const id = useId();
  return (
    <>
      <button type="button" className="icon-button" popoverTarget={id} aria-label="Réglages" title="Réglages">
        <SettingsIcon size={21} />
      </button>
      <div id={id} popover="auto" className="settings" aria-label="Réglages">
        <Toggle checked={preferences.sound} onChange={(sound) => onChange({ sound })}>
          Sons
        </Toggle>
        <Toggle checked={preferences.legalMoves} onChange={(legalMoves) => onChange({ legalMoves })}>
          Montrer les coups possibles
        </Toggle>
        <Toggle checked={preferences.evalBar} onChange={(evalBar) => onChange({ evalBar })}>
          Barre d’évaluation
        </Toggle>
        <Segmented
          legend="Échiquier"
          options={BOARD_THEMES.map(({ value, name }) => ({
            value,
            name,
            label: <span className="swatch" data-board={value} title={name} />,
          }))}
          value={preferences.boardTheme}
          onChange={(boardTheme) => onChange({ boardTheme })}
        />
        <Segmented
          legend="Apparence"
          options={APPEARANCES}
          value={preferences.appearance}
          onChange={(appearance) => onChange({ appearance })}
        />
      </div>
    </>
  );
}

function Toggle({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="toggle">
      {children}
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}
