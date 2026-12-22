// Paper styles for text-only posts. The names match CARD_STYLES in src/buzz.js.
export const CARD_STYLES = ['paper', 'sky', 'rose', 'mint', 'lilac', 'peach', 'memo', 'night'];

/** The class for a post's quote card; posts without a chosen style get a stable one from their id. */
export const cardClass = (it) => `tc-${CARD_STYLES.includes(it.cardStyle) ? it.cardStyle : CARD_STYLES[(Number(it.id) || 0) % 6]}`;
