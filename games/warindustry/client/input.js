// Mouse and keyboard: moving the camera, selecting and giving orders
import {STRUCTURES, VEHICLES} from '../data.js'
import {DEPTH, WIDTH} from '../sim/grid.js'
import {canRally, fits, footprint} from '../sim/factory.js'
import {flightPath} from '../sim/flights.js'
import {worldToFactory} from './scene.js'

const PAN = {KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0]}
const COMMANDS = {KeyQ: 'attack', KeyE: 'defend', KeyR: 'retreat', KeyB: 'bombard', KeyM: 'move', KeyG: 'collect', KeyU: 'unload'}

// game holds what the screen shares: view, selection, tool, watching, waiting, toast(), act(), select(), setTool(), factories(), goHome(), goFactory(), goAlert(), toggleFly()
export function createInput(root, world, actors, game) {
	const canvas = world.renderer.domElement
	const box = document.createElement('div')
	box.className = 'wi-select'
	box.hidden = true
	root.append(box)
	const keys = new Set()
	const groups = {}
	const mouse = {x: innerWidth / 2, y: innerHeight / 2}
	let drag = null

	// Spectators can look at anyone's units, but not order them around
	const own = () => game.view.units.filter(u => game.watching || u.owner === game.view.side)
	const selected = () => own().filter(u => game.selection.has(u.id))
	const playing = () => game.view.winner === null && !game.spectator

	function nearest(list, x, y, limit, height = 1) {
		let best = null
		for (const item of list) {
			const p = world.project(item.x, item.z, height)
			const d = Math.hypot(p.x - x, p.y - y)
			if (d < limit) {
				limit = d
				best = item
			}
		}
		return best
	}

	// How many pixels a metre takes at the middle of the screen
	const scale = () => innerHeight / (world.look.distance * 0.77)

	function machineAt(x, y) {
		const at = world.pick(x, y)
		for (const {side, me} of at ? game.factories() : []) {
			const cell = worldToFactory(side, at.x, at.z)
			const machine = me.machines.find(m => {
				const {w, h} = footprint(m)
				return cell.x >= m.x && cell.x < m.x + w && cell.y >= m.y && cell.y < m.y + h
			})
			if (machine) {
				return machine
			}
		}
	}

	// A click next to a vehicle counts as well, unless there is something else under the cursor
	const onUnit = (units, x, y) => nearest(units, x, y, Math.max(16, scale() * 2.5))
	const byUnit = (units, x, y) => nearest(units, x, y, Math.max(24, scale() * 3.5))
	const enemyAt = (x, y) => {
		const units = game.view.units.filter(u => u.owner !== game.view.side)
		return onUnit(units, x, y) ??
			nearest([...game.view.sites.filter(s => ['enemy', 'guard'].includes(s.side)), ...game.view.hqs.filter(h => h.owner !== game.view.side && h.seen)], x, y, scale() * 5, 2) ??
			byUnit(units, x, y)
	}
	const wreckAt = (x, y) => nearest(game.view.wrecks.filter(w => w.owner === game.view.side && w.left !== undefined), x, y, Math.max(16, scale() * 3))
	const homeAt = (x, y) => nearest(game.view.hqs.filter(h => h.owner === game.view.side), x, y, scale() * 7, 2)
	const siteAt = (x, y) => nearest(game.view.sites, x, y, Math.max(16, scale() * 4))
	const buildingAt = (x, y) => siteAt(x, y) ?? nearest(game.view.hqs.filter(h => game.watching || h.owner === game.view.side), x, y, scale() * 7, 2) ?? machineAt(x, y)
	const ownAt = (x, y) => onUnit(own(), x, y) ?? (buildingAt(x, y) ? null : byUnit(own(), x, y))

	// queue: do it after what they were told before
	function order(name, x, y, queue) {
		const at = world.pick(x, y)
		const units = selected()
		if (!at || !units.length || !playing()) {
			return
		}
		game.act({type: 'order', ids: units.map(u => u.id), order: name, queue, ...at})
		actors.ping(at.x, at.z, name)
	}

	const ownMachines = () => game.view.me?.machines.filter(m => canRally(m.type)) ?? []

	// Where the finished vehicles of these factories gather
	function setRally(machines, x, y) {
		const at = world.pick(x, y)
		if (!at || !playing()) {
			return
		}
		if (Math.abs(at.x) > WIDTH / 2 || Math.abs(at.z) > DEPTH / 2) {
			game.toast('Pick a place on the battlefield', 'bad')
			return
		}
		machines.forEach(m => game.act({type: 'rally', id: m.id, x: at.x, z: at.z}))
		actors.ping(at.x, at.z, 'rally')
	}

	// Right click does what makes sense for the thing under the cursor
	function smartOrder(x, y, queue) {
		const units = selected()
		const machines = ownMachines().filter(m => game.selection.has(m.id))
		if (machines.length) {
			setRally(machines, x, y)
			return
		}
		if (!units.length || !playing()) {
			return
		}
		const ids = units.map(u => u.id)
		const enemy = enemyAt(x, y)
		if (enemy) {
			// A building that is only remembered may be gone, so they go and look
			game.act({type: 'order', ids, queue, ...(enemy.seen === false ? {order: 'attack', x: enemy.x, z: enemy.z} : {order: 'focus', target: enemy.id})})
			actors.ping(enemy.x, enemy.z, 'focus')
			return
		}
		const site = siteAt(x, y)
		const trucks = units.filter(u => u.cargo)
		const jeeps = units.filter(u => VEHICLES[u.type].scrap)
		const wreck = jeeps.length && wreckAt(x, y)
		// A finished depot takes supplies back, unless it needs them itself
		const depot = site?.side === 'mine' && site.kind === 'depot' && site.status === 'active' && site.hp >= STRUCTURES.depot.hp ? site : null
		const store = trucks.length && (homeAt(x, y) ?? depot)
		if (wreck || store) {
			const [able, name, goal] = wreck ? [jeeps, 'collect', wreck] : [trucks, 'unload', store]
			game.act({type: 'order', ids: able.map(u => u.id), order: name, target: goal.id, queue})
			actors.ping(goal.x, goal.z, name)
			const rest = units.filter(u => !able.includes(u)).map(u => u.id)
			if (rest.length) {
				game.act({type: 'order', ids: rest, order: 'move', queue, x: goal.x, z: goal.z})
			}
			return
		}
		if (site && trucks.length && site.side !== 'mine' && !site.plan) {
			// The trucks leave as soon as the player has decided
			game.select([site.id], false)
			game.waiting = {site: site.id, ids: trucks.map(u => u.id), queue}
			game.toast('Choose what to build there first', 'bad')
			return
		}
		if (site && trucks.length) {
			game.act({type: 'order', ids: trucks.map(u => u.id), order: 'supply', site: site.id, queue})
			actors.ping(site.x, site.z, 'supply')
			if (trucks.length === units.length) {
				return
			}
		}
		const at = world.pick(x, y)
		if (at) {
			game.act({type: 'order', ids: units.filter(u => !site || !u.cargo).map(u => u.id), order: 'move', queue, ...at})
			actors.ping(at.x, at.z, 'move')
		}
	}

	function click(x, y, add) {
		const unit = ownAt(x, y)
		if (unit) {
			game.select([unit.id], add)
			return
		}
		const thing = buildingAt(x, y)
		game.select(thing ? [thing.id] : [], false)
	}

	function boxSelect(add) {
		const [x1, x2] = [drag.x, mouse.x].sort((a, b) => a - b)
		const [y1, y2] = [drag.y, mouse.y].sort((a, b) => a - b)
		const inside = own().filter(u => {
			const p = world.project(u.x, u.z, 1)
			return p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2
		})
		// Dragging over an army shouldn't pick up the trucks passing through it
		const fighters = inside.filter(u => VEHICLES[u.type].weapon)
		game.select((fighters.length ? fighters : inside).map(u => u.id), add)
	}

	function ghostMachine() {
		const at = world.pick(mouse.x, mouse.y)
		if (!at) {
			return null
		}
		const {machine, turned} = game.tool
		const {w, h} = footprint({type: machine, turned})
		const cell = worldToFactory(game.view.side, at.x, at.z)
		return {type: machine, turned, x: Math.round(cell.x - w / 2), y: Math.round(cell.y - h / 2)}
	}

	// Tools of the testing mode stay until they are put away
	function useTestTool({type, player, vehicle, kind, seconds}, x, y) {
		const at = world.pick(x, y)
		const site = siteAt(x, y)
		if (type === 'spawn' && at) {
			game.act({type: 'test', do: 'spawn', player, vehicle, ...at})
			actors.ping(at.x, at.z, 'move')
		} else if (type === 'found' && site) {
			game.act({type: 'test', do: 'site', player, site: site.id, kind})
		} else if (type === 'shield' && site) {
			if (site.kind) {
				game.act({type: 'test', do: 'shield', site: site.id, seconds})
			} else {
				game.toast('Place a building there first', 'bad')
			}
		} else if (type === 'erase') {
			const unit = onUnit(game.view.units, x, y) ?? (site ? null : byUnit(game.view.units, x, y))
			if (unit) {
				game.act({type: 'test', do: 'remove', id: unit.id})
			} else if (site) {
				game.act({type: 'test', do: 'site', site: site.id, kind: null})
			}
		}
	}

	function useTool(x, y, keep) {
		const {tool} = game
		if (['spawn', 'found', 'erase', 'shield'].includes(tool.type)) {
			useTestTool(tool, x, y)
			return
		}
		if (tool.type === 'order') {
			const site = tool.order === 'supply' && siteAt(x, y)
			if (site) {
				game.act({type: 'order', ids: selected().map(u => u.id), order: 'supply', site: site.id, queue: keep})
			} else if (tool.order !== 'supply') {
				order(tool.order, x, y, keep)
			}
		} else if (tool.type === 'rally') {
			setRally(ownMachines().filter(m => keep || m.id === tool.machine || m.type === tool.group), x, y)
			game.setTool(null)
			return
		} else if (tool.type === 'flight') {
			const at = world.pick(x, y)
			const plane = game.view.me.ready.find(r => r.type === tool.vehicle)
			if (at && plane) {
				game.act({type: 'deploy', id: plane.id, ...at})
				actors.ping(at.x, at.z, 'move')
			}
		} else if (tool.type === 'place') {
			const {type, ...spot} = ghostMachine() ?? {}
			if (!type || !fits(game.view.me.machines, {type, ...spot})) {
				return
			}
			// Read before building, because the host's view changes at once
			const free = [...game.view.me.free]
			game.act({type: 'build', machine: type, ...spot})
			// Straight on to the next free machine
			if (free.includes(type) && !keep) {
				free.splice(free.indexOf(type), 1)
				game.setTool(free.length ? {type: 'place', machine: free[0], turned: false} : null)
				return
			}
		}
		if (!keep) {
			game.setTool(null)
		}
	}

	function onDown(e) {
		mouse.x = e.clientX
		mouse.y = e.clientY
		if (world.flying) {
			e.preventDefault()
			drag = {turn: true, moved: false}
		} else if (e.button === 1) {
			e.preventDefault()
			drag = {pan: true}
		} else if (e.button === 2) {
			if (game.tool) {
				game.setTool(null)
			} else {
				smartOrder(e.clientX, e.clientY, e.shiftKey)
			}
		} else if (game.tool) {
			useTool(e.clientX, e.clientY, e.shiftKey)
		} else {
			drag = {x: e.clientX, y: e.clientY}
		}
	}

	function onMove(e) {
		mouse.x = e.clientX
		mouse.y = e.clientY
		if (drag?.turn) {
			drag.moved = true
			world.turn(e.movementX, e.movementY)
		} else if (drag?.pan) {
			world.pan(-e.movementX / scale(), -e.movementY / scale())
		} else if (drag && Math.hypot(mouse.x - drag.x, mouse.y - drag.y) > 10) {
			box.hidden = false
			Object.assign(box.style, {
				left: `${Math.min(drag.x, mouse.x)}px`, top: `${Math.min(drag.y, mouse.y)}px`,
				width: `${Math.abs(mouse.x - drag.x)}px`, height: `${Math.abs(mouse.y - drag.y)}px`
			})
		}
	}

	function onUp(e) {
		if (drag && !drag.pan && !drag.moved && e.button === 0) {
			if (box.hidden) {
				click(e.clientX, e.clientY, e.shiftKey)
			} else {
				boxSelect(e.shiftKey)
			}
		}
		box.hidden = true
		drag = null
	}

	// Every unit of the same kind on the screen
	function onDouble(e) {
		const unit = ownAt(e.clientX, e.clientY)
		if (unit) {
			game.select(own().filter(u => {
				const p = world.project(u.x, u.z)
				return u.type === unit.type && p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight
			}).map(u => u.id), e.shiftKey)
		}
	}

	function onKey(e) {
		// Typing into the testing menu
		if (e.target.matches?.('input[type=text]')) {
			if (e.code === 'Escape') {
				e.target.blur()
			}
			return
		}
		if (e.ctrlKey || e.metaKey || e.altKey) {
			return
		}
		if (e.code.startsWith('Arrow') || e.code === 'Space') {
			e.preventDefault()
		}
		keys.add(e.code)
		if (e.repeat) {
			return
		}
		const digit = /^Digit([1-9])$/.exec(e.code)?.[1]
		if (digit) {
			// Not Ctrl, browsers use that to switch tabs
			if (e.shiftKey) {
				groups[digit] = selected().map(u => u.id)
			} else if (groups[digit]) {
				game.select(groups[digit], false)
			}
		} else if (e.code === 'KeyR' && game.tool?.type === 'place') {
			game.setTool({...game.tool, turned: !game.tool.turned})
		} else if (e.code === 'KeyC') {
			game.toggleFly()
		} else if (!game.spectator && COMMANDS[e.code]) {
			game.command(COMMANDS[e.code], e.shiftKey)
		} else if (e.code === 'KeyV') {
			game.command('mode')
		} else if (e.code === 'Delete') {
			game.command('destruct')
		} else if (e.code === 'KeyX') {
			game.command('stop')
		} else if (e.code === 'KeyF') {
			game.goFactory()
		} else if (e.code === 'KeyH') {
			game.goHome()
		} else if (e.code === 'Space') {
			game.goAlert()
		} else if (e.code === 'Escape') {
			if (game.tool || game.arming) {
				game.setTool(null)
			} else {
				game.select([], false)
			}
		}
	}

	const onKeyUp = e => keys.delete(e.code)
	const onBlur = () => keys.clear()
	const onWheel = e => {
		e.preventDefault()
		if (world.flying) {
			world.flyBy(0, 0, -e.deltaY * 0.08)
		} else {
			world.zoom(Math.exp(e.deltaY * 0.001))
		}
	}
	const noMenu = e => e.preventDefault()

	canvas.addEventListener('pointerdown', onDown)
	canvas.addEventListener('dblclick', onDouble)
	canvas.addEventListener('wheel', onWheel, {passive: false})
	root.addEventListener('contextmenu', noMenu)
	addEventListener('pointermove', onMove)
	addEventListener('pointerup', onUp)
	addEventListener('keydown', onKey)
	addEventListener('keyup', onKeyUp)
	addEventListener('blur', onBlur)

	return {
		draw(dt) {
			const pressed = code => keys.has(code) ? 1 : 0
			const speed = world.look.distance * 1.1 * dt
			for (const [key, [x, y]] of Object.entries(PAN)) {
				if (!keys.has(key)) {
					continue
				}
				if (world.flying) {
					const pace = dt * (pressed('ShiftLeft') ? 170 : 60)
					world.flyBy(x * pace, 0, -y * pace)
				} else {
					world.pan(x * speed, y * speed)
				}
			}
			if (world.flying) {
				world.flyBy(0, (pressed('KeyE') - pressed('KeyQ')) * dt * (pressed('ShiftLeft') ? 120 : 45), 0)
			}
			const machine = game.tool?.type === 'place' ? ghostMachine() : null
			actors.showGhost(machine, machine && fits(game.view.me.machines, machine))
			// Planes that are deployed, or placed in testing mode for either side
			const {vision, radius} = ['flight', 'spawn'].includes(game.tool?.type) && VEHICLES[game.tool.vehicle].flight || {}
			const owner = game.tool?.player ?? game.view.side
			const at = vision || radius ? world.pick(mouse.x, mouse.y) : null
			actors.showArea(at, vision ?? radius)
			actors.showRoute(at && flightPath(game.tool.vehicle, owner, game.view.hqs[owner], at))
			canvas.style.cursor = game.tool ? 'crosshair' : ''
		},
		destroy() {
			removeEventListener('pointermove', onMove)
			removeEventListener('pointerup', onUp)
			removeEventListener('keydown', onKey)
			removeEventListener('keyup', onKeyUp)
			removeEventListener('blur', onBlur)
		}
	}
}
