import { Inject, Injectable } from '@nestjs/common';
import { SCORE_COMPONENTS } from '../common/tokens';
import { ScoreComponent, ScoreInput } from '../domain/ports';
import { textSimilarity } from './text-similarity';

/** Шаблон Strategy и принцип OCP: каждая составляющая Kmatch (BR-6) — отдельная стратегия. Новую добавляют без правки MatchScorer. */
export class SpatialScore implements ScoreComponent {
  constructor(readonly weight: number) {}
  score({ distanceKm, radiusKm }: ScoreInput): number { return Math.max(0, 1 - distanceKm / radiusKm); }
}
export class TemporalScore implements ScoreComponent {
  constructor(readonly weight: number, private readonly alphaPerHour: number) {}
  score({ deltaHours }: ScoreInput): number { return Math.exp(-this.alphaPerHour * Math.abs(deltaHours)); }
}
export class TextScore implements ScoreComponent {
  constructor(readonly weight: number) {}
  score({ source, candidate }: ScoreInput): number { return textSimilarity(source.specialMarks ?? '', candidate.specialMarks ?? ''); }
}

/** Kmatch = Σ wᵢ · scoreᵢ. Принцип LSP: любые реализации ScoreComponent взаимозаменяемы. */
@Injectable()
export class MatchScorer {
  constructor(@Inject(SCORE_COMPONENTS) private readonly components: ScoreComponent[]) {}
  score(input: ScoreInput): number { return this.components.reduce((sum, c) => sum + c.weight * c.score(input), 0); }
}
