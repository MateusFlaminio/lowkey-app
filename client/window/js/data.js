// dummy texts for testing the typing test
export const texts = [
	'The quick brown fox jumps over the lazy dog. Pack my box with five dozen liquor jugs.',
	'A typewriter is a mechanical machine for typing characters. Each key press strikes a type element against an inked ribbon.',
	'Practice makes progress. Keep your eyes on the text, your fingers on the home row, and let the rhythm come naturally.',
	'Coffee in one hand, a fresh sheet of paper in the machine, and the whole afternoon ahead to write something worth reading.'
]

export function getRandomText() {
	return texts[Math.floor(Math.random() * texts.length)]
}
