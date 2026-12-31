import {MAP} from '../data.js'
import {CELLS, DEPTH, WIDTH} from '../sim/grid.js'
import {facing} from './scene.js'

const COLOURS = ['#2b2f28', '#87995a', '#4b6636', '#c4b083', '#3f7f9f']

export function createMinimap(canvas, side, fogCanvas, onPick) {
	canvas.width = WIDTH
	canvas.height = DEPTH
	const c = canvas.getContext('2d')
	const land = document.createElement('canvas')
	land.width = MAP.cols
	land.height = MAP.rows
	const l = land.getContext('2d')
	const f = facing(side)
	// Spectators see the first player in blue
	const home = Math.max(0, side)
	// Marks keep their size on the page whatever the map size
	const k = WIDTH / 264

	const pick = e => {
		const box = canvas.getBoundingClientRect()
		onPick(((e.clientX - box.left) / box.width - 0.5) * WIDTH * f, ((e.clientY - box.top) / box.height - 0.5) * DEPTH * f, e)
	}
	canvas.addEventListener('pointerdown', pick)
	canvas.addEventListener('pointermove', e => {
		if (e.buttons & 1) {
			pick(e)
		}
	})
	canvas.addEventListener('contextmenu', e => e.preventDefault())

	return {
		setTerrain(known) {
			for (let i = 0; i < CELLS; i++) {
				l.fillStyle = COLOURS[known[i]]
				l.fillRect(i % MAP.cols, Math.floor(i / MAP.cols), 1, 1)
			}
		},
		draw(view, look, alert) {
			c.save()
			c.translate(WIDTH / 2, DEPTH / 2)
			c.scale(f, f)
			c.imageSmoothingEnabled = false
			c.drawImage(land, -WIDTH / 2, -DEPTH / 2, WIDTH, DEPTH)
			c.drawImage(fogCanvas, -WIDTH / 2, -DEPTH / 2, WIDTH, DEPTH)
			const dot = (x, z, pixels, colour) => {
				const size = pixels * k
				c.fillStyle = colour
				c.fillRect(x - size / 2, z - size / 2, size, size)
			}
			for (const s of view.sites) {
				dot(s.x, s.z, 8, '#111')
				dot(s.x, s.z, 6, s.side === 'mine' ? '#5b9cf5' : s.side === 'enemy' ? '#ff6b5e' : s.side === 'guard' ? '#e6dbbd' : s.seen ? '#fff' : '#9aa294')
				if (s.side === 'guard') {
					dot(s.x, s.z, 3, '#111')
					// Closed as long as it can't be damaged
					if (s.safe > 0) {
						c.strokeStyle = '#e6dbbd'
						c.lineWidth = 1.5 * k
						c.beginPath()
						c.arc(s.x, s.z, 8 * k, 0, 6.3)
						c.stroke()
					}
				}
			}
			for (const h of view.hqs) {
				dot(h.x, h.z, 14, '#111')
				dot(h.x, h.z, 11, h.owner === home ? '#5b9cf5' : '#ff6b5e')
			}
			for (const w of view.wrecks.filter(w => w.left !== undefined)) {
				dot(w.x, w.z, 3, '#d9b36b')
			}
			for (const u of view.units) {
				dot(u.x, u.z, 4, u.owner === home ? '#a9d0ff' : '#ff4a3a')
			}
			if (alert) {
				c.strokeStyle = '#ffd94a'
				c.lineWidth = 2 * k
				c.beginPath()
				c.arc(alert.x, alert.z, (5 + performance.now() / 60 % 10) * k, 0, 6.3)
				c.stroke()
			}
			c.strokeStyle = '#ffffffb0'
			c.lineWidth = k
			const h = look.distance * 0.8
			const w = h * innerWidth / innerHeight
			c.strokeRect(look.x - w / 2, look.z - h / 2, w, h)
			c.restore()
		}
	}
}
