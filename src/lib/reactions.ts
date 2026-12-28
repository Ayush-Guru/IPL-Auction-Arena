export const REACTIONS = ['Applause', 'Fire', 'Surprise', 'Respect'] as const;
export type ReactionKind = typeof REACTIONS[number];
export interface RoomReaction { team: number; kind: ReactionKind; at: number; }
export const REACTION_ICONS: Record<ReactionKind, string> = {
  Applause: '👏', Fire: '🔥', Surprise: '😮', Respect: '🤝',
};
export function isReaction(value: unknown): value is ReactionKind {
  return typeof value === 'string' && (REACTIONS as readonly string[]).includes(value);
}
