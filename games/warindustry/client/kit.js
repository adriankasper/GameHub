// Builds detailed models out of simple pieces. Everything rigid ends up as one mesh, whatever its colours
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'

// Collects coloured pieces and turns them into one mesh, because drawing hundreds of small ones would be slow
export function createKit() {
	const positions = []
	const normals = []
	const colours = []
	const shapes = new Map()
	const colour = new THREE.Color()
	const mud = new THREE.Color(0x5d4b30)
	// Below this height everything gets muddy
	let dirty = 0
	// Where each piece begins, for models that are put together bit by bit
	const starts = [0]
	let place = new THREE.Matrix4()

	function shape(type, ...args) {
		const key = type + args
		if (!shapes.has(key)) {
			shapes.set(key, new THREE[type](...args))
		}
		return shapes.get(key)
	}

	const matrix = (x, y, z, turn = 0, tilt = 0, roll = 0) =>
		new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, turn, roll, 'YXZ')).setPosition(x, y, z)

	function add(geometry, hex, x, y, z, turn, tilt, roll) {
		const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone()
		piece.applyMatrix4(matrix(x, y, z, turn, tilt, roll).premultiply(place))
		const {position, normal} = piece.attributes
		colour.set(hex)
		for (let i = 0; i < position.count; i++) {
			positions.push(position.getX(i), position.getY(i), position.getZ(i))
			normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
			const k = dirty ? Math.max(0, 1 - position.getY(i) / dirty) * 0.5 : 0
			colours.push(colour.r + (mud.r - colour.r) * k, colour.g + (mud.g - colour.g) * k, colour.b + (mud.b - colour.b) * k)
		}
		piece.dispose()
	}

	function geometry(from = 0, to = positions.length) {
		const g = new THREE.BufferGeometry()
		g.setAttribute('position', new THREE.Float32BufferAttribute(positions.slice(from, to), 3))
		g.setAttribute('normal', new THREE.Float32BufferAttribute(normals.slice(from, to), 3))
		g.setAttribute('color', new THREE.Float32BufferAttribute(colours.slice(from, to), 3))
		return g
	}

	// A box whose top has another size, moved by shift along z
	function taper(hex, w, d, topW, topD, h, x, y, z, shift = 0, turn = 0) {
		const key = `taper${[w, d, topW, topD, h, shift]}`
		if (!shapes.has(key)) {
			const g = new THREE.BoxGeometry(w, h, d).toNonIndexed()
			const {position} = g.attributes
			for (let i = 0; i < position.count; i++) {
				if (position.getY(i) > 0) {
					position.setX(i, Math.sign(position.getX(i)) * topW / 2)
					position.setZ(i, Math.sign(position.getZ(i)) * topD / 2 + shift)
				}
			}
			g.computeVertexNormals()
			shapes.set(key, g)
		}
		add(shapes.get(key), hex, x, y + h / 2, z, turn)
	}

	// The outline seen from the side, as [z, y], pulled out to a width
	function profile(hex, outline, w, x = 0, y = 0, z = 0) {
		const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(p => new THREE.Vector2(...p))), {depth: w - 0.08, bevelThickness: 0.04, bevelSize: 0.04, bevelOffset: -0.04, bevelSegments: 1})
		add(g.translate(0, 0, 0.04 - w / 2).rotateY(-Math.PI / 2), hex, x, y, z)
		g.dispose()
	}

	return {
		shape, add, geometry, taper, profile,
		step() {
			if (positions.length > starts.at(-1)) {
				starts.push(positions.length)
			}
		},
		pieces: () => starts.map((from, i) => geometry(from, starts[i + 1])).filter(g => g.attributes.position.count),
		muddy(height) {
			dirty = height
		},
		// Lying round bars, around their middle. axis: x, y or z
		rod: (hex, front, back, length, x, y, z, axis = 'z', sides = 10) =>
			add(shape('CylinderGeometry', front, back, length, sides), hex, x, y, z, 0, axis === 'z' ? Math.PI / 2 : 0, axis === 'x' ? -Math.PI / 2 : 0),
		// A bar from one point to another
		beam(hex, r, from, to) {
			const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)]
			const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
			const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 5).applyQuaternion(turn)
			const middle = a.add(b).multiplyScalar(0.5)
			add(g, hex, middle.x, middle.y, middle.z)
			g.dispose()
		},
		ball: (hex, r, x, y, z, flat = 1) => {
			const g = shape('SphereGeometry', r, 10, 7).clone().scale(1, flat, 1)
			add(g, hex, x, y, z)
			g.dispose()
		},
		// y is where a box or tube stands
		box: (hex, w, h, d, x, y, z, turn, tilt, roll) => add(shape('BoxGeometry', w, h, d), hex, x, y + h / 2, z, turn, tilt, roll),
		tube: (hex, top, bottom, h, x, y, z, turn, tilt, roll) => add(shape('CylinderGeometry', top, bottom, h, 14), hex, x, y + h / 2, z, turn, tilt, roll),
		// Everything build() adds is moved and turned together
		at(x, y, z, turn, build) {
			const before = place
			place = before.clone().multiply(matrix(x, y, z, turn))
			build()
			place = before
		},
		mesh(material) {
			const g = geometry()
			shapes.forEach(s => s.dispose())
			const m = new THREE.Mesh(g, material)
			m.castShadow = true
			m.receiveShadow = true
			return m
		}
	}
}

// Stains and dirt, so big surfaces don't look like plastic
const GRIME = `
	varying vec3 place;
	float hash(vec2 p) {
		return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
	}
	float cloud(vec2 p) {
		vec2 f = fract(p);
		p -= f;
		f = f * f * (3.0 - 2.0 * f);
		return mix(mix(hash(p), hash(p + vec2(1.0, 0.0)), f.x), mix(hash(p + vec2(0.0, 1.0)), hash(p + 1.0), f.x), f.y);
	}`

// local: the dirt sticks to the object instead of the place where it is
export function grimy(material, paint, local = false) {
	material.onBeforeCompile = shader => {
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec3 place;')
			.replace('#include <begin_vertex>', `#include <begin_vertex>\nplace = ${local ? 'position' : '(modelMatrix * vec4(position, 1.0)).xyz'};`)
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>${GRIME}`)
			.replace('#include <color_fragment>', `#include <color_fragment>\n${paint}`)
	}
	// Different code for the same kind of material
	material.customProgramCacheKey = () => paint + local
	return material
}
