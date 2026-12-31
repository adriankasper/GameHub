// Colours and small parts that several models share
import {THREE} from './scene.js'

export const TYRE = 0x232424
export const DARK = 0x2c302f
export const STEEL = 0x5b6261
export const GLASS = 0x22343d
export const LIGHT = 0xfff2c0
export const OLIVE = 0x5a6644
export const CANVAS = 0x7b8058
export const WOOD = 0x9a7740
export const YELLOW = 0xe6b72e
export const CONCRETE = 0xa3a398
export const PALE = 0xbcbcb0
const SKIN = 0xc99a74
const SAND = [0xc9b483, 0xb39d6c]

// The team's paint, lighter or darker
export const dye = (colour, f) => new THREE.Color(colour).multiplyScalar(f)

// Sitting or standing behind something, so without legs
export function soldier(kit, x, y, z, turn = 0) {
	if (kit.empty) {
		return
	}
	kit.at(x, y, z, turn, () => {
		kit.taper(OLIVE, 0.42, 0.26, 0.46, 0.28, 0.44, 0, 0, 0)
		kit.ball(SKIN, 0.13, 0, 0.55, 0.02)
		kit.ball(0x4a5538, 0.18, 0, 0.6, 0, 0.8)
		for (const side of [-1, 1]) {
			kit.beam(OLIVE, 0.07, [side * 0.25, 0.4, 0], [side * 0.16, 0.24, 0.32])
		}
	})
}

// The barrel slides back when it fires. n: which of several
export function barrel(rig, key, parent, draw, [x, y, z], muzzle, reach, n = 0) {
	const pipe = rig.solid(key, draw, x, y, z, parent)
	const end = new THREE.Object3D()
	end.position.z = muzzle
	pipe.add(end)
	rig.muzzles.push(end)
	rig.move(({kicks}) => pipe.position.z = z - (kicks[n] ?? 0) * reach)
	return pipe
}

const bulbs = new Map()

// Something that shines by itself: lamps, sparks
export function glow(rig, hex, r, x, y, z, parent) {
	if (!bulbs.has(hex)) {
		bulbs.set(hex, new THREE.MeshBasicMaterial({color: hex}))
	}
	const bulb = rig.solid(`glow${r}`, kit => kit.ball(0xffffff, r, 0, 0, 0), x, y, z, parent)
	if (bulb.isMesh) {
		bulb.material = bulbs.get(hex)
		bulb.castShadow = false
	}
	return bulb
}

export function blink(rig, spots) {
	for (const [x, y, z, hex] of spots) {
		const bulb = glow(rig, hex, 0.13, x, y, z)
		rig.move(({time}) => bulb.visible = time % 1.2 < 0.7)
	}
}

// Rows of sandbags along a curve. Every second row is shifted like bricks
export function sandbags(kit, x, z, r, middle, bags, rows, y = 0) {
	const bag = new THREE.CapsuleGeometry(0.25, 0.46, 2, 7).rotateX(Math.PI / 2).scale(1.15, 0.8, 1)
	const step = 0.84 / r
	for (let row = 0; row < rows; row++) {
		for (let i = 0; i < bags - row; i++) {
			const angle = middle + (i - (bags - row - 1) / 2) * step
			kit.add(bag, SAND[(i + row) % 2], x + Math.cos(angle) * (r - row * 0.05), y + 0.2 + row * 0.34, z + Math.sin(angle) * (r - row * 0.05), -angle)
		}
	}
	bag.dispose()
}

export function crate(kit, hex, w, h, d, x, y, z, turn = 0) {
	kit.at(x, y, z, turn, () => {
		kit.box(hex, w, h, d, 0, 0, 0)
		kit.box(0x3c4430, w + 0.06, 0.08, d + 0.06, 0, h * 0.74, 0)
		for (const side of [-0.3, 0.3]) {
			kit.box(0x2e3327, 0.09, h + 0.03, d + 0.05, side * w, 0, 0)
		}
	})
}

export function drum(kit, hex, x, y, z) {
	kit.tube(hex, 0.3, 0.3, 0.85, x, y, z)
	for (const h of [0.02, 0.4, 0.8]) {
		kit.tube(DARK, 0.32, 0.32, 0.05, x, y + h, z)
	}
}

// A dish that can be seen from both sides. It opens upwards until it is tilted
export function dish(kit, hex, r, x, y, z, turn, tilt) {
	const curve = [0, 0.25, 0.5, 0.75, 1]
	const back = curve.map(k => new THREE.Vector2(k * r, k * k * r * 0.32))
	const front = curve.map(k => new THREE.Vector2(k * r * 0.96, 0.04 * r + k * k * r * 0.3)).reverse()
	const g = new THREE.LatheGeometry([...back, ...front], 18)
	kit.add(g, hex, x, y, z, turn, tilt)
	g.dispose()
}

const WAVES = 12

// A flag in the wind, as a few shapes shown in turn
export function waving(rig, w, h, x, y, z) {
	const lay = n => kit => {
		const cloth = new THREE.BoxGeometry(w, h, 0.05, 9, 1, 1).translate(w / 2, 0, 0)
		const {position} = cloth.attributes
		for (let i = 0; i < position.count; i++) {
			const at = position.getX(i)
			position.setZ(i, position.getZ(i) + Math.sin(at * 2.4 - n / WAVES * Math.PI * 2) * 0.13 * at)
		}
		cloth.computeVertexNormals()
		kit.add(cloth, rig.colour, 0, 0, 0)
		cloth.dispose()
	}
	const waves = Array.from({length: WAVES}, (_, n) => rig.shape(`flag${n}`, lay(n)))
	const flag = rig.solid('flag0', lay(0), x, y, z)
	rig.move(({time}) => flag.geometry = waves[Math.floor(time * 0.9 % 1 * WAVES)])
}

// A window with a frame and a hood. turn: which way it faces
export function pane(kit, w, h, x, y, z, turn) {
	kit.at(x, y, z, turn, () => {
		kit.box(DARK, w + 0.16, h + 0.16, 0.06, 0, -0.08, 0)
		kit.box(GLASS, w, h, 0.08, 0, 0, 0.02)
		kit.box(PALE, w + 0.3, 0.1, 0.3, 0, h + 0.1, 0.1)
	})
}

// Diagonal warning stripes on a flat board
export function stripes(kit, w, h, x, y, z) {
	kit.box(YELLOW, w, h, 0.05, x, y, z)
	const count = Math.round(w / 0.4)
	for (let i = 0; i < count; i++) {
		kit.box(DARK, 0.17, h * 0.98, 0.06, x + ((i + 0.5) / count - 0.5) * w * 0.94, y + 0.01 * h, z, 0, 0, 0.3)
	}
}

// Four legs with bars across, getting thinner towards the top
export function lattice(kit, hex, x, y, z, bottom, top, h, parts) {
	const at = (corner, k) => {
		const r = bottom + (top - bottom) * k
		return [x + (corner % 3 ? r : -r), y + h * k, z + (corner < 2 ? -r : r)]
	}
	for (let c = 0; c < 4; c++) {
		kit.beam(hex, 0.07, at(c, 0), at(c, 1))
		for (let i = 0; i < parts; i++) {
			const next = (c + 1) % 4
			kit.beam(hex, 0.035, at(c, i / parts), at(next, (i + 1) / parts))
			kit.beam(hex, 0.035, at(next, i / parts), at(c, (i + 1) / parts))
			kit.beam(hex, 0.035, at(c, (i + 1) / parts), at(next, (i + 1) / parts))
		}
	}
}
