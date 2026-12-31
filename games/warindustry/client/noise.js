// Cloudy noise from 0 to 1 that repeats without a seam. cells: how many bumps fit across, from large to small
export function tileNoise(w, h, cells, seed) {
	const data = new Float32Array(w * h)
	const hash = (x, y, n) => ((Math.sin(x * 127.1 + y * 311.7 + n * 74.7 + seed * 19.3) * 43758.5453) % 1 + 1) % 1
	const ease = t => t * t * (3 - 2 * t)
	let weight = 1
	let total = 0
	cells.forEach((across, n) => {
		const down = Math.max(1, Math.round(across * (w > 1 ? h / w : 1)))
		for (let y = 0; y < h; y++) {
			const gy = y / h * down
			const y0 = Math.floor(gy)
			const v = ease(gy - y0)
			for (let x = 0; x < w; x++) {
				const gx = x / w * across
				const x0 = Math.floor(gx)
				const u = ease(gx - x0)
				const at = (cx, cy) => hash(cx % across, cy % down, n)
				data[y * w + x] += weight * ((at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v)
			}
		}
		total += weight
		weight *= 0.6
	})
	return data.map(v => v / total)
}
