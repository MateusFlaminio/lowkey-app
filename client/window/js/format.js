export const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV']

// 84000 -> "1:24"
export function formatTime(ms) {
	const seconds = Math.floor(ms / 1000)

	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
