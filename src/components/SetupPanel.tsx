import type { ReactNode } from 'react';
import { BOT_STYLES } from '../engine/personality';
import { TIME_CONTROLS, sameTime } from '../game/clock';
import type { ColorChoice, GameSetup, Opponent } from '../game/types';
import { LevelPicker } from './LevelPicker';
import { Piece } from './Piece';
import { Segmented } from './Segmented';
import { Toggle } from './Settings';

const COLORS: { value: ColorChoice; label: ReactNode; name: string }[] = [
  { value: 'w', name: 'Blancs', label: <ColorLabel text="Blancs" pieces={['w']} /> },
  { value: 'random', name: 'Au hasard', label: <ColorLabel text="Hasard" pieces={['w', 'b']} /> },
  { value: 'b', name: 'Noirs', label: <ColorLabel text="Noirs" pieces={['b']} /> },
];

const OPPONENTS: { value: Opponent; label: string }[] = [
  { value: 'bot', label: 'Ordinateur' },
  { value: 'human', label: 'À deux' },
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
  const local = setup.opponent === 'human';
  const style = BOT_STYLES.find((candidate) => candidate.value === setup.style) ?? BOT_STYLES[0]!;
  return (
    <form
      className="setup"
      onSubmit={(event) => {
        event.preventDefault();
        onStart();
      }}
    >
      <div className="setup__options">
        <Segmented
          legend="Adversaire"
          hideLegend
          options={OPPONENTS}
          value={setup.opponent}
          onChange={(opponent) => onChange({ opponent })}
        />
        {local ? (
          <section className="setup__opponent">
            <h1>Partie à deux</h1>
            <p className="setup__lead">
              Sur le même écran : les blancs commencent, puis chacun joue à son tour. Le bilan de la partie reste disponible
              à la fin.
            </p>
            <Toggle checked={setup.autoFlip} onChange={(autoFlip) => onChange({ autoFlip })}>
              Tourner l’échiquier vers le joueur au trait
            </Toggle>
          </section>
        ) : (
          <>
            <section className="setup__opponent">
              <h1>Choisis ton adversaire</h1>
              <LevelPicker elo={setup.elo} onChange={(elo) => onChange({ elo })} />
            </section>
            <div className="setup__style">
              <Segmented
                legend="Style de jeu"
                options={BOT_STYLES.map(({ value, label }) => ({ value, label }))}
                value={setup.style}
                onChange={(value) => onChange({ style: value })}
              />
              <p className="setup__hint">{style.description}</p>
            </div>
            <Segmented
              legend="Ta couleur"
              options={COLORS}
              value={setup.color}
              onChange={(color) => onChange({ color })}
            />
          </>
        )}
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
