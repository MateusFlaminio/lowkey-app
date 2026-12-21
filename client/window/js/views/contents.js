export function setup(container, navigate) {
	const packForm = container.querySelector('.pack-form')

	packForm.addEventListener('submit', event => {
		event.preventDefault()

		const pack = packForm.elements.pack.value.trim()
		if (!pack) return

		navigate(`/exercise?${new URLSearchParams({ pack })}`)
	})
}
