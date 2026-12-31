// What the vehicles look like and how their parts move. All face +z.
// rig: see createRig in models.js. The state its moves get is described there too
import {THREE} from './scene.js'
import {CANVAS, DARK, GLASS, LIGHT, OLIVE, STEEL, TYRE, WOOD, barrel, blink, dye, soldier} from './pieces.js'

const RED = 0xc2392b

function wheel(kit, r, width, x = 0) {
	kit.rod(TYRE, r, r, width, x, 0, 0, 'x', 14)
	kit.rod(STEEL, r * 0.58, r * 0.58, width + 0.03, x, 0, 0, 'x', 10)
	kit.rod(DARK, r * 0.2, r * 0.2, width + 0.08, x, 0, 0, 'x', 6)
	// Tread and spokes, or nobody would see it turn
	for (let i = 0; i < 9; i++) {
		const a = i / 9 * Math.PI * 2
		kit.box(0x191a1a, width * 0.96, 0.05, r * 0.3, x, Math.cos(a) * r - 0.025, Math.sin(a) * r, 0, a)
	}
	for (const a of [0, Math.PI / 3, Math.PI * 2 / 3]) {
		kit.box(DARK, width + 0.05, r, 0.06, x, -r / 2, 0)
		kit.box(DARK, width + 0.05, 0.05, r, x, -0.025, 0, 0, a)
	}
}

// Two wheels on one axle that roll, or steer as well
function axle(rig, z, x, r, width, steers) {
	if (!steers) {
		const both = rig.solid('axle', kit => {
			wheel(kit, r, width, -x)
			wheel(kit, r, width, x)
		}, 0, r, z)
		rig.move(({roll}) => both.rotation.x = roll / r)
		return
	}
	for (const side of [-1, 1]) {
		const one = rig.solid('wheel', kit => wheel(kit, r, width), side * x, r, z)
		one.rotation.order = 'YXZ'
		rig.move(({roll, steer}) => one.rotation.set(roll / r, steer * 0.5, 0))
	}
}

const FRAMES = 4

// The links around both sides. A few positions are kept as shapes and shown in turn
function tracks(rig, x, width, length, r, links) {
	const straight = length - 2 * r
	const around = 2 * straight + 2 * Math.PI * r
	const pitch = around / links
	const lay = shift => kit => {
		kit.muddy(0.7)
		for (let i = 0; i < links; i++) {
			let s = (i + shift) * pitch
			let [y, z, tilt] = [0, 0, 0]
			if (s < straight) {
				[y, z] = [2 * r, s - straight / 2]
			} else if ((s -= straight) < Math.PI * r) {
				tilt = s / r;
				[y, z] = [r + r * Math.cos(tilt), straight / 2 + r * Math.sin(tilt)]
			} else if ((s -= Math.PI * r) < straight) {
				tilt = Math.PI;
				[y, z] = [0, straight / 2 - s]
			} else {
				tilt = Math.PI + (s - straight) / r;
				[y, z] = [r + r * Math.cos(tilt), -straight / 2 + r * Math.sin(tilt)]
			}
			kit.box(0x2e3130, width, 0.08, pitch * 0.82, 0, y - 0.04, z, 0, tilt)
			kit.box(0x494e4c, width * 0.9, 0.05, 0.07, 0, y - 0.025 + Math.cos(tilt) * 0.05, z + Math.sin(tilt) * 0.05, 0, tilt)
		}
	}
	const frames = Array.from({length: FRAMES}, (_, i) => rig.shape(`track${i}`, lay(i / FRAMES)))
	for (const side of [-1, 1]) {
		const track = rig.solid('track0', lay(0), side * x, 0.05, 0)
		if (track.isMesh) {
			rig.move(({left, right}) => {
				const at = (side < 0 ? right : left) / pitch
				track.geometry = frames[Math.floor((at - Math.floor(at)) * FRAMES)]
			})
		}
	}
	// What the links run around
	return kit => {
		for (const side of [-1, 1]) {
			kit.box(0x1d1f1f, width * 0.7, 2 * r - 0.16, straight, side * x, 0.13, 0)
			for (const z of [-straight / 2, straight / 2]) {
				kit.rod(STEEL, r * 0.8, r * 0.8, width * 0.85, side * x, r + 0.05, z, 'x', 12)
			}
			for (let i = 1; i < 5; i++) {
				kit.rod(STEEL, r * 0.62, r * 0.62, width * 0.9, side * x, r * 0.66 + 0.08, straight * (i / 5 - 0.5), 'x', 10)
			}
		}
	}
}

const propeller = (hex, r, blades) => kit => {
	kit.rod(STEEL, 0.05, r * 0.14, 0.34, 0, 0, 0.1, 'z', 8)
	for (let i = 0; i < blades; i++) {
		kit.box(hex, r * 0.17, r * 2, 0.04, 0, -r, 0, 0, 0, i / blades * Math.PI)
	}
}

// White ring with a dot, on top of the wings
function roundel(kit, x, y, z, r) {
	kit.tube(0xf0eee2, r, r, 0.02, x, y, z)
	kit.tube(DARK, r * 0.62, r * 0.62, 0.02, x, y + 0.012, z)
	kit.tube(0xf0eee2, r * 0.3, r * 0.3, 0.02, x, y + 0.024, z)
}

export const VEHICLE_MODELS = {
	jeep(rig) {
		const {colour} = rig
		rig.solid('body', kit => {
			kit.muddy(0.95)
			kit.box(DARK, 1.15, 0.22, 2.9, 0, 0.42, 0)
			kit.step()
			// Bonnet, tub and wings over the wheels
			kit.taper(colour, 1.42, 1.15, 1.25, 1.05, 0.42, 0, 0.62, 0.98, -0.03)
			kit.box(colour, 1.5, 0.2, 1.85, 0, 0.6, -0.55)
			kit.step()
			for (const side of [-1, 1]) {
				kit.box(colour, 0.1, 0.42, 1.8, side * 0.72, 0.72, -0.55)
				kit.taper(dye(colour, 0.75), 0.42, 0.95, 0.38, 0.75, 0.13, side * 0.85, 0.86, 0.95)
				kit.taper(dye(colour, 0.75), 0.42, 0.95, 0.38, 0.75, 0.13, side * 0.85, 0.86, -0.95)
			}
			kit.box(colour, 1.5, 0.45, 0.1, 0, 0.7, -1.45)
			kit.step()
			// Grille, lights, bumpers and winch
			for (let i = -2; i <= 2; i++) {
				kit.box(DARK, 0.09, 0.28, 0.05, i * 0.17, 0.66, 1.55)
			}
			for (const side of [-1, 1]) {
				kit.rod(LIGHT, 0.12, 0.12, 0.08, side * 0.56, 0.84, 1.55)
				kit.box(RED, 0.14, 0.1, 0.05, side * 0.6, 0.85, -1.51)
			}
			kit.box(STEEL, 1.6, 0.16, 0.14, 0, 0.44, 1.66)
			kit.rod(DARK, 0.09, 0.09, 0.6, 0, 0.6, 1.66, 'x')
			kit.box(STEEL, 1.5, 0.14, 0.12, 0, 0.44, -1.56)
			kit.box(dye(colour, 0.7), 0.7, 0.03, 0.6, 0, 1.03, 0.95)
			kit.step()
			// Windscreen, seats and roll bar
			kit.box(DARK, 1.36, 0.06, 0.06, 0, 1.48, 0.26)
			kit.box(GLASS, 1.26, 0.44, 0.04, 0, 1.04, 0.34, 0, -0.18)
			for (const side of [-1, 1]) {
				kit.beam(DARK, 0.045, [side * 0.66, 1, 0.42], [side * 0.66, 1.5, 0.27])
				kit.beam(DARK, 0.05, [side * 0.66, 0.9, -0.72], [side * 0.6, 1.62, -0.72])
				kit.box(0x6b5a3c, 0.5, 0.12, 0.48, side * 0.34, 0.82, -0.1)
				kit.box(0x6b5a3c, 0.5, 0.42, 0.1, side * 0.34, 0.9, -0.36, 0, -0.12)
			}
			kit.beam(DARK, 0.05, [-0.6, 1.62, -0.72], [0.6, 1.62, -0.72])
			soldier(kit, -0.34, 0.9, -0.08)
			kit.step()
			// Spare wheel, cans and an aerial
			kit.rod(TYRE, 0.36, 0.36, 0.2, 0.3, 0.98, -1.62, 'z', 14)
			kit.rod(STEEL, 0.18, 0.18, 0.24, 0.3, 0.98, -1.62)
			for (const x of [-0.5, -0.24]) {
				kit.box(OLIVE, 0.2, 0.42, 0.18, x, 0.72, -1.62)
			}
			kit.beam(DARK, 0.018, [-0.7, 1, -1.35], [-0.78, 2.7, -1.6])
		})
		axle(rig, 0.95, 0.85, 0.45, 0.34, true)
		axle(rig, -0.95, 0.85, 0.45, 0.34)
		const turret = rig.pivot(0, 1.6, -0.72)
		rig.solid('gunner', kit => {
			kit.tube(DARK, 0.36, 0.36, 0.08, 0, 0, 0)
			kit.box(STEEL, 0.12, 0.3, 0.12, 0, 0.05, 0.24)
			// A shield with a slit for the gun
			for (const side of [-1, 1]) {
				kit.box(dye(colour, 0.8), 0.3, 0.42, 0.05, side * 0.24, 0.2, 0.44, side * 0.25)
			}
			soldier(kit, 0, -0.12, -0.22)
		}, 0, 0, 0, turret)
		barrel(rig, 'gun', turret, kit => {
			kit.box(DARK, 0.15, 0.17, 0.62, 0, -0.08, 0)
			kit.rod(0x1c1f20, 0.05, 0.06, 1, 0, 0.01, 0.75, 'z', 8)
			kit.rod(DARK, 0.075, 0.075, 0.16, 0, 0.01, 1.2, 'z', 8)
			kit.box(OLIVE, 0.18, 0.2, 0.26, 0.17, -0.12, 0.05)
		}, [0, 0.42, 0.28], 1.3, 0.12)
		return turret
	},
	truck(rig) {
		const {colour} = rig
		rig.solid('body', kit => {
			kit.muddy(1)
			for (const side of [-1, 1]) {
				kit.box(DARK, 0.16, 0.2, 4.6, side * 0.4, 0.62, 0.02)
			}
			kit.rod(STEEL, 0.2, 0.2, 0.8, 0.86, 0.68, 0.5)
			kit.box(DARK, 0.3, 0.32, 0.7, -0.86, 0.52, 0.5)
			kit.step()
			// Bonnet and cab
			kit.taper(colour, 1.5, 0.95, 1.36, 0.85, 0.62, 0, 0.78, 1.82, -0.04)
			for (const side of [-1, 1]) {
				kit.taper(dye(colour, 0.75), 0.42, 1, 0.38, 0.7, 0.2, side * 0.88, 0.92, 1.45)
			}
			kit.step()
			kit.box(colour, 1.75, 0.72, 1.05, 0, 0.78, 0.92)
			kit.taper(colour, 1.75, 1.05, 1.5, 0.85, 0.68, 0, 1.5, 0.92, -0.05)
			kit.taper(GLASS, 1.4, 0.3, 1.24, 0.14, 0.46, 0, 1.56, 1.3, -0.05)
			for (const side of [-1, 1]) {
				kit.box(GLASS, 0.05, 0.38, 0.6, side * 0.81, 1.58, 0.92, 0, 0, side * 0.18)
				kit.box(DARK, 0.1, 0.26, 0.05, side * 1, 1.5, 1.4)
			}
			kit.box(dye(colour, 0.8), 1.4, 0.06, 0.75, 0, 2.17, 0.87)
			kit.tube(DARK, 0.24, 0.24, 0.05, 0.3, 2.22, 0.87)
			kit.step()
			// Grille, lights, bumper and exhaust
			kit.box(DARK, 0.9, 0.4, 0.06, 0, 0.88, 2.28)
			for (const side of [-1, 1]) {
				kit.rod(LIGHT, 0.12, 0.12, 0.08, side * 0.6, 1.05, 2.3)
				kit.box(RED, 0.16, 0.1, 0.05, side * 0.75, 0.86, -2.26)
			}
			kit.box(STEEL, 1.8, 0.2, 0.16, 0, 0.6, 2.34)
			kit.tube(DARK, 0.07, 0.07, 1.6, -0.94, 1, 0.3)
			kit.step()
			// The bed with wooden sides
			kit.box(0x4b4f45, 1.95, 0.14, 2.6, 0, 0.84, -0.95)
			for (const side of [-1, 1]) {
				for (const y of [1.02, 1.3]) {
					kit.box(WOOD, 0.06, 0.2, 2.55, side * 0.95, y, -0.95)
				}
				for (const z of [-2.15, -1.35, -0.55, 0.25]) {
					kit.box(DARK, 0.09, 0.66, 0.09, side * 0.98, 0.9, z)
				}
			}
			kit.box(WOOD, 1.9, 0.5, 0.07, 0, 1, -2.24)
			kit.box(STEEL, 1.8, 0.9, 0.06, 0, 0.98, 0.33)
			kit.step()
			// Supplies: crates with lids and straps, shells and a drum
			for (const [w, h, d, x, y, z, hex] of [[1.05, 0.72, 0.95, -0.36, 0.98, -0.2, 0xb08a4c], [0.66, 0.6, 0.9, 0.52, 0.98, -0.2, OLIVE], [1, 0.62, 0.9, 0.38, 0.98, -1.62, 0xa37e44], [0.8, 0.44, 0.7, -0.3, 1.7, -0.2, 0x6b7a4b]]) {
				kit.box(hex, w, h, d, x, y, z)
				kit.box(DARK, w + 0.04, 0.06, d + 0.04, x, y + h * 0.72, z)
				kit.box(DARK, 0.08, h + 0.03, d + 0.05, x - w * 0.3, y, z)
				kit.box(DARK, 0.08, h + 0.03, d + 0.05, x + w * 0.3, y, z)
				kit.step()
			}
			for (const [x, z] of [[-0.6, -1.9], [-0.6, -1.4]]) {
				kit.tube(0x7a4038, 0.24, 0.24, 0.7, x, 0.98, z)
				kit.tube(DARK, 0.25, 0.25, 0.05, x, 1.32, z)
			}
		})
		axle(rig, 1.45, 0.9, 0.48, 0.36, true)
		axle(rig, -0.75, 0.9, 0.48, 0.42)
		axle(rig, -1.75, 0.9, 0.48, 0.42)
	},
	tank(rig) {
		const {colour} = rig
		const running = tracks(rig, 1.18, 0.62, 4, 0.42, 24)
		rig.solid('hull', kit => {
			kit.muddy(0.9)
			running(kit)
			kit.step()
			kit.box(DARK, 1.8, 0.45, 3.5, 0, 0.35, 0)
			kit.step()
			// Sloped at the front, engine at the back
			kit.profile(colour, [[-1.85, 0.7], [-1.8, 1.22], [0.95, 1.26], [1.95, 0.86], [1.75, 0.6]], 1.8)
			kit.step()
			for (const side of [-1, 1]) {
				kit.box(dye(colour, 0.72), 0.7, 0.07, 3.95, side * 1.18, 1.02, 0)
				kit.taper(dye(colour, 0.72), 0.7, 0.34, 0.7, 0.05, 0.12, side * 1.18, 0.92, 2.02)
				// Side skirts in plates
				for (const z of [-1.32, -0.44, 0.44, 1.32]) {
					kit.box(colour, 0.06, 0.42, 0.82, side * 1.52, 0.62, z)
				}
			}
			kit.step()
			for (let i = 0; i < 5; i++) {
				kit.box(DARK, 1.3, 0.05, 0.12, 0, 1.22, -1.62 + i * 0.2)
			}
			for (const side of [-1, 1]) {
				kit.rod(0x3b2f28, 0.11, 0.11, 0.5, side * 0.62, 1.05, -2, 'z')
				kit.rod(LIGHT, 0.1, 0.1, 0.1, side * 0.72, 1.1, 1.6)
				kit.box(DARK, 0.26, 0.05, 0.16, side * 0.72, 1.14, 1.56)
				kit.box(OLIVE, 0.5, 0.22, 0.75, side * 1.2, 1.08, -1.25)
				kit.box(DARK, 0.52, 0.04, 0.06, side * 1.2, 1.2, -1.25)
			}
			kit.rod(OLIVE, 0.2, 0.2, 1.2, 0, 1.02, -2.05, 'x')
			// Spare links as extra armour, the driver's hatch, a towing cable
			for (let i = -1; i <= 1; i++) {
				kit.box(0x343736, 0.36, 0.09, 0.28, i * 0.4, 0.98, 1.56, 0, 0.38)
			}
			kit.tube(dye(colour, 0.8), 0.26, 0.28, 0.09, -0.42, 1.24, 0.98)
			kit.beam(STEEL, 0.035, [0.95, 1.1, -0.7], [0.95, 1.1, 1.3])
		})
		const turret = rig.pivot(0, 1.3, -0.12)
		rig.solid('turret', kit => {
			kit.tube(DARK, 0.86, 0.86, 0.1, 0, -0.08, 0)
			kit.taper(colour, 1.86, 2.05, 1.36, 1.45, 0.62, 0, 0.02, 0, -0.12)
			kit.taper(dye(colour, 0.85), 1.1, 0.5, 0.8, 0.3, 0.48, 0, 0.06, 1.02, -0.05)
			kit.step()
			// Basket at the back
			kit.box(DARK, 1.5, 0.05, 0.5, 0, 0.12, -1.22)
			for (const y of [0.24, 0.44]) {
				kit.box(DARK, 1.54, 0.04, 0.04, 0, y, -1.46)
			}
			kit.rod(CANVAS, 0.16, 0.16, 1.1, 0, 0.32, -1.2, 'x', 8)
			kit.box(WOOD, 0.4, 0.26, 0.34, 0.5, 0.17, -1.2)
			kit.step()
			// Cupola with an open hatch and the commander, second hatch, periscope
			kit.tube(dye(colour, 0.8), 0.32, 0.35, 0.16, -0.36, 0.62, -0.2)
			kit.tube(DARK, 0.24, 0.24, 0.02, -0.36, 0.78, -0.2)
			kit.tube(dye(colour, 0.7), 0.3, 0.3, 0.05, -0.36, 0.86, -0.56, 0, -1.1)
			soldier(kit, -0.36, 0.6, -0.2)
			kit.tube(dye(colour, 0.8), 0.26, 0.28, 0.08, 0.36, 0.62, -0.28)
			kit.box(GLASS, 0.2, 0.16, 0.14, 0.3, 0.62, 0.36)
			kit.rod(0x1c1f20, 0.035, 0.045, 0.85, -0.36, 1.04, 0.42, 'z', 6)
			// Smoke launchers and aerials
			for (const side of [-1, 1]) {
				for (let i = 0; i < 3; i++) {
					kit.rod(DARK, 0.06, 0.06, 0.24, side * (0.84 + i * 0.06), 0.36, 0.55 - i * 0.16, 'z', 6)
				}
				kit.box(0xf0eee2, 0.03, 0.2, 0.34, side * 0.8, 0.22, -0.35, 0, 0, side * 0.38)
			}
			kit.beam(DARK, 0.018, [0.6, 0.5, -0.85], [0.72, 2.2, -1.1])
		}, 0, 0, 0, turret)
		barrel(rig, 'gun', turret, kit => {
			kit.rod(DARK, 0.21, 0.24, 0.36, 0, 0, 0.1)
			kit.rod(0x3c4240, 0.115, 0.15, 2.1, 0, 0, 1.25)
			kit.rod(0x353a38, 0.18, 0.18, 0.42, 0, 0, 1.35)
			kit.rod(DARK, 0.17, 0.17, 0.32, 0, 0, 2.4)
			kit.box(0x141616, 0.36, 0.1, 0.09, 0, -0.05, 2.4)
		}, [0, 0.32, 1.05], 2.6, 0.55)
		return turret
	},
	artillery(rig) {
		const {colour} = rig
		const running = tracks(rig, 1.12, 0.56, 3.9, 0.38, 24)
		rig.solid('hull', kit => {
			kit.muddy(0.85)
			running(kit)
			kit.step()
			kit.box(DARK, 1.7, 0.4, 3.4, 0, 0.35, 0)
			kit.step()
			kit.profile(colour, [[-1.8, 0.65], [-1.8, 1.05], [0.75, 1.08], [1.85, 0.8], [1.65, 0.55]], 1.75)
			for (const side of [-1, 1]) {
				kit.box(dye(colour, 0.72), 0.62, 0.07, 3.8, side * 1.12, 0.92, 0)
				kit.rod(LIGHT, 0.1, 0.1, 0.1, side * 0.68, 0.98, 1.5)
			}
			kit.step()
			// Driver at the front left, engine next to it
			kit.taper(colour, 0.65, 0.7, 0.5, 0.45, 0.3, -0.5, 1.06, 0.75)
			kit.box(GLASS, 0.36, 0.1, 0.05, -0.5, 1.18, 1.07)
			for (let i = 0; i < 4; i++) {
				kit.box(DARK, 0.7, 0.05, 0.1, 0.42, 1.06, 0.45 + i * 0.18)
			}
			kit.rod(0x3b2f28, 0.09, 0.09, 0.7, 0.98, 1.1, 0.7)
			kit.step()
			// The fighting compartment is open at the top and the back
			for (const side of [-1, 1]) {
				kit.profile(colour, [[-1.75, 1.05], [-1.75, 1.7], [-0.1, 1.95], [0.25, 1.05]], 0.12, side * 0.95)
				kit.box(dye(colour, 0.75), 0.05, 0.36, 0.7, side * 1.03, 1.2, -0.9)
				kit.taper(colour, 0.62, 0.1, 0.55, 0.1, 0.8, side * 0.66, 1.05, 0.1, -0.22)
			}
			kit.step()
			soldier(kit, -0.6, 1.05, -1.3, 0.5)
			soldier(kit, 0.62, 1.05, -0.7)
			// Shells waiting to be loaded
			for (let i = 0; i < 4; i++) {
				kit.rod(0xb08a3c, 0.02, 0.085, 0.5, 0.75, 1.16 + (i % 2) * 0.18, -1.35 + Math.floor(i / 2) * 0.2, 'x', 8)
			}
			kit.box(OLIVE, 0.6, 0.34, 0.5, -0.55, 1.05, -0.55)
		})
		const arm = rig.pivot(0, 1.62, -0.55)
		// Lies low while driving, rises when it stands
		rig.move(({raise}) => arm.rotation.x = -0.16 - 0.56 * raise)
		arm.rotation.x = -0.6
		rig.solid('cradle', kit => {
			kit.box(DARK, 0.62, 0.5, 0.9, 0, -0.25, 0)
			kit.box(0x4b4f45, 0.4, 0.2, 1.9, 0, -0.34, 0.9)
			kit.rod(STEEL, 0.1, 0.1, 1.7, 0, 0.27, 0.75)
			for (const side of [-1, 1]) {
				kit.rod(STEEL, 0.28, 0.28, 0.12, side * 0.36, 0, 0, 'x', 12)
			}
		}, 0, 0, 0, arm)
		barrel(rig, 'gun', arm, kit => {
			kit.box(STEEL, 0.42, 0.42, 0.4, 0, -0.21, -0.55)
			kit.rod(0x3c4240, 0.14, 0.2, 4.2, 0, 0, 1.7)
			kit.rod(0x353a38, 0.21, 0.22, 0.7, 0, 0, 1)
			kit.rod(DARK, 0.21, 0.21, 0.5, 0, 0, 3.9)
			for (const z of [3.8, 4]) {
				kit.box(0x141616, 0.44, 0.12, 0.09, 0, -0.06, z)
			}
		}, [0, 0, 0], 4.2, 0.8)
		// Digs into the ground before it fires
		const spade = rig.pivot(0, 0.75, -1.85)
		spade.rotation.x = 0.95
		rig.move(({raise}) => spade.rotation.x = 0.95 * (1 - raise))
		rig.solid('spade', kit => {
			for (const side of [-1, 1]) {
				kit.beam(DARK, 0.07, [side * 0.55, 0, 0], [side * 0.55, -0.6, -0.55])
			}
			kit.box(STEEL, 1.6, 0.5, 0.1, 0, -0.78, -0.58, 0, 0.35)
		}, 0, 0, 0, spade)
		return null
	},
	recon(rig) {
		const {colour} = rig
		rig.solid('body', kit => {
			// A slim round body
			kit.rod(colour, 0.36, 0.44, 1.5, 0, 0, 1.45, 'z', 12)
			kit.rod(colour, 0.44, 0.16, 3.1, 0, 0, -0.85, 'z', 12)
			kit.rod(DARK, 0.26, 0.37, 0.24, 0, 0, 2.3, 'z', 12)
			kit.step()
			kit.taper(GLASS, 0.6, 1.15, 0.42, 0.7, 0.36, 0, 0.28, 0.55)
			kit.box(colour, 0.05, 0.38, 1, 0, 0.3, 0.55)
			kit.step()
			// High wings on struts, with rounded tips
			for (const side of [-1, 1]) {
				kit.taper(colour, 3.5, 1.15, 3.4, 0.95, 0.11, side * 1.95, 0.62, 0.55)
				kit.tube(colour, 0.5, 0.56, 0.11, side * 3.7, 0.62, 0.55)
				kit.box(dye(colour, 0.7), 1.5, 0.05, 0.24, side * 2.6, 0.66, 0.02)
				roundel(kit, side * 2.75, 0.735, 0.65, 0.34)
				kit.beam(DARK, 0.04, [side * 0.35, -0.15, 0.6], [side * 1.9, 0.62, 0.6])
				kit.step()
			}
			kit.taper(colour, 2.5, 0.75, 2.1, 0.45, 0.08, 0, 0.1, -2.15)
			kit.taper(colour, 0.09, 0.85, 0.07, 0.45, 0.85, 0, 0.12, -2.1, -0.15)
			kit.box(0xf0eee2, 0.1, 0.16, 0.5, 0, 0.6, -2.22)
			kit.step()
			// Wheels, and the camera that sees so much
			for (const side of [-1, 1]) {
				kit.beam(DARK, 0.045, [side * 0.25, -0.25, 1], [side * 0.62, -0.78, 1.05])
				kit.rod(TYRE, 0.2, 0.2, 0.13, side * 0.66, -0.82, 1.05, 'x')
			}
			kit.ball(DARK, 0.26, 0, -0.5, 0.05)
			kit.ball(GLASS, 0.15, 0, -0.58, 0.2)
		})
		const blades = rig.solid('propeller', propeller(0x1c1f20, 0.85, 2), 0, 0, 2.45)
		rig.move(({dt}) => blades.rotation.z += dt * 26)
		blink(rig, [[-4.15, 0.68, 0.55, RED], [4.15, 0.68, 0.55, 0x4be36a]])
	},
	bomber(rig) {
		const {colour} = rig
		const grey = 0x59625f
		rig.solid('body', kit => {
			kit.rod(grey, 0.66, 0.72, 2.4, 0, 0, 1.4, 'z', 14)
			kit.rod(grey, 0.72, 0.3, 3.7, 0, 0.02, -1.65, 'z', 14)
			kit.ball(GLASS, 0.65, 0, 0, 2.6)
			for (const a of [0, Math.PI / 2]) {
				kit.box(grey, 1.32, 0.05, 0.05, 0, -0.025, 3.2, 0, 0, a)
			}
			kit.step()
			kit.taper(GLASS, 0.8, 1.3, 0.55, 0.8, 0.38, 0, 0.54, 1.7, -0.1)
			kit.box(grey, 0.06, 0.4, 1.1, 0, 0.55, 1.65)
			kit.ball(GLASS, 0.36, 0, 0.68, -0.8)
			for (const side of [-0.1, 0.1]) {
				kit.rod(0x1c1f20, 0.04, 0.04, 0.8, side, 0.86, -1.3, 'z', 6)
			}
			kit.step()
			// Wings get thinner towards the tips
			for (const side of [-1, 1]) {
				kit.at(side * 2.95, 0.12, 0.6, 0, () => {
					const g = new THREE.ExtrudeGeometry(new THREE.Shape([[-2.45 * side, -1.05], [2.5 * side, -0.55], [2.62 * side, -0.1], [2.45 * side, 0.45], [-2.45 * side, 0.95]].map(p => new THREE.Vector2(...p))), {depth: 0.16, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 1})
					kit.add(g.rotateX(Math.PI / 2).translate(0, 0.2, 0), colour, 0, 0, 0)
					g.dispose()
				})
				kit.box(dye(colour, 0.7), 3.6, 0.05, 0.2, side * 3, 0.34, -0.12, side * -0.07)
				roundel(kit, side * 4.1, 0.37, 0.5, 0.42)
				kit.step()
				// Engines with cowlings and exhaust stains
				kit.rod(grey, 0.44, 0.34, 1.9, side * 2.4, 0.2, 1.4, 'z', 12)
				kit.rod(DARK, 0.4, 0.45, 0.16, side * 2.4, 0.2, 2.4, 'z', 12)
				kit.box(0x33332f, 0.3, 0.02, 1, side * 2.4, 0.37, 0)
				kit.step()
			}
			// Two fins
			kit.taper(colour, 4, 1, 3.8, 0.7, 0.12, 0, 0.12, -3)
			for (const side of [-1, 1]) {
				kit.taper(colour, 0.12, 1.15, 0.09, 0.65, 1.15, side * 1.9, -0.15, -3, -0.1)
				kit.box(0xf0eee2, 0.14, 0.2, 0.75, side * 1.9, 0.55, -3.08)
			}
			kit.step()
			// Doors of the bomb bay
			for (const side of [-1, 1]) {
				kit.box(DARK, 0.06, 0.4, 1.9, side * 0.44, -1, 0.3, 0, 0, side * 0.35)
			}
		})
		for (const side of [-1, 1]) {
			const blades = rig.solid('propeller', propeller(0x1c1f20, 1, 3), side * 2.4, 0.2, 2.55)
			rig.move(({dt}) => blades.rotation.z += dt * 24 * side)
		}
		blink(rig, [[-5.55, 0.3, 0.5, RED], [5.55, 0.3, 0.5, 0x4be36a]])
	}
}
