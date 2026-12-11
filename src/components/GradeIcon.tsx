import { ArrowRight, BookOpen, Check, Star, ThumbsUp, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { GRADE_LABELS } from '../review/explain';
import type { Grade } from '../review/types';
import './GradeIcon.css';

const GLYPHS: Record<Grade, ReactNode> = {
  brilliant: '!!',
  great: '!',
  best: <Star strokeWidth={0} fill="currentColor" />,
  excellent: <ThumbsUp strokeWidth={2.6} />,
  good: <Check strokeWidth={3.4} />,
  book: <BookOpen strokeWidth={2.6} />,
  forced: <ArrowRight strokeWidth={3} />,
  inaccuracy: '?!',
  mistake: '?',
  miss: <X strokeWidth={3.4} />,
  blunder: '??',
};

/** Pastille d'une note : couleur, symbole et nom accessible ne vont jamais l'un sans l'autre. */
export function GradeIcon({ grade, size = 20, label = true }: { grade: Grade; size?: number; label?: boolean }) {
  return (
    <span
      className="grade-icon"
      data-grade={grade}
      style={{ width: size, height: size, fontSize: size * 0.5 }}
      role={label ? 'img' : undefined}
      aria-label={label ? GRADE_LABELS[grade].name : undefined}
      aria-hidden={label ? undefined : true}
    >
      {GLYPHS[grade]}
    </span>
  );
}
