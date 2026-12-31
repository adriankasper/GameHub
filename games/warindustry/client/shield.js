// The dome over a forward position while it can't be damaged, with a clock above it
import {countdown} from '../sim/sites.js'
import {THREE} from './scene.js'

const RADIUS = 4.9
const HEIGHT = 8.2
const PALE = '#f1e7c9'

const shape = new THREE.SphereGeometry(RADIUS, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2)

// Bright at the outline, with a pattern of hexagons that a wave of light runs over
const paint = () => new THREE.ShaderMaterial({
	transparent: true, depthWrite: false, side: THREE.DoubleSide,
	uniforms: {time: {value: 0}, strength: {value: 1}, colour: {value: new THREE.Color(PALE)}},
	vertexShader: `
		varying vec3 at;
		varying vec3 facing;
		varying vec3 eye;
		void main() {
			at = position;
			vec4 seen = modelViewMatrix * vec4(position, 1.0);
			facing = normalMatrix * normal;
			eye = -seen.xyz;
			gl_Position = projectionMatrix * seen;
		}`,
	fragmentShader: `
		uniform float time;
		uniform float strength;
		uniform vec3 colour;
		varying vec3 at;
		varying vec3 facing;
		varying vec3 eye;
		// Distance to the border of the nearest hexagon, 0 on the border
		float border(vec2 p) {
			vec2 s = vec2(1.0, 1.7320508);
			vec2 a = mod(p, s) - s * 0.5;
			vec2 b = mod(p - s * 0.5, s) - s * 0.5;
			vec2 q = abs(dot(a, a) < dot(b, b) ? a : b);
			return 0.5 - max(dot(q, s * 0.5), q.x);
		}
		void main() {
			float rim = pow(1.0 - abs(dot(normalize(facing), normalize(eye))), 2.2);
			float turn = atan(at.z, at.x) / 6.2831853;
			float high = asin(clamp(at.y / ${RADIUS.toFixed(1)}, 0.0, 1.0));
			// Fades at the top, where the hexagons would be squeezed
			float lines = (1.0 - smoothstep(0.02, 0.09, border(vec2(turn * 22.0, high * 3.6)))) * (1.0 - smoothstep(0.9, 1.35, high));
			float wave = smoothstep(0.75, 1.0, sin(high * 5.0 - time * 1.6));
			float foot = 1.0 - smoothstep(0.0, 0.14, high);
			float light = 0.05 + rim * 0.5 + lines * (0.16 + wave * 0.35) + foot * 0.5;
			gl_FragColor = vec4(colour, min(0.9, light) * strength);
			#include <colorspace_fragment>
		}`
})

export function createShield() {
	const group = new THREE.Group()
	const dome = new THREE.Mesh(shape, paint())
	// After everything solid, but still below the fog
	dome.renderOrder = 4.5
	const canvas = document.createElement('canvas')
	canvas.width = 256
	canvas.height = 96
	const c = canvas.getContext('2d')
	const picture = new THREE.CanvasTexture(canvas)
	picture.colorSpace = THREE.SRGBColorSpace
	const sign = new THREE.Sprite(new THREE.SpriteMaterial({map: picture, transparent: true, depthTest: false, depthWrite: false}))
	sign.position.y = HEIGHT
	// Above the fog, so everyone can see how long it takes
	sign.renderOrder = 8
	group.add(dome, sign)
	let written = null
	let left = 0
	let strength = 1

	function write(text) {
		if (text === written) {
			return
		}
		written = text
		c.clearRect(0, 0, 256, 96)
		c.fillStyle = '#1b1e13e0'
		c.strokeStyle = PALE
		c.lineWidth = 5
		c.beginPath()
		c.roundRect(4, 8, 248, 80, 12)
		c.fill()
		c.stroke()
		c.fillStyle = PALE
		c.beginPath()
		c.moveTo(46, 22)
		c.lineTo(70, 30)
		c.quadraticCurveTo(70, 62, 46, 76)
		c.quadraticCurveTo(22, 62, 22, 30)
		c.fill()
		c.font = "54px 'Saira Stencil One', 'Barlow Semi Condensed', sans-serif"
		c.textBaseline = 'middle'
		c.textAlign = 'center'
		c.fillText(text, 160, 51)
		picture.needsUpdate = true
	}

	return {
		group,
		// seconds: how long it still lasts
		set(seconds) {
			left = seconds
			if (seconds > 0) {
				write(countdown(seconds))
			}
		},
		// Returns whether it's still there. At the end it swells and vanishes
		draw(dt, camera) {
			strength = Math.max(0, Math.min(1, strength + (left > 0 ? 1 : -1) * dt * 1.2))
			dome.material.uniforms.time.value += dt
			dome.material.uniforms.strength.value = strength
			dome.scale.setScalar(1 + (1 - strength) * 0.5)
			sign.visible = left > 0
			// Readable from far away as well
			const size = Math.max(6, camera.position.distanceTo(group.parent.position) * 0.055)
			sign.scale.set(size, size * 0.375, 1)
			return strength > 0
		},
		dispose() {
			dome.material.dispose()
			sign.material.dispose()
			picture.dispose()
		}
	}
}
