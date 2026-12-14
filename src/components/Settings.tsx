import { Settings as SettingsIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { BOARD_THEMES, PIECE_SETS, type Appearance, type Preferences } from '../game/storage';
import { Piece } from './Piece';
import { Segmented } from './Segmented';
import './Settings.css';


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
        <Toggle checked={preferences.reactions} onChange={(reactions) => onChange({ reactions })}>
          Réactions des bots
        </Toggle>
        <Toggle checked={preferences.legalMoves} onChange={(legalMoves) => onChange({ legalMoves })}>
          Montrer les coups possibles
        </Toggle>
        <Toggle checked={preferences.evalBar} onChange={(evalBar) => onChange({ evalBar })}>
          Barre d’évaluation
        </Toggle>
        <fieldset className="picker">
          <legend>Échiquier</legend>
          <div className="picker__grid">
            {BOARD_THEMES.map(({ value, name }) => (
              <label key={value} className="picker__option" title={name}>
                <input
                  type="radio"
                  name="board-theme"
                  checked={preferences.boardTheme === value}
                  onChange={() => onChange({ boardTheme: value })}
                />
                <span className="swatch" data-board={value} />
                <span className="picker__name">{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="picker">
          <legend>Pièces</legend>
          <div className="picker__grid">
            {PIECE_SETS.map(({ value, name }) => (
              <label key={value} className="picker__option" title={name}>
                <input
                  type="radio"
                  name="piece-set"
                  checked={preferences.pieceSet === value}
                  onChange={() => onChange({ pieceSet: value })}
                />
                <span className="picker__piece">
                  <Piece type="n" color="w" set={value} />
                </span>
                <span className="picker__name">{name}</span>
              </label>
            ))}
          </div>
        </fieldset>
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

export function Toggle({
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
