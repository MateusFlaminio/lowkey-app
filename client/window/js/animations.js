export function replay(element, className) {
	if (!element) return

	element.classList.remove(className)
	void element.offsetWidth
	element.classList.add(className)
}

export function typeIn(element, durationMs) {
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
		acceptNode: node => node.parentElement.closest('.stamp') || !node.textContent.trim()
			? NodeFilter.FILTER_REJECT
			: NodeFilter.FILTER_ACCEPT
	})

	const textNodes = []
	while (walker.nextNode()) textNodes.push(walker.currentNode)

	let index = 0
	for (const node of textNodes) {
		node.replaceWith(...[...node.textContent].map(char => {
			const span = document.createElement('span')
			span.className = 'ch'
			span.textContent = char
			span.style.setProperty('--i', index++)
			return span
		}))
	}

	element.style.setProperty('--step', `${durationMs / Math.max(index, 1)}ms`)
	element.style.setProperty('--type-duration', `${durationMs}ms`)
	element.classList.add('typing')
}
