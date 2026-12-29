// The panels around the battlefield. Everything here is drawn from the player's own view
import {AI, FACTORY, HQ, MACHINES, RULES, STRUCTURES, VEHICLES} from '../data.js'
import {price, salvage} from '../sim/factory.js'
import {GROUPS, LOUDEST} from './sound.js'

const BUILD_ORDER = ['extractor', 'generator', 'storage', 'light', 'heavy', 'aircraft']
const ABOUT = {
	generator: d => `+${d.supply} power`,
	extractor: d => `+${d.income} materials/s · ${d.power} power`,
	storage: d => `+${d.storage} storage`,
	light: d => `Jeeps and trucks · ${d.power} power`,
	heavy: d => `Tanks and artillery · ${d.power} power`,
	aircraft: d => `Recon planes · ${d.power} power`,
	turret: () => 'Shoots enemies nearby',
	radio: () => 'Sees very far, but not into forests',
	depot: () => 'Deploy vehicles from here'
}
const EARNS = `+${RULES.positionIncome} materials/s`
const SITE_TITLES = {neutral: 'Free forward position', unknown: 'Forward position, not in sight', enemy: 'Enemy position', mine: ''}
const COMMANDS = [['attack', 'Attack', 'Q'], ['move', 'Move', 'M'], ['defend', 'Defend', 'E'], ['retreat', 'Retreat', 'R'], ['stop', 'Stop', 'X']]
const TOOL_HINTS = {
	attack: 'Click where to attack. Units fight whatever they meet on the way',
	move: 'Click where to go',
	defend: 'Click the place to hold',
	retreat: 'Click a safe place. Units hold their fire until they arrive',
	bombard: 'Click a target within 70 m, even in the fog. Keeps firing until ordered otherwise'
}

const HELP = `
	<h2>How to play</h2>
	<p>Destroy the enemy HQ. Grow your factory, deploy vehicles and take the forward positions between the bases.</p>
	<ul>
		<li><b>Select</b> with left click or by dragging. <b>Right click</b> to move, or on an enemy to attack it.</li>
		<li><b>Q</b> attack, <b>M</b> move, <b>E</b> defend, <b>R</b> retreat, <b>B</b> bombard, <b>X</b> stop, <b>V</b> silent mode.</li>
		<li><b>WASD</b>, arrows or middle drag move the camera, the wheel zooms. <b>F</b> factory, <b>H</b> HQ, <b>Space</b> last alert.</li>
		<li><b>Shift+1-9</b> saves a group, <b>1-9</b> selects it. Double click selects all of a kind.</li>
		<li>Select a <b>forward position</b>, choose a building and send supply trucks. Each carries ${VEHICLES.truck.cargo} materials.</li>
		<li>Every finished forward position earns <b>${EARNS}</b> without power. Each further extractor costs ${MACHINES.extractor.costStep} more than the last.</li>
		<li><b>Forests</b> hide vehicles until an enemy almost touches them. Firing gives them away, so use silent mode for ambushes.</li>
		<li><b>Artillery</b> outranges everything and flattens forests, but is nearly blind and slow.</li>
	</ul>`

const WATCH_HELP = `
	<h2>Spectating</h2>
	<p>You see everything either player sees, and both factories.</p>
	<ul>
		<li><b>WASD</b>, arrows or middle drag move the camera, the wheel zooms. Click the minimap to jump.</li>
		<li><b>C</b> switches the free camera on and off. Drag to look around, <b>E</b> and <b>Q</b> go up and down, <b>Shift</b> is faster.</li>
		<li><b>H</b> and <b>F</b> switch between the HQs and factories, <b>Space</b> goes to the last alert.</li>
		<li>Click any vehicle, building or machine to see its details.</li>
	</ul>`

// Without the values, because a changed text would redraw the slider while it is being dragged
const SOUND_SLIDERS = `
	<h3>Sounds<button data-act='{"ui":"resetSounds"}'>Reset</button></h3>
	<div class="wi-sounds">${Object.entries(GROUPS).map(([id, {name}]) =>
		`<label><span>${name}</span><input type="range" min="0" max="${LOUDEST}" step="0.05" data-sound="${id}"><output></output></label>`).join('')}</div>`

const attribute = action => `data-act='${JSON.stringify(action)}'`
const button = (label, action, {off = false, on = false, title = ''} = {}) =>
	`<button ${attribute(action)} title="${title}" class="${on ? 'on' : ''}" ${off ? 'disabled' : ''}>${label}</button>`
const meter = (share, className = '') => `<div class="wi-meter ${className}"><i style="width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%"></i></div>`
const clock = time => `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`

// Players choose their own names
const safe = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

export function createUI(root, game, {leave, endGame}) {
	const {spectator} = game
	const page = document.createElement('div')
	page.className = spectator ? 'wi-ui spectator' : 'wi-ui'
	page.innerHTML = `
		<div class="wi-top"><div class="wi-stats"></div><div class="wi-hqs"><b class="wi-me"></b><span class="wi-score"></span><b class="wi-foe"></b></div>
			<div class="wi-exit"><label class="wi-volume" title="Sound volume">🔊<input type="range" min="0" max="1" step="0.05" aria-label="Sound volume"></label><button data-act='{"ui":"help"}'>Help</button>${endGame ? `<button data-act='{"ui":"end"}'>Back to lobby</button>` : ''}<button data-act='{"ui":"leave"}'>Leave</button></div></div>
		<div class="wi-side"></div>
		<div class="wi-left"></div>
		<div class="wi-map"><canvas></canvas><div>${button(spectator ? 'HQs (H)' : 'HQ (H)', {ui: 'home'})}${button(spectator ? 'Factories (F)' : 'Factory (F)', {ui: 'factory'})}${spectator ? button('Free camera (C)', {ui: 'fly'}) : ''}</div></div>
		<div class="wi-panel"></div>
		<div class="wi-hint"></div>
		<div class="wi-toasts"></div>
		<div class="wi-modal" hidden></div>`
	root.append(page)
	const $ = name => page.querySelector(`.wi-${name}`)
	const drawn = new Map()
	let help = false
	let sound = null

	// Only touch the page when something changed
	function put(name, html) {
		if (drawn.get(name) !== html) {
			drawn.set(name, html)
			$(name).innerHTML = html
			return true
		}
		return false
	}

	function showLevels() {
		for (const slider of $('modal').querySelectorAll('[data-sound]')) {
			const level = sound.level(slider.dataset.sound)
			slider.value = level
			slider.nextElementSibling.textContent = `${Math.round(level * 100)}%`
		}
	}

	page.addEventListener('input', ({target}) => {
		if (target.dataset.sound) {
			sound.setLevel(target.dataset.sound, +target.value)
			showLevels()
		} else if (target.closest('.wi-volume')) {
			sound.setVolume(+target.value)
		}
	})
	page.addEventListener('change', ({target}) => {
		if (target.dataset.sound) {
			sound.preview(target.dataset.sound)
		}
		// Otherwise the arrow keys would move the slider along with the camera
		target.blur()
	})

	function run(action) {
		if (action.ui === 'leave') {
			leave()
		} else if (action.ui === 'end') {
			endGame()
		} else if (action.ui === 'help') {
			help = !help
			update()
		} else if (action.ui === 'resetSounds') {
			Object.keys(GROUPS).forEach(id => sound.setLevel(id, 1))
			showLevels()
		} else if (action.ui === 'home') {
			game.goHome()
		} else if (action.ui === 'factory') {
			game.goFactory()
		} else if (action.ui === 'fly') {
			game.toggleFly()
		} else if (action.ui === 'command') {
			game.command(action.name)
		} else if (action.ui === 'tool') {
			game.setTool(action.tool)
		} else if (action.ui === 'point') {
			game.setPoint(action.id)
		} else if (action.ui === 'select') {
			game.select([action.id], false)
		} else {
			game.act(action)
		}
	}

	// Panels are redrawn while the mouse is down, so a normal click could get lost
	function onPress(e) {
		const target = e.target.closest?.('[data-act]')
		// Keyboard clicks have no detail
		if (target && !target.disabled && (e.type === 'pointerdown' ? e.button === 0 : e.detail === 0)) {
			e.preventDefault()
			run(JSON.parse(target.dataset.act))
		}
	}
	page.addEventListener('pointerdown', onPress)
	page.addEventListener('click', onPress)

	const count = list => list.reduce((all, {type}) => ({...all, [type]: (all[type] ?? 0) + 1}), {})

	function stats({me}) {
		const short = me.usage > me.supply
		const income = me.materials >= me.capacity ? 'full' : `+${me.income}/s`
		return `<span title="Materials in storage, and what extractors and forward positions earn">Materials <b>${me.materials}</b>/${me.capacity} <small>${income}</small></span>
			<span title="Power used and generated" class="${short ? 'bad' : ''}">Power <b>${me.usage}</b>/${me.supply}</span>
			<span title="Vehicles on the battlefield">Army <b>${me.army}</b>/${RULES.unitCap}</span>`
	}

	// One player's whole economy, for spectators
	function overview(player) {
		const me = game.view.factories[player]
		const machines = Object.entries(count(me.machines.filter(m => !MACHINES[m.type].makes)))
		const ready = Object.entries(count(me.ready))
		const list = (items, defs, empty) => `<p>${items.map(([type, n]) => `${n} × ${defs[type].name}`).join('<br>') || empty}</p>`
		return `<section class="${player ? 'foe' : 'own'}"><h3>${safe(game.names[player])}</h3><div class="wi-numbers">${stats({me})}</div></section>
			<section><h3>Ready to deploy</h3>${list(ready, VEHICLES, 'Nothing')}</section>
			${production({me}, true)}
			<section><h3>Other machines</h3>${list(machines, MACHINES, 'None yet')}</section>`
	}

	function production({me}, watching = false) {
		const factories = me.machines.filter(m => MACHINES[m.type].makes)
		return factories.map(m => {
			const def = MACHINES[m.type]
			if (m.built < 1) {
				return `<section><h3>${def.name}</h3>${meter(Math.round(m.built * 20) / 20, 'build')}</section>`
			}
			const state = !m.on ? 'Switched off' : !m.queue.length ? 'Idle' : !m.powered ? 'No power' : m.waiting ? 'Waiting for materials' : ''
			const queue = m.queue.map((q, i) => watching ? `<span class="${i ? '' : 'on'}">${VEHICLES[q.type].name}</span>` :
				`<button ${attribute({type: 'cancel', id: m.id, item: q.id})} title="Cancel" class="${i ? '' : 'on'}">${VEHICLES[q.type].name} ×</button>`).join('')
			return `<section><h3 ${attribute({ui: 'select', id: m.id})}>${def.name}<small>${state}</small></h3>
				${watching ? '' : `<div class="wi-row">${def.makes.map(type => button(`${VEHICLES[type].name}<small>${VEHICLES[type].cost}</small>`, {type: 'queue', id: m.id, vehicle: type}, {off: m.queue.length >= FACTORY.queueLimit, title: `${VEHICLES[type].time} seconds`})).join('')}</div>`}
				${m.queue.length ? meter(Math.round(m.work * 20) / 20) + `<div class="wi-chips">${queue}</div>` : ''}</section>`
		}).join('')
	}

	function deployment(view) {
		const {me} = view
		const depots = view.sites.filter(s => s.side === 'mine' && s.kind === 'depot' && s.status === 'active')
		const points = [{id: 'base', name: 'Main base'}, ...depots.map((d, i) => ({id: d.id, name: `Depot ${i + 1}`}))]
		const ready = Object.entries(count(me.ready))
		const items = ready.map(([type, n]) => {
			const {id} = me.ready.find(r => r.type === type)
			const name = `${VEHICLES[type].name} ×${n}`
			if (type === 'recon') {
				return button(`${name}<small>pick an area</small>`, {ui: 'tool', tool: {type: 'recon'}}, {on: game.tool?.type === 'recon'})
			}
			if (type === 'truck') {
				return button(`${name}<small>loads ${VEHICLES.truck.cargo}</small>`, {type: 'deploy', id, point: 'base'}, {off: me.materials < VEHICLES.truck.cargo, title: 'Trucks always start from the main base'})
			}
			return button(name, {type: 'deploy', id, point: game.point}, {off: me.army >= RULES.unitCap})
		})
		return `<section><h3>Ready to deploy</h3>
			<div class="wi-chips">${points.map(p => button(p.name, {ui: 'point', id: p.id}, {on: game.point === p.id})).join('')}</div>
			<div class="wi-row">${items.join('') || '<small>Finished vehicles wait here</small>'}</div></section>`
	}

	function unitPanel(units) {
		const kinds = Object.entries(count(units))
		const [only] = units
		const title = units.length === 1 ? `${VEHICLES[only.type].name}<small>${only.hp}/${VEHICLES[only.type].hp}</small>` : kinds.map(([type, n]) => `${n} × ${VEHICLES[type].name}`).join(', ')
		if (spectator) {
			const orders = [...new Set(units.map(u => u.order?.type ?? 'waiting'))].join(', ')
			return `<h3>${title}</h3><p>${only.silent ? 'Silent mode · ' : ''}Orders: ${orders}</p>`
		}
		const silent = units.every(u => u.silent)
		const commands = COMMANDS.map(([name, label, key]) => button(`${label}<small>${key}</small>`, {ui: 'command', name}, {on: game.tool?.order === name}))
		if (units.some(u => VEHICLES[u.type].weapon?.shell)) {
			commands.push(button('Bombard<small>B</small>', {ui: 'command', name: 'bombard'}, {on: game.tool?.order === 'bombard'}))
		}
		commands.push(button(`Silent<small>V</small>`, {ui: 'command', name: 'mode'}, {on: silent, title: 'Only fire back when attacked'}))
		const cargo = units.some(u => u.cargo) ? '<p>Right click a forward position to deliver supplies</p>' : ''
		return `<h3>${title}</h3><div class="wi-row">${commands.join('')}</div>${cargo}`
	}

	function sitePanel(view, site) {
		const def = STRUCTURES[site.kind]
		if (spectator) {
			if (!def) {
				return '<h3>Free forward position</h3>'
			}
			const share = site.status === 'delivering' ? site.delivered / def.cost : site.status === 'building' ? site.progress : site.hp / def.hp
			const status = {delivering: `${site.delivered}/${def.cost} delivered`, building: 'under construction', active: `${site.hp}/${def.hp}`}[site.status]
			return `<h3>${safe(game.names[site.owner])}: ${def.name}<small>${status}</small></h3>${meter(share, site.status === 'active' ? '' : 'build')}`
		}
		if (site.side === 'enemy') {
			return `<h3>Enemy ${def.name.toLowerCase()}<small>${site.status === 'active' ? 'operational' : 'under construction'}</small></h3>${meter(site.hp / def.hp, 'foe')}`
		}
		if (site.side === 'mine' && site.status === 'active') {
			const deploy = site.kind === 'depot' ? `<div class="wi-row">${button('Deploy vehicles here', {ui: 'point', id: site.id}, {on: game.point === site.id})}</div>` : ''
			return `<h3>${def.name}<small>${site.hp}/${def.hp}</small></h3>${meter(site.hp / def.hp)}<p>${EARNS}</p>${deploy}`
		}
		if (site.side === 'mine' && site.status === 'building') {
			return `<h3>${def.name}<small>under construction</small></h3>${meter(site.progress, 'build')}`
		}
		const kind = site.kind ?? site.plan
		const {cost} = STRUCTURES[kind]
		const delivered = site.delivered ?? 0
		const truck = view.me.ready.find(r => r.type === 'truck')
		const trucks = view.me.ready.filter(r => r.type === 'truck').length
		const loads = Math.ceil((cost - delivered) / VEHICLES.truck.cargo)
		const choices = site.kind ? '' : `<div class="wi-row">${Object.entries(STRUCTURES).map(([id, s]) =>
			button(`${s.name}<small>${s.cost}</small>`, {type: 'plan', site: site.id, kind: id}, {on: kind === id, title: ABOUT[id]()})).join('')}</div>`
		return `<h3>${site.kind ? `${def.name}<small>${delivered}/${cost} delivered</small>` : SITE_TITLES[site.side]}</h3>${choices}
			${site.kind ? meter(delivered / cost, 'build') : `<p>${ABOUT[kind]()} · ${EARNS} once built</p>`}
			<div class="wi-row">${button(`Send supply truck<small>${trucks} ready</small>`, {type: 'deploy', id: truck?.id, point: 'base', site: site.id}, {off: !truck || view.me.materials < VEHICLES.truck.cargo})}
			<p>${loads} more load${loads === 1 ? '' : 's'} of ${VEHICLES.truck.cargo} needed</p></div>`
	}

	function machinePanel(machine) {
		const def = MACHINES[machine.type]
		const status = machine.built < 1 ? 'under construction' : !machine.on ? 'switched off' : def.power && !machine.powered && (def.income || machine.queue.length) ? 'stopped' : 'working'
		return `<h3>${def.name}<small>${status}</small></h3><p>${ABOUT[machine.type](def)}</p>${spectator ? '' : `<div class="wi-row">
			${def.power ? button(machine.on ? 'Switch off' : 'Switch on', {type: 'toggle', id: machine.id}) : ''}
			${button(`Demolish<small>+${salvage(machine)}</small>`, {type: 'demolish', id: machine.id})}</div>`}`
	}

	function buildPanel({me}) {
		return `<h3>Build<small>${FACTORY.cols}×${FACTORY.rows} grid</small></h3><div class="wi-row">${BUILD_ORDER.map(type => {
			const def = MACHINES[type]
			const cost = price(me, type)
			const title = cost > me.capacity ? 'Costs more than you can store. Build a storage facility first' : ABOUT[type](def)
			return button(`${def.name}<small>${cost || '<b>Free</b>'} · ${def.w}×${def.h}</small>`, {ui: 'tool', tool: {type: 'place', machine: type, turned: false}},
				{off: me.materials < cost, on: game.tool?.machine === type, title})
		}).join('')}</div>`
	}

	function panel(view) {
		const units = view.units.filter(u => (spectator || u.owner === view.side) && game.selection.has(u.id))
		if (units.length) {
			return unitPanel(units)
		}
		const site = view.sites.find(s => game.selection.has(s.id))
		if (site) {
			return sitePanel(view, site)
		}
		const machine = game.factories().flatMap(f => f.me.machines).find(m => game.selection.has(m.id))
		if (machine) {
			return machinePanel(machine)
		}
		const hq = view.hqs.find(h => game.selection.has(h.id))
		if (hq) {
			return `<h3>${HQ.name}<small>${hq.hp}/${HQ.hp}</small></h3>${meter(hq.hp / HQ.hp)}${spectator ? '' : '<p>Lose this and the match is over</p>'}`
		}
		return !spectator && game.inFactory() ? buildPanel(view) : ''
	}

	function hint() {
		const {tool} = game
		if (game.view.choosing) {
			return spectator ? `${safe(game.names[0])} is choosing an opponent` : ''
		}
		if (game.world?.flying) {
			return 'WASD to fly, drag to look around, E and Q for up and down, Shift for speed · C to leave'
		}
		if (!tool) {
			const free = game.view.me?.free.length
			return free && game.view.winner === null ? `Place your ${free} free machine${free > 1 ? 's' : ''} in the factory (F) to get started` : ''
		}
		const text = tool.type === 'place' ? 'Click to build, R to turn, Shift to build several' : tool.type === 'recon' ? 'Click the area to reveal' : TOOL_HINTS[tool.order]
		return `${text} · Esc to cancel`
	}

	const choice = `
		<h2>Choose your opponent</h2>
		<p>The computer plays by the same rules as you: no extra materials, and the same fog of war.</p>
		<div class="wi-opponents">${Object.entries(AI).map(([level, {name, about}]) => button(`${name}<small>${about}</small>`, {type: 'opponent', level})).join('')}
			${button('Practice<small>An empty enemy base, nobody attacks you</small>', {type: 'opponent', level: null})}</div>`

	function modal(view) {
		if (view.choosing && !spectator && !help) {
			return choice
		}
		if (view.winner === null) {
			return help ? `${spectator ? WATCH_HELP : HELP}${SOUND_SLIDERS}<div class="wi-row">${button('Close', {ui: 'help'})}</div>` : ''
		}
		const won = view.winner === view.side
		const winner = safe(game.names[view.winner])
		const why = spectator ? `${winner} wins${view.reason === 'left' ? ', the other player left' : ''}` : view.reason === 'left' ? 'The other player left' : won ? 'The enemy HQ is destroyed' : 'Your HQ was destroyed'
		const voted = view.votes.includes(view.side)
		const again = view.reason === 'left' || view.side < 0 ? '' : button(voted ? 'Waiting for the other player' : 'Rematch', {type: 'rematch'}, {off: voted})
		const title = view.side < 0 ? 'Match over' : won ? 'Victory' : 'Defeat'
		return `<h2>${title}</h2><p>${why}</p><p>Match time ${clock(view.time)}</p>
			<div class="wi-row">${again}${endGame ? button('Back to lobby', {ui: 'end'}) : ''}${button('Leave', {ui: 'leave'})}</div>`
	}

	function update() {
		const {view} = game
		const mine = Math.max(0, view.side)
		const bar = (hq, foe) => `<span class="${foe ? 'foe' : ''}">${hq.hp === null ? '?' : Math.round(hq.hp / HQ.hp * 100) + '%'}</span>`
		put('score', `${bar(view.hqs[mine])} <time>${clock(view.time)}</time> ${bar(view.hqs[1 - mine], true)}`)
		const box = modal(view)
		if (put('modal', box)) {
			showLevels()
		}
		$('modal').hidden = !box
		if (spectator) {
			put('left', overview(0))
			put('side', overview(1))
		} else {
			put('stats', stats(view))
			put('side', deployment(view) + production(view))
		}
		const info = panel(view)
		put('panel', info)
		$('panel').hidden = !info
		const tip = hint()
		put('hint', tip)
		$('hint').hidden = !tip
	}

	return {
		update,
		map: $('map').querySelector('canvas'),
		useSound(source) {
			sound = source
			$('volume').querySelector('input').value = sound.volume
		},
		names(own, foe) {
			// textContent, because players choose their own names
			$('me').textContent = own
			$('foe').textContent = foe
		},
		toast(text, tone) {
			const node = document.createElement('div')
			node.className = tone
			node.textContent = text
			$('toasts').append(node)
			while ($('toasts').children.length > 4) {
				$('toasts').firstChild.remove()
			}
			setTimeout(() => node.remove(), 4500)
		}
	}
}
