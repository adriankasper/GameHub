// The client side: camera, mouse input, animations and the interface
import {THREE, createScene, cellPos, wallPos, COLORS, PITCH, TOP} from './scene.js'
import {pawnMoves, wallProblem, wallName, cellName} from './rules.js'
import {play as sound} from '../airport/audio.js'

const HEX = COLORS.map(c => `#${c.toString(16).padStart(6, '0')}`)

function el(parent, tag, className, text) {
	const node = document.createElement(tag)
	node.className = className ?? ''
	node.textContent = text ?? ''
	parent.append(node)
	return node
}

export function mount(container, {selfId, players, send, leave, endGame, state}) {
	const root = el(document.body, 'div', 'qr-root')
	const css = el(root, 'link')
	css.rel = 'stylesheet'
	css.href = new URL('./ui.css', import.meta.url)

	const renderer = new THREE.WebGLRenderer({antialias: true})
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
	renderer.shadowMap.enabled = true
	renderer.shadowMap.type = THREE.PCFSoftShadowMap
	renderer.toneMapping = THREE.ACESFilmicToneMapping
	root.append(renderer.domElement)
	const canvas = renderer.domElement

	const {scene, pawns, racks, markers, ghost, makeWall} = createScene(renderer)
	const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1000)

	// Interface
	const cards = el(root, 'div', 'qr-players')
	const banner = el(root, 'div', 'qr-banner')
	const side = el(root, 'div', 'qr-history')
	el(side, 'b', '', 'Moves')
	const list = el(side, 'ol')
	const bar = el(root, 'div', 'qr-bar')
	const hint = el(root, 'div', 'qr-hint')
	const win = el(root, 'div', 'qr-win')
	const winText = el(win, 'h2')
	const winRematch = el(win, 'button', 'qr-primary', 'Rematch')

	const moveButton = el(bar, 'button', '', 'Move pawn')
	const wallButton = el(bar, 'button', '', 'Place wall (W)')
	const rotateButton = el(bar, 'button', '', 'Rotate (R)')
	const restartButton = el(bar, 'button', '', 'Restart')
	if (endGame) {
		el(bar, 'button', '', 'Back to lobby').onclick = endGame
	}
	el(bar, 'button', '', 'Leave game').onclick = leave

	let current = state
	let here = players
	let wallMode = false
	let orientation = 'h'
	let pointer = null
	let drawnHistory = ''
	const names = new Map([...players.map(p => [p.id, p.name]), ['ai', 'Computer']])
	const walls = new Map()
	// Player 1 sees the board from the other side
	const me = () => current.ids.indexOf(selfId)
	const flip = me() === 1 ? Math.PI : 0
	const present = id => id === 'ai' || here.some(p => p.id === id)
	const both = () => current.ids.length === 2 && current.ids.every(present)
	let aiTimer = 0
	let aiAsked = ''

	// Ask the host for the computer's move after a short pause
	function scheduleAI() {
		const turn = `${current.round}:${current.history.length}`
		if (current.ids[current.turn] !== 'ai' || current.ids[0] !== selfId || current.winner !== null || turn === aiAsked) {
			return
		}
		aiAsked = turn
		clearTimeout(aiTimer)
		aiTimer = setTimeout(() => sendAction({type: 'ai'}), 700)
	}
	const myTurn = () => both() && current.winner === null && current.turn === me()

	const sendAction = action => send({...action, round: current.round, ply: current.history.length})

	function setMode(wall) {
		wallMode = wall && myTurn() && current.left[me()] > 0
		refresh()
	}

	function rotate() {
		orientation = orientation === 'h' ? 'v' : 'h'
		refresh()
	}

	moveButton.onclick = () => setMode(false)
	wallButton.onclick = () => setMode(true)
	rotateButton.onclick = rotate
	restartButton.onclick = winRematch.onclick = () => sendAction({type: 'rematch'})

	// Mouse position on the playing surface, in world units
	const ray = new THREE.Raycaster()
	const surface = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP)

	function pointOnBoard() {
		if (!pointer) {
			return null
		}
		ray.setFromCamera(pointer, camera)
		const hit = ray.ray.intersectPlane(surface, new THREE.Vector3())
		return hit && Math.abs(hit.x) < 5.5 && Math.abs(hit.z) < 5.5 ? hit : null
	}

	const clamp = v => Math.max(0, Math.min(7, v))

	function hoveredWall() {
		const hit = pointOnBoard()
		return hit && {r: clamp(Math.round(hit.z / PITCH + 3.5)), c: clamp(Math.round(hit.x / PITCH + 3.5)), o: orientation}
	}

	function hoveredMove() {
		const hit = pointOnBoard()
		if (!hit) {
			return null
		}
		const r = Math.round(hit.z / PITCH + 4)
		const c = Math.round(hit.x / PITCH + 4)
		return pawnMoves(current, me()).find(m => m.r === r && m.c === c)
	}

	function refresh() {
		if (!myTurn()) {
			wallMode = false
		}
		const moves = myTurn() && !wallMode ? pawnMoves(current, me()) : []
		const over = moves.length ? hoveredMove() : null
		markers.forEach((marker, i) => {
			const move = moves[i]
			marker.visible = !!move
			if (move) {
				marker.position.copy(cellPos(move.r, move.c)).y += 0.012
				const hot = over && over.r === move.r && over.c === move.c
				marker.material.color.set(hot ? 0xffffff : COLORS[me()])
				marker.scale.setScalar(hot ? 1.3 : 1)
			}
		})

		const wall = wallMode ? hoveredWall() : null
		const problem = wall && wallProblem(current, me(), wall)
		ghost.visible = !!wall
		if (wall) {
			ghost.position.copy(wallPos(wall))
			ghost.rotation.y = wall.o === 'v' ? Math.PI / 2 : 0
			ghost.material.color.set(problem ? 0xff3b30 : 0x35d073)
		}
		canvas.style.cursor = over || (wall && !problem) ? 'pointer' : wall ? 'not-allowed' : 'default'
		hint.textContent = !myTurn() ? '' : !wallMode ? (over ? `Move to ${cellName(over.r, over.c)}` : 'Click a marked square to move') :
			problem ?? (wall ? `Click to place ${wallName(wall)}` : 'Point at the board · R or scroll rotates · right click to move instead')
		hint.hidden = !hint.textContent

		moveButton.className = wallMode ? '' : 'qr-active'
		wallButton.className = wallMode ? 'qr-active' : ''
		moveButton.disabled = !myTurn()
		wallButton.disabled = !myTurn() || current.left[me()] === 0
		rotateButton.disabled = !wallMode
	}

	function drawInterface() {
		const playing = me() >= 0
		cards.replaceChildren()
		current.ids.forEach((id, i) => {
			const card = el(cards, 'div', `qr-card${current.turn === i && current.winner === null ? ' qr-turn' : ''}`)
			card.style.setProperty('--c', HEX[i])
			el(card, 'i')
			el(card, 'b', '', `${names.get(id)}${id === selfId ? ' (you)' : ''}`)
			el(card, 'span', '', `${current.left[i]} walls`)
		})

		const gone = current.ids.find(id => !present(id))
		banner.textContent = current.ids.length < 2 ? 'Quoridor needs two players. Go back to the lobby and start again' :
			gone ? `${names.get(gone)} left the game` :
				current.winner !== null ? `${names.get(current.ids[current.winner])} wins` :
					current.turn === me() ? 'Your turn' : `${names.get(current.ids[current.turn])}'s turn`
		if (!playing) {
			banner.textContent += ' · spectating'
		}

		const history = JSON.stringify(current.history)
		if (history !== drawnHistory) {
			drawnHistory = history
			list.replaceChildren()
			for (const move of current.history) {
				el(list, 'li', '', move.text).style.color = HEX[move.player]
			}
			list.scrollTop = list.scrollHeight
		}

		const voted = current.votes.includes(selfId)
		const other = current.votes.length && !voted
		for (const button of [restartButton, winRematch]) {
			const word = button === winRematch ? 'Rematch' : 'Restart'
			button.textContent = voted ? 'Waiting for opponent…' : other ? `Accept ${word.toLowerCase()}` : word
			button.disabled = !playing || voted || !both()
		}
		win.hidden = current.winner === null
		if (current.winner !== null) {
			winText.textContent = current.winner === me() ? 'You win!' : `${names.get(current.ids[current.winner])} wins!`
			winText.style.color = HEX[current.winner]
		}
		racks.forEach((rack, i) => rack.forEach((wall, n) => wall.visible = n < current.left[i]))
	}

	function syncWalls() {
		const keep = new Set()
		for (const wall of current.walls) {
			const key = `${current.round}:${wallName(wall)}`
			keep.add(key)
			if (!walls.has(key)) {
				const m = makeWall()
				m.position.copy(wallPos(wall))
				m.position.y += 2.5
				m.rotation.y = wall.o === 'v' ? Math.PI / 2 : 0
				walls.set(key, {mesh: m, y: wallPos(wall).y})
			}
		}
		for (const [key, wall] of walls) {
			if (!keep.has(key)) {
				scene.remove(wall.mesh)
				walls.delete(key)
			}
		}
	}

	// Pawns glide from where they are to their new square, hopping on the way
	const motion = pawns.map((pawn, i) => {
		const at = cellPos(current.pawns[i].r, current.pawns[i].c)
		pawn.position.copy(at)
		return {from: at.clone(), to: at.clone(), t: 1}
	})

	function syncPawns() {
		current.pawns.forEach((p, i) => {
			const to = cellPos(p.r, p.c)
			if (!to.equals(motion[i].to)) {
				motion[i] = {from: pawns[i].position.clone(), to, t: 0}
			}
		})
	}

	function onMove(e) {
		const rect = canvas.getBoundingClientRect()
		pointer = new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
		refresh()
	}

	// The camera circles the centre of the board. Dragging changes these, the loop moves the camera
	// Pitch goes from straight down (MAX) to as low as the horizon stays out of sight (MIN)
	const MIN_PITCH = 0.6
	const MAX_PITCH = Math.PI / 2 - 0.001
	const view = {yaw: flip, pitch: 0.95, zoom: 1}
	let drag = null
	let lastTurn = 0

	function resetView() {
		Object.assign(view, {yaw: flip, pitch: 0.95, zoom: 1})
	}
	el(bar, 'button', '', 'Reset view (C)').onclick = resetView

	function onDown(e) {
		canvas.setPointerCapture(e.pointerId)
		drag = {button: e.button, x: e.clientX, y: e.clientY, moved: 0}
	}

	function onDrag(e) {
		if (!drag) {
			onMove(e)
			return
		}
		const dx = e.clientX - drag.x
		const dy = e.clientY - drag.y
		drag.x = e.clientX
		drag.y = e.clientY
		drag.moved += Math.abs(dx) + Math.abs(dy)
		// A few pixels of shake still counts as a click
		if (drag.moved < 6 || drag.button !== 0) {
			return
		}
		view.yaw -= dx * 0.008
		view.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, view.pitch + dy * 0.006))
		pointer = null
		refresh()
	}

	function onUp(e) {
		const clicked = drag && drag.moved < 6
		const button = drag?.button
		drag = null
		onMove(e)
		if (!clicked) {
			return
		}
		if (button === 2) {
			setMode(!wallMode)
			return
		}
		if (button !== 0 || !myTurn()) {
			return
		}
		const action = wallMode ? hoveredWall() : hoveredMove()
		if (!action || (wallMode && wallProblem(current, me(), action))) {
			return
		}
		const type = wallMode ? 'wall' : 'move'
		wallMode = false
		sound('click')
		sendAction({type, ...action})
	}

	function onKey(e) {
		if (e.code === 'Escape') {
			setMode(false)
		} else if (e.code === 'KeyW' && !e.repeat) {
			setMode(!wallMode)
		} else if (e.code === 'KeyR' && !e.repeat && wallMode) {
			rotate()
		} else if (e.code === 'KeyC') {
			resetView()
		}
	}

	canvas.addEventListener('pointermove', onDrag)
	canvas.addEventListener('pointerdown', onDown)
	canvas.addEventListener('pointerup', onUp)
	canvas.addEventListener('pointercancel', () => drag = null)
	canvas.addEventListener('contextmenu', e => e.preventDefault())
	canvas.addEventListener('wheel', e => {
		e.preventDefault()
		// Some browsers turn Shift + scroll into sideways scrolling
		const delta = e.deltaY || e.deltaX
		if (e.shiftKey) {
			view.zoom = Math.max(0.45, Math.min(1.6, view.zoom * Math.exp(delta * 0.001)))
		} else if (wallMode && delta && e.timeStamp - lastTurn > 150) {
			// One turn per flick, as touchpads send a stream of events
			lastTurn = e.timeStamp
			rotate()
		}
	}, {passive: false})
	addEventListener('keydown', onKey)

	// How far the camera has to be for the whole table to fit this window
	let fit = 26

	function resize() {
		renderer.setSize(innerWidth, innerHeight)
		camera.aspect = innerWidth / innerHeight
		camera.updateProjectionMatrix()
		fit = 34 * Math.max(1, 1.4 / camera.aspect)
	}
	addEventListener('resize', resize)
	resize()

	let frame = 0
	let last = performance.now()
	let intro = 0

	function loop(now) {
		frame = requestAnimationFrame(loop)
		const dt = Math.min(0.05, (now - last) / 1000)
		last = now

		// The game opens by swinging down from a top view
		intro = Math.min(1, intro + dt / 1.4)
		const k = 1 - (1 - intro) ** 3
		const pitch = MAX_PITCH - (MAX_PITCH - view.pitch) * k
		const reach = fit * view.zoom
		camera.position.set(Math.sin(view.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(view.yaw) * Math.cos(pitch)).multiplyScalar(reach)
		camera.lookAt(0, 0, 0)

		motion.forEach((m, i) => {
			m.t = Math.min(1, m.t + dt * 3)
			pawns[i].position.lerpVectors(m.from, m.to, m.t * m.t * (3 - 2 * m.t))
			pawns[i].position.y += Math.sin(m.t * Math.PI) * 0.8
			// The pawn whose turn it is bobs gently
			if (m.t === 1 && current.turn === i && current.winner === null) {
				pawns[i].position.y += Math.abs(Math.sin(now / 350)) * 0.08
			}
			if (current.winner === i) {
				pawns[i].rotation.y += dt * 3
			}
		})
		for (const wall of walls.values()) {
			wall.mesh.position.y += (wall.y - wall.mesh.position.y) * Math.min(1, dt * 12)
		}
		markers.forEach(marker => marker.material.opacity = 0.45 + Math.sin(now / 250) * 0.15)
		renderer.render(scene, camera)
	}

	function update(next, nextPlayers) {
		const changed = next.history.length !== current.history.length || next.round !== current.round
		current = next
		here = nextPlayers
		nextPlayers.forEach(p => names.set(p.id, p.name))
		if (changed) {
			wallMode = false
			if (next.winner !== null) {
				sound('ready')
			} else if (next.history.length) {
				sound(next.turn === me() ? 'ding' : 'click')
			}
		}
		syncWalls()
		syncPawns()
		drawInterface()
		refresh()
		scheduleAI()
	}

	update(state, players)
	frame = requestAnimationFrame(loop)

	return {
		update,
		destroy() {
			cancelAnimationFrame(frame)
			clearTimeout(aiTimer)
			removeEventListener('keydown', onKey)
			removeEventListener('resize', resize)
			renderer.dispose()
			renderer.forceContextLoss()
			root.remove()
		},
		// Handy for debugging and tests
		debug: {
			get state() {
				return current
			},
			// Screen position of a world point, so tests can click the real board
			screen(x, z) {
				camera.updateMatrixWorld()
				const p = new THREE.Vector3(x, TOP, z).project(camera)
				return {x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight}
			}
		}
	}
}
