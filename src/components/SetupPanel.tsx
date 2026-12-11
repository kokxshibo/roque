import type { ReactNode } from 'react';
import { TIME_CONTROLS, sameTime } from '../game/clock';
import type { ColorChoice, GameSetup } from '../game/types';
import { LevelPicker } from './LevelPicker';
import { Piece } from './Piece';
import { Segmented } from './Segmented';

const COLORS: { value: ColorChoice; label: ReactNode; name: string }[] = [
  { value: 'w', name: 'Blancs', label: <ColorLabel text="Blancs" pieces={['w']} /> },
  { value: 'random', name: 'Au hasard', label: <ColorLabel text="Hasard" pieces={['w', 'b']} /> },
  { value: 'b', name: 'Noirs', label: <ColorLabel text="Noirs" pieces={['b']} /> },
];

function ColorLabel({ text, pieces }: { text: string; pieces: ('w' | 'b')[] }) {
  return (
    <span className="color-choice">
      <span className="color-choice__kings">
        {pieces.map((color) => (
          <i key={color} data-king={color}>
            <Piece type="k" color={color} />
          </i>
        ))}
      </span>
      {text}
    </span>
  );
}

interface SetupPanelProps {
  setup: GameSetup;
  onChange: (changes: Partial<GameSetup>) => void;
  onStart: () => void;
}

export function SetupPanel({ setup, onChange, onStart }: SetupPanelProps) {
  return (
    <form
      className="setup"
      onSubmit={(event) => {
        event.preventDefault();
        onStart();
      }}
    >
      <div className="setup__options">
        <section className="setup__opponent">
          <h1>Choisis ton adversaire</h1>
          <LevelPicker elo={setup.elo} onChange={(elo) => onChange({ elo })} />
        </section>
        <Segmented
          legend="Ta couleur"
          options={COLORS}
          value={setup.color}
          onChange={(color) => onChange({ color })}
        />
        <Segmented
          legend="Cadence"
          options={TIME_CONTROLS.map(({ label, hint, time }) => ({ value: time, label, name: `${label}, ${hint}` }))}
          value={setup.time}
          isSame={sameTime}
          onChange={(time) => onChange({ time })}
        />
      </div>
      <button type="submit" className="button button--primary setup__start">
        Jouer
      </button>
    </form>
  );
}
