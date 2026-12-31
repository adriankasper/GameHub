// Turns the drawings of vehicles, places and machines into models
import {THREE} from './scene.js'
import {createKit, grimy} from './kit.js'
import {DARK, STEEL, YELLOW, glow} from './pieces.js'
import {VEHICLE_MODELS} from './vehicles.js'
import {PLACE_MODELS} from './places.js'
import {LAMPS, MACHINE_MODELS, WINDOWS} from './machines.js'

export {LAMPS, WINDOWS}
export const MINE = 0x3f86e8
export const ENEMY = 0xd9443f
// Of the turret in the centre. Bone white stands out from the grass, both teams, grey concrete and black wrecks
export const GUARD = 0xe6dbbd

// Kept, because an army is made of the same few shapes
const shapes = new Map()

// One material for everything. The dust and scratches move along with the model
const PAINT = grimy(new THREE.MeshLambertMaterial({vertexColors: true}), `
	float dirt = cloud(place.xz * 1.9 + place.y * vec2(1.7, 0.9)) * 0.6 + cloud(place.zx * 6.0 + place.y * 4.0) * 0.4;
	diffuseColor.rgb *= 0.86 + 0.26 * dirt;`, true)

function solidMesh(geometry) {
	const mesh = new THREE.Mesh(geometry, PAINT)
	mesh.castShadow = true
	mesh.receiveShadow = true
	return mesh
}

// What a model is drawn with: solid parts, pivots they turn around, and moves that run every frame.
// loose: every part stays in pieces, to put the model together bit by bit. empty: without the crew.
// Moves get the state of the actor, see createActors:
// vehicles: roll, left, right (metres driven, also by each track), steer, raise, lift, kicks (recoil per barrel)
// places: lift, kicks, turned (of the rotary gun), busy, work, progress. machines: work, pace. all: time, dt
function createRig(name, colour, loose = false, empty = false) {
	const group = new THREE.Group()
	const moves = []

	function drawn(key, draw, get) {
		const full = `${name} ${colour} ${key}${loose}${empty}`
		if (!shapes.has(full)) {
			const kit = Object.assign(createKit(), {empty})
			draw(kit)
			shapes.set(full, get(kit))
		}
		return shapes.get(full)
	}

	const rig = {
		group, colour, moves, muzzles: [],
		shape: (key, draw) => drawn(`${key} shape`, draw, kit => kit.geometry()),
		solid(key, draw, x = 0, y = 0, z = 0, parent = group) {
			const part = loose ? new THREE.Group().add(...drawn(key, draw, kit => kit.pieces()).map(solidMesh)) : solidMesh(drawn(key, draw, kit => kit.geometry()))
			part.position.set(x, y, z)
			parent.add(part)
			return part
		},
		pivot(x, y, z, parent = group) {
			const pivot = new THREE.Group()
			pivot.position.set(x, y, z)
			parent.add(pivot)
			return pivot
		},
		move: update => moves.push(update)
	}
	return rig
}

function build(type, colour, loose, empty) {
	const rig = createRig(type, colour, loose, empty)
	const turret = (VEHICLE_MODELS[type] ?? PLACE_MODELS[type])(rig) ?? null
	return {group: rig.group, turret, moves: rig.moves, muzzles: rig.muzzles}
}

const OLIVE = 0x66744a
const WHITE = new THREE.MeshLambertMaterial({color: 0xf4f6ee})

// Flat signs painted on the roofs, one unit wide: outlines, then circles as [x, y, radius]
const LOGOS = {
	light: {
		outlines: [[[-0.5, -0.12], [0.5, -0.12], [0.5, 0.06], [0.24, 0.1], [0.1, 0.28], [-0.24, 0.28], [-0.32, 0.08], [-0.5, 0.06]]],
		circles: [[-0.27, -0.15, 0.13], [0.27, -0.15, 0.13]]
	},
	heavy: {
		outlines: [
			[[-0.42, -0.25], [0.3, -0.25], [0.42, -0.12], [0.36, 0], [-0.46, 0], [-0.5, -0.12]],
			[[-0.24, 0.03], [0.16, 0.03], [0.12, 0.22], [-0.18, 0.22]],
			[[0.15, 0.1], [0.5, 0.1], [0.5, 0.17], [0.13, 0.17]]
		],
		circles: []
	},
	aircraft: {
		outlines: [[
			[0, 0.5], [0.07, 0.38], [0.07, 0.16], [0.5, -0.06], [0.5, -0.17], [0.07, -0.06], [0.05, -0.32], [0.18, -0.42], [0.18, -0.5],
			[0, -0.45], [-0.18, -0.5], [-0.18, -0.42], [-0.05, -0.32], [-0.07, -0.06], [-0.5, -0.17], [-0.5, -0.06], [-0.07, 0.16], [-0.07, 0.38]
		]],
		circles: []
	}
}

function logo(type, {y, z, size}) {
	if (!shapes.has(`logo ${type}`)) {
		const {outlines, circles} = LOGOS[type]
		shapes.set(`logo ${type}`, new THREE.ShapeGeometry([
			...outlines.map(points => new THREE.Shape(points.map(p => new THREE.Vector2(...p)))),
			...circles.map(([x, y, r]) => new THREE.Shape().absarc(x, y, r, 0, Math.PI * 2))
		]))
	}
	const sign = new THREE.Mesh(shapes.get(`logo ${type}`), WHITE)
	sign.receiveShadow = true
	sign.position.set(0, y, z)
	sign.rotation.x = -Math.PI / 2
	sign.scale.setScalar(size)
	return sign
}

// Returns {group, turret, moves, muzzles}
export const model = (type, mine, neutral = false) => build(type, neutral ? GUARD : mine ? MINE : ENEMY)

// userData tells what moves, smokes and glows while it works.
// flipped: seen from the other side, so its front is turned there
export function machineModel(type, w, d, flipped = false) {
	const rig = createRig(`${type} ${w} ${d}`, 0)
	const {group, moves} = rig
	Object.assign(group.userData, {moves, smoke: [], lamp: null, logo: null, windows: null})
	const roof = MACHINE_MODELS[type](rig, w - 0.4, d - 0.4, parked => build(parked, OLIVE).group)
	if (roof) {
		group.userData.logo = logo(type, roof)
		group.add(group.userData.logo)
	}
	// Only found out while the shape is drawn, which happens once
	const spots = `smoke ${type} ${w} ${d}`
	if (!shapes.has(spots)) {
		shapes.set(spots, group.userData.smoke)
	}
	group.userData.smoke = shapes.get(spots).map(({x, z, ...spot}) => ({...spot, x: flipped ? -x : x, z: flipped ? -z : z}))
	group.rotation.y = flipped ? Math.PI : 0
	// Even an idle machine stands in one of its positions
	moves.forEach(move => move({work: 0, pace: 0, time: 0, dt: 0}))
	return group
}

// How big vehicles are on a roof
const ON_ROOF = {jeep: 1.5, truck: 1.3, tank: 1.2, artillery: 1.1, recon: 0.95, bomber: 0.75}
// Finished a little early, so the whole vehicle can be seen before it leaves
const COMPLETE = 0.94

// An arm that welds. side: which way it reaches
function robot(rig, x, z, side) {
	const base = rig.pivot(x, 0, z)
	rig.solid('robot', kit => {
		kit.tube(DARK, 0.3, 0.36, 0.3, 0, 0, 0)
		kit.box(YELLOW, 0.34, 0.5, 0.4, 0, 0.3, 0)
	}, 0, 0, 0, base)
	const upper = rig.pivot(0, 0.75, 0, base)
	rig.solid('upper', kit => {
		kit.rod(DARK, 0.18, 0.18, 0.44, 0, 0, 0, 'x')
		kit.taper(YELLOW, 0.26, 0.3, 0.2, 0.22, 1.5, 0, 0, 0)
	}, 0, 0, 0, upper)
	const fore = rig.pivot(0, 1.5, 0, upper)
	rig.solid('fore', kit => {
		kit.rod(DARK, 0.16, 0.16, 0.38, 0, 0, 0, 'x')
		kit.taper(YELLOW, 0.2, 0.22, 0.12, 0.12, 1.1, 0, 0, 0)
		kit.tube(STEEL, 0.03, 0.07, 0.35, 0, 1.1, 0)
	}, 0, 0, 0, fore)
	const spark = glow(rig, 0xd6f0ff, 0.17, 0, 1.5, 0, fore)
	return (work, pace) => {
		const at = work * 1.3 + side
		base.rotation.y = -side * Math.PI / 2 + Math.sin(at * 0.7) * 0.7
		upper.rotation.x = 0.25 + Math.sin(at) * 0.25
		fore.rotation.x = 1.45 + Math.sin(at * 1.7) * 0.3
		spark.visible = pace > 0.5 && Math.sin(work * 43 + side) * Math.sin(at * 2.1) > 0.25
	}
}

// The vehicle a factory of w by d metres is making. work() moves the arms. show(progress) lowers its parts into place one after the other
export function assembly(type, mine, w, d) {
	const group = new THREE.Group()
	const flies = type === 'recon' || type === 'bomber'
	// Vehicles point along the longer side of the roof, planes have their wings there
	group.rotation.y = w >= d !== flies ? Math.PI / 2 : 0
	const [across, along] = flies ? [9, 5.2] : [3.8, 5.6]
	const rig = createRig(`stand ${across}`, 0)
	group.add(rig.group)
	rig.solid('stand', kit => {
		kit.box(YELLOW, across, 0.1, along, 0, 0, 0)
		kit.box(DARK, across - 0.3, 0.12, along - 0.3, 0, 0, 0)
	})
	const arms = [[across / 2 + 0.3, along * 0.24, 1], [-across / 2 - 0.3, -along * 0.24, -1]].map(spot => robot(rig, ...spot))
	const vehicle = build(type, mine ? MINE : ENEMY, true).group
	vehicle.scale.setScalar(ON_ROOF[type])
	vehicle.position.y = flies ? 0.7 : 0.15
	group.add(vehicle)
	const pieces = []
	vehicle.traverse(o => o.isMesh && pieces.push({mesh: o, y: o.position.y}))
	return {
		group,
		work: (work, pace) => arms.forEach(move => move(work, pace)),
		show(progress) {
			pieces.forEach(({mesh, y}, i) => {
				const k = Math.min(1, progress / COMPLETE * pieces.length - i)
				mesh.visible = k > 0
				if (mesh.visible) {
					mesh.position.y = y + (1 - k) ** 2 * 3
					mesh.scale.setScalar(Math.min(1, 0.2 + k * 5))
				}
			})
		}
	}
}

// A burnt out vehicle as a single shape, because after a long fight there are many of them
export function wreckModel(type, paint) {
	const name = `wreck ${type}`
	if (!shapes.has(name)) {
		const {group, turret} = build(type, MINE, false, true)
		// The turret was blown off its ring
		turret?.rotation.set(0.1, 0.5, 0.16)
		group.updateMatrixWorld(true)
		const points = []
		const normals = []
		group.traverse(o => {
			if (o.isMesh) {
				const piece = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld)
				for (const n of piece.attributes.position.array) {
					points.push(n)
				}
				for (const n of piece.attributes.normal.array) {
					normals.push(n)
				}
				piece.dispose()
			}
		})
		const whole = new THREE.BufferGeometry()
		whole.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
		whole.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
		shapes.set(name, whole)
	}
	const mesh = new THREE.Mesh(shapes.get(name), paint)
	mesh.castShadow = true
	mesh.receiveShadow = true
	const group = new THREE.Group()
	group.add(mesh)
	return {group, turret: null}
}

const shades = new Map()

// The same material in the shadow of trees. dark: from 0 to 1. Kept, because all vehicles share them
function shaded(material, dark) {
	const key = `${material.uuid} ${dark}`
	if (!shades.has(key)) {
		const copy = material.clone()
		// Blue lasts longest, like in real shade
		// A copy forgets how the dirt is painted
		copy.onBeforeCompile = material.onBeforeCompile
		copy.customProgramCacheKey = material.customProgramCacheKey
		copy.color.multiply(new THREE.Color(1 - 0.78 * dark, 1 - 0.73 * dark, 1 - 0.7 * dark))
		shades.set(key, copy)
	}
	return shades.get(key)
}

export function shade(group, dark) {
	group.traverse(o => {
		if (o.isMesh) {
			o.userData.lit ??= o.material
			o.material = dark ? shaded(o.userData.lit, dark) : o.userData.lit
		}
	})
}

// Replaces every material, for ghosts and landmarks
export function tint(group, replacement) {
	group.traverse(o => {
		if (o.isMesh) {
			o.material = replacement
		}
	})
	return group
}
