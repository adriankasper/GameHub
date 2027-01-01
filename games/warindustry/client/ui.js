// The panels around the battlefield. Everything here is drawn from the player's own view
import {AI, CENTRE, FACTORY, HQ, MACHINES, NEUTRAL, RULES, SETTINGS, STRUCTURES, VEHICLES} from '../data.js'
import {UNLIMITED, canRally, isInUse, isLimited, isWorking, loadPrice, price, salvage, siteIncome, stockLimit, vehiclePrice} from '../sim/factory.js'
import {countdown, fullHealth, isEndless} from '../sim/sites.js'
import {summary} from './summary.js'
import {matchSettings, saveSetting, settings} from './settings.js'
import {symbol} from './symbols.js'
import {testMenu} from './testing.js'
import {graphs, showMoment} from './graphs.js'
import {GROUPS, LOUDEST} from './sound.js'

const BUILD_GROUPS = [['Economy and army', ['extractor', 'generator', 'storage', 'pool']], ['Vehicle factories', ['light', 'heavy', 'aircraft']]]
// The full names don't fit next to a picture
const SHORT = {extractor: 'Extractor', generator: 'Generator', storage: 'Storage', pool: 'Motor pool', light: 'Light', heavy: 'Heavy', aircraft: 'Aircraft'}
const ABOUT = {
	generator: d => `+${d.supply} power`,
	extractor: d => `+${d.income}/s`,
	storage: d => `+${d.storage} space`,
	pool: d => `+${d.army} army`,
	light: () => 'Scouts, trucks',
	heavy: () => 'Tanks, artillery',
	aircraft: () => 'Planes',
	turret: () => 'Shoots enemies nearby and planes above',
	radio: () => 'Sees very far, but not into forests',
	depot: () => 'Deploy vehicles from here. Repairs vehicles nearby'
}
const VEHICLE_TIPS = {
	jeep: 'Fast, weak against armour. Turns wrecks of your vehicles into a supply truck',
	truck: 'Builds and repairs forward positions, or brings its supplies back',
	tank: 'Strong all-rounder. Keep them apart when bombers are around',
	artillery: 'Outranges everything, but slow and nearly blind',
	recon: 'Reveals a large area for a while, even inside forests. Turrets and the HQ shoot it down',
	bomber: 'Devastating against tanks standing close together, useless against buildings. Turrets and the HQ shoot it down. Shows the area for a moment while it bombs'
}
const SHORT_VEHICLES = {truck: 'Truck', recon: 'Recon'}
const GROUP_NAMES = {light: 'Light', heavy: 'Heavy', aircraft: 'Aircraft'}
// Why a factory stands still, most important first: all of them, or only some
const TROUBLES = {
	power: ['No power', 'without power'],
	materials: ['Needs materials', 'waiting for materials'],
	stock: ['Stock is full', 'fully stocked'],
	off: ['Switched off', 'switched off'],
	building: ['Under construction', 'under construction']
}
// With Shift held
const SEVERAL = 5
const earns = centre => `+${siteIncome(centre)}/s`
const SITE_TITLES = {neutral: 'Free forward position', enemy: 'Enemy position', mine: ''}
const COMMANDS = [['attack', 'Attack', 'Q'], ['move', 'Move', 'M'], ['defend', 'Defend', 'E'], ['retreat', 'Retreat', 'R'], ['stop', 'Stop', 'X']]
const TOOL_HINTS = {
	attack: 'Click where to attack. Units fight whatever they meet on the way',
	move: 'Click where to go',
	defend: 'Click the place to hold',
	retreat: 'Click a safe place. Units hold their fire until they arrive',
	bombard: 'Click a target within 70 m, even in the fog. Keeps firing until ordered otherwise'
}
const TEST_HINTS = {
	spawn: 'Click where it should appear. Planes fly there from their HQ',
	found: 'Click a forward position',
	erase: 'Click a vehicle or a forward position',
	shield: 'Click a building on a forward position'
}

const HELP = `
	<h2>How to play</h2>
	<p>Destroy the enemy HQ. Grow your factory, deploy vehicles and take the forward positions between the bases.</p>
	<ul>
		<li><b>Select</b> with left click or by dragging. <b>Right click</b> to move, or on an enemy to attack it.</li>
		<li><b>Q</b> attack, <b>M</b> move, <b>E</b> defend, <b>R</b> retreat, <b>B</b> bombard, <b>X</b> stop, <b>V</b> silent mode, <b>Del</b> twice to self-destruct.</li>
		<li>Hold <b>Shift</b> while giving orders to line them up. Vehicles follow them one after another.</li>
		<li><b>WASD</b>, arrows or middle drag move the camera, the wheel zooms. <b>F</b> factory, <b>H</b> HQ, <b>Space</b> last alert.</li>
		<li><b>Shift+1-9</b> saves a group, <b>1-9</b> selects it. Double click selects all of a kind.</li>
		<li>Select a <b>forward position</b>, choose a building and send supply trucks. Each carries ${VEHICLES.truck.cargo} materials.</li>
		<li>Every finished forward position earns <b>${earns(false)}</b> without power, whatever is built there. The one in the centre of the map earns <b>${earns(true)}</b>. Each further extractor costs ${MACHINES.extractor.costStep} more than the last.</li>
		<li>A <b>neutral turret</b> guards the centre and shoots at both sides. Nobody can damage it for the first ${CENTRE.truce / 60} minutes. After that it takes at least three tanks, and the position is free for whoever brings supplies first.</li>
		<li><b>Construction sites</b> are weak until they are finished. Four scouts can tear one down in time.</li>
		<li>With a <b>rally point</b>, finished vehicles drive there on their own, fight what they meet and hold the place. </li>
		<li>Order vehicles in the <b>production list</b> on the right: the factory with the least to do makes them. <b>Right click</b> takes one back, <b>Shift+click</b> makes or deploys ${SEVERAL}. ${symbol('repeat')} keeps making a vehicle whenever a factory has no other orders.</li>
		<li>Up to ${SETTINGS.army.start} vehicles can be on the battlefield. A <b>motor pool</b> adds ${MACHINES.pool.army}. Of each kind a few more can wait to be deployed: factories skip a kind that is fully stocked. <b>Self-destruct</b> vehicles to make room for better ones.</li>
		<li><b>Forests</b> hide vehicles until an enemy almost touches them, but only where enough trees stand together to cover the whole vehicle. Firing gives them away, so use silent mode for ambushes. Your vehicles look <b>darker</b> while no enemy you know of can see them there.</li>
		<li><b>Artillery</b> outranges everything and flattens forests, but is nearly blind and slow.</li>
		<li><b>Bombers</b> punish tanks that stand close together. <b>Recon planes</b> see even into forests. <b>Turrets</b> and the <b>HQ</b> shoot down every plane that comes within their range.</li>
		<li>Out of sight, a forward position looks the way you last saw it. It may have changed since.</li>
		<li>Vehicles the enemy destroys leave <b>wrecks</b> for ${RULES.wreckTime / 60} minutes. <b>G</b> sends scouts to collect yours: ${VEHICLES.jeep.scrap} of them turn a scout into a loaded supply truck.</li>
		<li><b>U</b> brings a truck's supplies back to the nearest HQ or depot, for ${VEHICLES.truck.cargo} materials. That can be more than you have room for. The truck is used up.</li>
		<li>Vehicles are <b>repaired</b> near your HQ and depots. A supply truck repairs a damaged position.</li>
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

const option = (name, title, about) =>
	`<label class="wi-option"><input type="checkbox" data-option="${name}" ${settings[name] ? 'checked' : ''}><span>${title}<small>${about}</small></span></label>`
const graphics = () => `<h3>Graphics</h3>${option('simpleFog', 'Simple fog', 'Flat fog instead of clouds. Try this if the game is not running smoothly')}`

const attribute = action => `data-act='${JSON.stringify(action)}'`
const button = (label, action, {off = false, on = false, title = ''} = {}) =>
	`<button ${attribute(action)} title="${title}" class="${on ? 'on' : ''}" ${off ? 'disabled' : ''}>${label}</button>`
const icon = (type, size = '') => `<i class="wi-icon ${size} i-${type}"></i>`
// A button with a picture. note is the line below the name, badge the number in the corner
const tile = (type, name, note, action, {badge = '', ...options} = {}) =>
	button(`${icon(type)}<span>${name}<small>${note}</small></span>${badge ? `<b class="wi-badge">${badge}</b>` : ''}`, action, options)
const cost = (amount, short) => `<span class="wi-cost ${short ? 'bad' : ''}">${amount || 'Free'}</span>`
// Named bars below each other: [name, share, text, colour]
const bars = rows => `<div class="wi-bars">${rows.map(([name, share, text, className]) => `<span>${name}</span>${meter(share, className)}<small>${text}</small>`).join('')}</div>`
const meter = (share, className = '') => `<div class="wi-meter ${className}"><i style="width:${Math.round(Math.max(0, Math.min(1, share)) * 100)}%"></i></div>`
const clock = time => `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`

// Players choose their own names
const safe = text => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)

export function createUI(root, game, {leave, endGame}) {
	const {spectator} = game
	const page = document.createElement('div')
	page.className = 'wi-ui'
	page.innerHTML = `
		<div class="wi-top"><div class="wi-stats"></div><div class="wi-hqs"><b class="wi-me"></b><span class="wi-score"></span><b class="wi-foe"></b></div>
			<div class="wi-exit"><button class="on wi-results" data-act='{"ui":"results"}' hidden>Results</button><label class="wi-volume" title="Sound volume">${symbol('volume')}<input type="range" min="0" max="1" step="0.05" aria-label="Sound volume"></label><button data-act='{"ui":"help"}'>Help</button>${endGame ? `<button data-act='{"ui":"end"}'>Back to lobby</button>` : ''}<button data-act='{"ui":"leave"}'>Leave</button></div></div>
		<div class="wi-side"></div>
		<div class="wi-left"></div>
		<div class="wi-test" hidden></div>
		<div class="wi-map"><canvas></canvas><div>${button(spectator ? 'HQs (H)' : 'HQ (H)', {ui: 'home'})}${button(spectator ? 'Factories (F)' : 'Factory (F)', {ui: 'factory'})}${button('Free camera (C)', {ui: 'fly'})}</div></div>
		<div class="wi-panel"></div>
		<div class="wi-hint"></div>
		<div class="wi-toasts"></div>
		<div class="wi-watchers" hidden><small>Spectators</small><span></span></div>
		<div class="wi-modal" hidden></div>`
	root.append(page)
	const $ = name => page.querySelector(`.wi-${name}`)
	const drawn = new Map()
	let help = false
	// Whether the results are put aside to look at the battlefield
	let aside = false
	// The testing menu: for whom things are placed, and whether it's folded up
	const test = {side: Math.max(0, game.view.side), folded: false, amount: 1000}
	// Which half of the results is shown
	let showGraphs = false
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
		if (target.matches('.wi-amount')) {
			target.value = target.value.replace(/\D/g, '').slice(0, 6)
			test.amount = +target.value
		} else if (target.dataset.sound) {
			sound.setLevel(target.dataset.sound, +target.value)
			showLevels()
		} else if (target.closest('.wi-volume')) {
			sound.setVolume(+target.value)
		}
	})
	page.addEventListener('change', ({target}) => {
		if (target.dataset.option) {
			saveSetting(target.dataset.option, target.checked)
			update()
		}
		if (target.dataset.sound) {
			sound.preview(target.dataset.sound)
		}
		// Otherwise the arrow keys would move the slider along with the camera
		target.blur()
	})

	page.addEventListener('pointermove', ({target, clientX}) => {
		const box = page.querySelector('.wi-graphs')
		if (box) {
			showMoment(box, game.history, Math.max(0, game.view.side), target, clientX)
		}
	})

	// Drawing the menu again must not interrupt typing
	function putTest(html) {
		const typing = !!document.activeElement?.matches('.wi-amount')
		if (put('test', html)) {
			const amount = page.querySelector('.wi-amount')
			if (amount) {
				amount.value = test.amount || ''
				if (typing) {
					amount.focus()
				}
			}
		}
	}

	// later: Shift was held
	function run(action, later) {
		if (action.ui === 'leave') {
			leave()
		} else if (action.ui === 'end') {
			endGame()
		} else if (action.ui === 'help') {
			help = !help
			update()
		} else if (action.ui === 'results') {
			aside = !aside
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
			game.command(action.name, later)
		} else if (action.ui === 'tool') {
			game.setTool(action.tool)
		} else if (action.ui === 'setting') {
			saveSetting(action.name, action.value)
			update()
		} else if (action.ui === 'testSide') {
			test.side = action.side
			const {tool} = game
			// There are no neutral vehicles
			game.setTool(tool?.type === 'spawn' && action.side === NEUTRAL ? null : tool?.player === undefined ? tool : {...tool, player: action.side})
		} else if (action.ui === 'give') {
			game.act({type: 'test', do: 'give', player: action.player, amount: action.sign * test.amount})
		} else if (action.ui === 'graphs') {
			showGraphs = action.on
			update()
		} else if (action.ui === 'foldTest') {
			test.folded = !test.folded
			update()
		} else if (action.ui === 'point') {
			game.setPoint(action.id)
		} else if (action.ui === 'select') {
			game.select([action.id], false)
		} else if (action.ui === 'unrally') {
			game.view.me.machines.filter(m => m.type === action.group).forEach(m => game.act({type: 'rally', id: m.id}))
		} else {
			for (let i = 0; i < (later && ['queue', 'cancel', 'deploy'].includes(action.type) ? SEVERAL : 1); i++) {
				game.act(action)
			}
			const {waiting} = game
			if (action.type === 'plan' && waiting?.site === action.site) {
				game.act({type: 'order', ids: waiting.ids, order: 'supply', site: waiting.site, queue: waiting.queue})
				game.waiting = null
			}
		}
	}

	// Panels are redrawn while the mouse is down, so a normal click could get lost
	function onPress(e) {
		const target = e.target.closest?.('[data-act]')
		// Keyboard clicks have no detail
		if (target && !target.disabled && (e.type === 'pointerdown' ? e.button === 0 : e.detail === 0)) {
			e.preventDefault()
			// That also keeps the amount selected for typing, which would swallow the next keys
			document.activeElement?.blur()
			run(JSON.parse(target.dataset.act), e.shiftKey)
		}
	}
	page.addEventListener('pointerdown', onPress)
	// Some buttons do something else with a right click
	page.addEventListener('pointerdown', e => {
		const target = e.button === 2 && e.target.closest?.('[data-other]')
		if (target) {
			run(JSON.parse(target.dataset.other), e.shiftKey)
		}
	})
	page.addEventListener('click', onPress)

	const limit = most => most === UNLIMITED ? '∞' : most
	const count = list => list.reduce((all, {type}) => ({...all, [type]: (all[type] ?? 0) + 1}), {})

	function stats({me}) {
		const short = me.usage > me.supply
		const income = me.materials >= me.capacity ? 'full' : `+${me.income}/s`
		const store = me.mods.materials ? `<span title="Nothing costs materials right now">${symbol('materials')}Materials <b>∞</b></span>` : `<span title="Materials in storage, and what extractors and forward positions earn">${symbol('materials')}Materials <b>${me.materials}</b>/${me.capacity} <small>${income}</small></span>`
		return `${store}
			<span title="Power used and generated" class="${short ? 'bad' : ''}">${symbol('power')}Power <b>${me.usage}</b>/${me.supply}</span>
			<span title="Vehicles on the battlefield">${symbol('army')}Army <b>${me.army}</b>/${limit(me.armyLimit)}</span>`
	}

	// One player's whole economy, for those who may see both
	function overview(player) {
		const me = game.view.factories[player]
		const machines = Object.entries(count(me.machines.filter(m => !MACHINES[m.type].makes)))
		const list = (items, defs, empty) => `<div class="wi-list">${items.map(([type, n]) => `<span title="${defs[type].name}">${icon(type, 'small')}${n}</span>`).join('') || `<small>${empty}</small>`}</div>`
		return `<section class="${player === Math.max(0, game.view.side) ? 'own' : 'foe'}"><h3>${safe(game.names[player])}</h3><div class="wi-numbers">${stats({me})}</div></section>
			<section>${production({me}, true)}</section>
			<section><h3>Other machines</h3>${list(machines, MACHINES, 'None yet')}</section>`
	}

	// The lamp of a factory, and which trouble it is in
	function factoryStatus(m) {
		if (m.built < 1) {
			return ['idle', 'building']
		}
		if (!m.on) {
			return ['stopped', 'off']
		}
		if (m.paused) {
			return ['waiting', 'stock']
		}
		if (!m.queue.length) {
			return ['idle']
		}
		return !m.powered ? ['stopped', 'power'] : m.waiting ? ['waiting', 'materials'] : ['working']
	}

	// One row for each vehicle, however many factories there are. Rows keep their places, so the hand finds them
	function production({me, sites = []}, watching = false) {
		const amounts = count(me.ready)
		const full = me.army >= me.armyLimit
		const depots = sites.filter(s => s.side === 'mine' && s.kind === 'depot' && s.status === 'active')
		const points = [{id: 'base', name: 'Main base'}, ...depots.map((d, i) => ({id: d.id, name: `Depot ${i + 1}`}))]
		// Spectators see the same, but can't press anything
		const press = (label, action, {className, other, ...options}) => watching ? `<span class="${className} ${options.on ? 'on' : ''}">${label}</span>` :
			button(label, action, options).replace('class="', `${other ? `data-other='${JSON.stringify(other)}' ` : ''}class="${className} `)

		const row = (type, factories) => {
			const {name, flight, time} = VEHICLES[type]
			const made = factories.flatMap(m => m.queue.filter(q => q.type === type)).length
			const begun = factories.filter(m => m.paid && m.queue[0]?.type === type)
			const share = Math.round(Math.max(0, ...begun.map(m => m.work)) * 20) * 5
			const amount = vehiclePrice(me, type)
			const crowded = factories.length > 0 && factories.every(m => m.queue.length >= FACTORY.queueLimit)
			const make = press(`${icon(type, 'small')}<span>${SHORT_VEHICLES[type] ?? name}${watching ? '' : `<small>${crowded ? 'Queue full' : !factories.length ? 'No factory' : cost(amount, me.materials < amount)}</small>`}</span>${made ? `<b>×${made}</b>` : ''}${begun.length ? `<i style="width:${share}%"></i>` : ''}`,
				{type: 'queue', vehicle: type}, {className: 'wi-make', off: crowded || !factories.length, other: {type: 'cancel', vehicle: type}, title: `${name}, takes ${time} s. ${VEHICLE_TIPS[type]}. Shift+click makes ${SEVERAL}, right click takes one back`})
			const repeats = me.repeat.includes(type)
			const again = press(symbol('repeat'), {type: 'repeat', vehicle: type, on: !repeats}, {className: 'wi-again', on: repeats, off: !factories.length && !repeats, title: `${repeats ? 'Stop making' : 'Keep making'} this whenever a factory has no other orders`})
			const waiting = amounts[type] ?? 0
			const load = loadPrice(me, type)
			const short = load > me.materials
			const trouble = !waiting ? 'None' : flight ? '' : full ? 'Army full' : short ? `Needs ${load}` : ''
			const tool = {type: 'flight', vehicle: type}
			const title = trouble === 'Army full' ? 'Build a motor pool, or self-destruct vehicles you no longer need' : `${stockLimit(me, type) === UNLIMITED ? 'Any number' : `Up to ${stockLimit(me, type)}`} can wait here. ${flight ? 'Pick a target on the map' : `${load ? `Takes ${load} materials along and always starts from the main base. ` : ''}Shift+click deploys ${SEVERAL}`}`
			const ready = press(`<b>${waiting}/${limit(stockLimit(me, type))}</b>${watching ? '' : `<small>${trouble || (flight ? 'Launch' : load ? `Load ${load}` : 'Deploy')}</small>`}`,
				flight ? {ui: 'tool', tool} : {type: 'deploy', vehicle: type, point: load ? 'base' : game.point}, {className: `wi-ready ${trouble ? '' : 'can'}`, off: !!trouble, on: flight && game.tool?.type === 'flight' && game.tool.vehicle === type, title})
			return `<div class="wi-vehicle ${watching ? 'low' : ''}">${make}${again}${ready}</div>`
		}

		const groups = Object.entries(MACHINES).filter(([, {makes}]) => makes).map(([group, {name, makes}]) => {
			const factories = me.machines.filter(m => m.type === group)
			const states = factories.map(factoryStatus)
			const lamps = factories.map((m, i) => `<button class="wi-lamp ${states[i][0]}" ${attribute({ui: 'select', id: m.id})} title="${name}${states[i][1] ? `: ${TROUBLES[states[i][1]][0].toLowerCase()}` : ''}. Click to select it"></button>`).join('')
			const worst = Object.keys(TROUBLES).find(key => states.some(([, trouble]) => trouble === key))
			const n = states.filter(([, trouble]) => trouble === worst).length
			const text = !factories.length ? 'No factory yet' : !worst ? '' : n === factories.length ? TROUBLES[worst][0] : `${n} ${TROUBLES[worst][1]}`
			const gathers = factories.some(m => m.rally)
			const rally = watching || !factories.length || !canRally(group) ? '' : `<span>${button(`${symbol('rally')}Rally`, {ui: 'tool', tool: {type: 'rally', group}}, {on: gathers || game.tool?.group === group, title: 'Finished vehicles deploy and drive there on their own'})}${gathers ? button('×', {ui: 'unrally', group}, {title: 'Remove the rally point'}) : ''}</span>`
			const rows = factories.length || makes.some(type => amounts[type]) ? makes.map(type => row(type, factories)).join('') : ''
			return `<section><div class="wi-group"><b>${GROUP_NAMES[group]}</b>${lamps}<small class="${['power', 'materials'].includes(worst) ? 'bad' : ''}">${text}</small>${rally}</div>${rows}</section>`
		})
		const choice = points.length > 1 ? `<div class="wi-chips"><small>Deploy at</small>${points.map(p => button(p.name, {ui: 'point', id: p.id}, {on: game.point === p.id})).join('')}</div>` : ''
		return `${watching ? '' : `<h3>Production</h3>${choice}`}<div class="wi-heads"><small>${watching ? 'Being made' : 'Make <i>right click: one less</i>'}</small><small>Ready</small></div>${groups.join('')}`
	}

	// The numbers that matter when deciding where to send something
	function facts(def) {
		const {weapon, vision, speed} = def
		const range = weapon && `Range <b>${weapon.range} m</b>${weapon.minRange ? ` (not under ${weapon.minRange} m)` : ''}`
		const pace = weapon && `<span title="One shot every ${weapon.reload} s">Attack speed <b>${+(1 / weapon.reload).toFixed(2)}/s</b></span>`
		return `<p class="wi-facts">${[range, weapon && `Damage <b>${weapon.damage}</b>`, pace, vision && `Sight <b>${vision} m</b>`, speed && `Speed <b>${speed}</b>`].filter(Boolean).map(f => `<span>${f}</span>`).join('')}</p>`
	}

	function unitPanel(units) {
		const kinds = Object.entries(count(units))
		const [only] = units
		const title = units.length === 1 ? `<span>${icon(only.type, 'small')} ${VEHICLES[only.type].name}</span><small>${only.repairing ? 'Being repaired · ' : ''}${only.hp}/${VEHICLES[only.type].hp}</small>` : `<span>${kinds.map(([type, n]) => `${icon(type, 'small')} ${n} × ${VEHICLES[type].name}`).join(' ')}</span>`
		const about = kinds.length === 1 ? facts(VEHICLES[only.type]) : ''
		if (game.watching) {
			const orders = [...new Set(units.map(u => u.order?.type ?? 'waiting'))].join(', ')
			return `<h3>${title}</h3>${about}<p>${only.silent ? 'Silent mode · ' : ''}Orders: ${orders}</p>`
		}
		const silent = units.every(u => u.silent)
		const order = (name, label, key, options) => button(`${symbol(name)}${label}<small>${key}</small>`, {ui: 'command', name}, options)
		const commands = COMMANDS.map(([name, label, key]) => order(name, label, key, {on: game.tool?.order === name}))
		if (units.some(u => VEHICLES[u.type].weapon?.shell)) {
			commands.push(order('bombard', 'Bombard', 'B', {on: game.tool?.order === 'bombard'}))
		}
		if (units.some(u => VEHICLES[u.type].scrap)) {
			commands.push(order('collect', 'Collect wrecks', 'G', {on: units.some(u => u.order?.type === 'collect'), title: `Scouts drive to the nearest wrecks of your vehicles. ${VEHICLES.jeep.scrap} turn a scout into a loaded supply truck`}))
		}
		if (units.some(u => u.cargo)) {
			commands.push(order('unload', 'Return supplies', 'U', {on: units.some(u => u.order?.type === 'unload'), title: `Drives to the nearest HQ or depot. You get ${VEHICLES.truck.cargo} materials, the truck is used up`}))
		}
		commands.push(order('mode', 'Silent', 'V', {on: silent, title: 'Only fire back when attacked'}))
		commands.push(order('destruct', game.arming ? 'Click again' : 'Self-destruct', 'Del', {on: game.arming, title: 'Blows up the selected vehicles to make room for others. Nothing is paid back'}))
		const waiting = Math.max(...units.map(u => u.queue?.length ?? 0))
		const queued = waiting ? `<p>${waiting} more order${waiting === 1 ? '' : 's'} waiting</p>` : ''
		const cargo = units.some(u => u.cargo) ? '<p>Right click a forward position to deliver supplies, or your HQ or a depot to bring them back</p>' : ''
		const {scrap} = units.length === 1 ? only : {}
		const wrecks = scrap ? bars([['Wrecks', scrap / VEHICLES[only.type].scrap, `${scrap}/${VEHICLES[only.type].scrap}`, 'build']]) : ''
		return `<h3>${title}</h3>${about}${wrecks}<div class="wi-row wi-orders">${commands.join('')}</div>${queued}${cargo}`
	}

	// Construction and health of an unfinished position. How far the enemy is isn't known
	function siteBars(site) {
		const {cost} = STRUCTURES[site.kind]
		const full = fullHealth(site)
		const rows = [['Health', site.hp / full, `${site.hp}/${full}`, site.side === 'enemy' && !game.watching ? 'foe' : '']]
		if (site.status === 'delivering' && site.delivered !== undefined) {
			rows.unshift(['Supplies', site.delivered / cost, `${site.delivered}/${cost}`, 'build'])
		} else if (site.status === 'building' && site.progress !== undefined) {
			rows.unshift(['Construction', site.progress, `${Math.floor(site.progress * 100)}%`, 'build'])
		}
		return bars(rows)
	}

	const sitePanel = (view, site) => sitePanelText(view, site) + (site.safe > 0 && site.side !== 'guard' ? `<p>Shielded: nothing can damage it${isEndless(site.safe) ? '' : ` for ${countdown(site.safe)}`}</p>` : '')

	function sitePanelText(view, site) {
		const def = STRUCTURES[site.kind]
		if (site.side === 'guard') {
			const full = fullHealth(site)
			return `<h3><span>${icon(site.kind, 'small neutral')} Neutral ${def.name.toLowerCase()}</span><small>${site.safe > 0 ? isEndless(site.safe) ? 'protected' : `protected for ${countdown(site.safe)}` : `${site.seen ? '' : 'Last seen · '}${site.hp}/${full}`}</small></h3>${meter(site.safe > 0 ? Math.min(1, site.safe / CENTRE.truce) : site.hp / full, 'neutral')}
				<p>${def.weapon ? `Guards ${site.centre ? 'the centre' : 'this position'} against both sides, and shoots down planes.` : 'Belongs to nobody.'} ${site.safe > 0 ? 'It can\'t be damaged yet.' : 'Destroy it and the position is free for whoever brings supplies first.'}</p>${facts(def)}`
		}
		if (game.watching) {
			if (!def) {
				return '<h3>Free forward position</h3>'
			}
			const status = {delivering: 'waiting for supplies', building: 'under construction', active: `${site.hp}/${def.hp}`}[site.status]
			return `<h3><span>${icon(site.kind, 'small')} ${safe(game.names[site.owner])}: ${def.name}</span><small>${status}</small></h3>${site.status === 'active' ? meter(site.hp / def.hp) : siteBars(site)}`
		}
		if (site.side === 'enemy') {
			return `<h3>Enemy ${def.name.toLowerCase()}<small>${site.seen ? '' : 'Last seen · '}${site.status === 'active' ? 'operational' : 'under construction'}</small></h3>${site.status === 'active' ? meter(site.hp / def.hp, 'foe') : siteBars(site)}${facts(def)}`
		}
		// Either a new truck from the base, or the nearest one on the battlefield that isn't delivering already
		const ready = view.me.ready.filter(r => r.type === 'truck')
		const trucks = view.units.filter(u => u.owner === view.side && u.cargo)
		const tasks = u => [u.order, ...u.queue].filter(o => o?.type === 'supply')
		const free = trucks.filter(u => !tasks(u).length)
		const far = u => Math.hypot(u.x - site.x, u.z - site.z)
		const closest = free.reduce((a, b) => !a || far(b) < far(a) ? b : a, null)
		const coming = trucks.filter(u => tasks(u).some(o => Math.hypot(o.x - site.x, o.z - site.z) < 1)).length
		const send = () => `<div class="wi-row">
			${button(`${icon('truck', 'small')}New truck<small>${ready.length} ready</small>`, {type: 'deploy', id: ready[0]?.id, point: 'base', site: site.id}, {off: !ready.length || view.me.army >= view.me.armyLimit || view.me.materials < loadPrice(view.me, 'truck'), title: 'Loads at the base and drives here'})}
			${button(`${icon('truck', 'small')}Nearest truck<small>${free.length} free</small>`, {type: 'order', ids: closest ? [closest.id] : [], order: 'supply', site: site.id}, {off: !closest, title: 'Sends the nearest truck that has nothing to deliver yet'})}
			${coming ? `<small>${coming} on the way</small>` : ''}</div>`
		if (site.side === 'mine' && site.status !== 'delivering') {
			const done = site.status === 'active'
			const full = fullHealth(site)
			const deploy = done && site.kind === 'depot' ? button('Deploy vehicles here', {ui: 'point', id: site.id}, {on: game.point === site.id}) : ''
			const repair = site.hp < full ? `<p>A supply truck repairs it completely</p>${send()}` : ''
			return `<h3><span>${icon(site.kind, 'small')} ${def.name}</span><small>${done ? `${site.hp}/${full}` : 'under construction'}</small></h3>${done ? meter(site.hp / full) : siteBars(site)}
				${done ? facts(def) : ''}<p>${ABOUT[site.kind]()} · ${earns(site.centre)}${done ? '' : ' once built'}</p>${deploy ? `<div class="wi-row">${deploy}</div>` : ''}${repair}`
		}
		const kind = site.kind ?? site.plan
		const choices = site.kind ? '' : `<div class="wi-tiles three">${Object.entries(STRUCTURES).map(([id, s]) =>
			tile(id, s.name, cost(loadPrice(view.me, 'truck') && s.cost), {type: 'plan', site: site.id, kind: id}, {on: kind === id, title: ABOUT[id]()})).join('')}</div>`
		const notes = [!site.seen && 'Not in sight', `${site.centre ? 'Centre: earns' : 'Earns'} ${earns(site.centre)} once built`].filter(Boolean)
		const title = `${SITE_TITLES[site.side]}${notes.length ? `<small>${notes.join(' · ')}</small>` : ''}`
		if (!kind) {
			return `<h3>${title}</h3><p>Choose what to build here, then send supplies</p>${choices}`
		}
		const price = STRUCTURES[kind].cost
		const delivered = site.delivered ?? 0
		const loads = Math.ceil((price - delivered) / VEHICLES.truck.cargo)
		return `<h3>${site.kind ? `<span>${icon(kind, 'small')} ${def.name}</span><small>waiting for supplies</small>` : title}</h3>${choices}
			${site.kind ? siteBars(site) : `<p>${ABOUT[kind]()}</p>`}
			<p>${loads} more load${loads === 1 ? '' : 's'} of ${VEHICLES.truck.cargo} needed</p>${send()}`
	}

	// The list sets it for all of a kind, this only for one
	function gathering(m) {
		const clear = m.rally ? button('×', {type: 'rally', id: m.id}, {title: 'Remove the rally point'}) : ''
		return `<div class="wi-chips">${button(`${symbol('rally')}Rally point`, {ui: 'tool', tool: {type: 'rally', machine: m.id}}, {on: !!m.rally || game.tool?.machine === m.id, title: 'Finished vehicles of this factory deploy and drive there on their own'})}${clear}</div>`
	}

	function machinePanel(machine) {
		const def = MACHINES[machine.type]
		const {me} = game.factories().find(f => f.me.machines.includes(machine))
		const status = machine.built < 1 ? 'under construction' : !machine.on ? 'switched off' : isWorking(me, machine) || def.storage || def.army ? 'working' : def.power && !machine.powered && (def.income ? me.materials < me.capacity : machine.queue.length) ? 'no power' : 'idle'
		const power = def.power ? ` · uses ${def.power} power` : def.stock ? ` slots, and ${def.stock} more of each vehicle can wait to be deployed` : ''
		const used = isInUse(me, machine, me.army)
		return `<h3><span>${icon(machine.type, 'small')} ${def.name}</span><small>${status}</small></h3><p>${ABOUT[machine.type](def)}${power}</p>${game.watching ? '' : `${canRally(machine.type) ? gathering(machine) : ''}${canRally(machine.type) ? '<p>Right click on the battlefield to set the rally point</p>' : ''}<div class="wi-row">
			${def.power ? button(machine.on ? 'Switch off' : 'Switch on', {type: 'toggle', id: machine.id}) : ''}
			${button(`Demolish<small>+${salvage(machine)}</small>`, {type: 'demolish', id: machine.id}, {off: used, title: used ? 'Its army slots are in use' : ''})}</div>`}`
	}

	function buildPanel({me}) {
		const card = type => {
			const def = MACHINES[type]
			const amount = price(me, type)
			const owned = me.machines.filter(m => m.type === type).length
			const limited = isLimited(me, type)
			const title = limited ? `You can have ${def.most} of these` : amount > me.capacity ? 'Costs more than you can store. Build a storage facility first' : `${def.name}: ${ABOUT[type](def)}, ${def.power ? `uses ${def.power} power, ` : ''}takes ${def.w}×${def.h} tiles${def.stock ? `. ${def.stock} more of each vehicle can wait to be deployed` : ''}`
			return tile(type, SHORT[type], `${cost(amount, me.materials < amount)}${def.power ? ` ${symbol('power')}${def.power}` : ''}<br>${ABOUT[type](def)}`,
				{ui: 'tool', tool: {type: 'place', machine: type, turned: false}}, {off: limited || me.materials < amount, on: game.tool?.machine === type, title, badge: owned || ''})
		}
		return BUILD_GROUPS.map(([name, types]) => `<h3>${name}</h3><div class="wi-tiles ${types.length > 3 ? 'four' : 'three'}">${types.map(card).join('')}</div>`).join('')
	}

	function panel(view) {
		const units = view.units.filter(u => (game.watching || u.owner === view.side) && game.selection.has(u.id))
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
			return `<h3>${HQ.name}<small>${hq.hp}/${HQ.hp}</small></h3>${meter(hq.hp / HQ.hp)}${facts(HQ)}${game.watching ? '' : '<p>Lose this and the match is over. Shoots enemies and planes nearby, and repairs vehicles</p>'}`
		}
		return !game.watching && game.inFactory() ? buildPanel(view) : ''
	}

	function hint() {
		const {tool} = game
		if (game.arming) {
			const n = game.selection.size
			return `Press Self-destruct again to blow up ${n === 1 ? 'this vehicle' : `these ${n} vehicles`}`
		}
		if (game.view.choosing) {
			return game.view.chooser === game.view.side ? '' : `${safe(game.names[game.view.chooser])} is setting up the match`
		}
		if (game.world?.flying) {
			return 'WASD to fly, drag to look around, E and Q for up and down, Shift for speed · C to leave'
		}
		if (game.view.winner !== null) {
			const again = !spectator && aside && game.view.votes.some(v => v !== game.view.side)
			return again ? 'The other player wants a rematch, see Results' : ''
		}
		if (!tool) {
			const free = game.view.me?.free.length
			return free ? `Place your ${free} free machine${free > 1 ? 's' : ''} in the factory (F) to get started` : ''
		}
		if (TEST_HINTS[tool.type]) {
			return `${TEST_HINTS[tool.type]} · Esc or right click to stop`
		}
		const text = tool.type === 'rally' ? 'Click where finished vehicles should gather, Shift+click to set it for every factory' : tool.type === 'place' ? 'Click to build, R to turn, Shift to build several' : tool.type === 'flight' ? (tool.vehicle === 'recon' ? 'Click the area to reveal' : 'Click the area to bomb. Aim ahead of moving targets') : `${TOOL_HINTS[tool.order]}. Shift+click to do it after their other orders`
		return `${text} · Esc to cancel`
	}

	const start = level => ({type: 'start', level, settings: matchSettings()})
	const choice = () => `
		${game.view.ids[1] ? '<h2>Set up the match</h2>' : `<h2>Choose your opponent</h2>
		<p>The computer plays by the same rules as you: no extra materials, and the same fog of war.</p>
		<div class="wi-opponents">${Object.entries(AI).map(([level, {name, about}]) => button(`${name}<small>${about}</small>`, start(level))).join('')}
			${button('Practice<small>An empty enemy base, nobody attacks you</small>', start(null))}</div>
		<h3 class="wi-setup">Match settings</h3>`}
		<p>These count for both sides.</p>
		<div class="wi-settings">${Object.entries(SETTINGS).filter(([, {vehicle}]) => !vehicle).map(([name, {name: title, about, options, unit}]) => `<span>${title}<small>${about}</small></span>
			<div class="wi-chips">${options.map(value => button(`${unit}${value}`, {ui: 'setting', name, value}, {on: settings[name] === value})).join('')}</div>`).join('')}</div>
		<div class="wi-starters"><span>Starting vehicles<small>Supply trucks are loaded with ${VEHICLES.truck.cargo} materials</small></span>
			${Object.entries(SETTINGS).filter(([, {vehicle}]) => vehicle).map(([type, {options}]) => {
				const at = options.indexOf(settings[type])
				const step = (text, by) => button(text, {ui: 'setting', name: type, value: options[at + by]}, {off: options[at + by] === undefined, title: `${by < 0 ? 'Fewer' : 'More'}: ${VEHICLES[type].name}`})
				return `<div>${icon(type)}<small>${VEHICLES[type].name}</small><span>${step('−', -1)}<b>${settings[type]}</b>${step('+', 1)}</span></div>`
			}).join('')}</div>
		${option('testing', 'Testing mode', 'Both players get a menu to change the match while it runs: place vehicles, no fog, infinite materials and more')}
		${game.view.ids[1] ? `<div class="wi-row">${button('Start match', start(null), {on: true})}</div>` : ''}`

	function modal(view) {
		if (view.choosing && view.chooser === view.side && !help) {
			return choice()
		}
		if (view.winner === null || help) {
			return help ? `${spectator ? WATCH_HELP : HELP}${graphics()}${SOUND_SLIDERS}<div class="wi-row">${button('Close', {ui: 'help'})}</div>` : ''
		}
		const won = view.winner === view.side
		const winner = safe(game.names[view.winner])
		const why = spectator ? `${winner} wins${view.reason === 'left' ? ', the other player left' : ''}` : view.reason === 'left' ? 'The other player left' : won ? 'The enemy HQ is destroyed' : 'Your HQ was destroyed'
		if (aside) {
			return ''
		}
		const voted = view.votes.includes(view.side)
		const again = view.reason === 'left' || view.side < 0 ? '' : button(voted ? 'Waiting for the other player' : 'Rematch', {type: 'rematch'}, {off: voted})
		const title = view.side < 0 ? 'Match over' : won ? 'Victory' : 'Defeat'
		const mine = Math.max(0, view.side)
		const names = [mine, 1 - mine].map(i => safe(game.names[i]))
		const asked = !spectator && !voted && view.votes.length ? '<p>The other player wants a rematch</p>' : ''
		return `<h2>${title}</h2><p>${why} · Match time ${clock(view.time)}</p>
			${game.history ? `<div class="wi-chips">${button('Summary', {ui: 'graphs', on: false}, {on: !showGraphs})}${button('Graphs', {ui: 'graphs', on: true}, {on: showGraphs})}</div>` : ''}
			${showGraphs && game.history ? graphs(game.history, names, mine) : summary([view.stats[mine], view.stats[1 - mine]], names)}${asked}
			<div class="wi-row">${button('View battlefield', {ui: 'results'}, {on: true})}${again}${endGame ? button('Back to lobby', {ui: 'end'}) : ''}${button('Leave', {ui: 'leave'})}</div>`
	}

	function update() {
		const {view} = game
		const {watching} = game
		const over = view.winner !== null
		aside &&= over
		page.classList.toggle('spectator', watching)
		$('results').hidden = !over || !aside
		page.querySelector('[data-act=\'{"ui":"fly"}\']').hidden = !watching
		const mine = Math.max(0, view.side)
		const bar = (hq, foe) => `<span class="${foe ? 'foe' : ''}">${hq.hp === null ? '?' : Math.round(hq.hp / HQ.hp * 100) + '%'}</span>`
		put('score', `${bar(view.hqs[mine])} <time>${clock(view.time)}</time> ${bar(view.hqs[1 - mine], true)}`)
		const box = modal(view)
		if (put('modal', box)) {
			showLevels()
			const plots = page.querySelector('.wi-graphs')
			$('modal').classList.toggle('wide', !!plots)
			if (plots) {
				showMoment(plots, game.history, mine)
			}
		}
		$('modal').hidden = !box
		if (watching) {
			put('left', overview(mine))
			put('side', overview(1 - mine))
		} else {
			put('stats', stats(view))
			put('side', production(view))
		}
		const testing = !!view.testing && !watching
		page.classList.toggle('testing', testing)
		$('test').hidden = !testing
		if (testing) {
			putTest(testMenu(game, {button, icon, safe}, test))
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
		watchers(names) {
			$('watchers').hidden = !names.length
			page.classList.toggle('watched', !!names.length)
			$('watchers').querySelector('span').textContent = names.join(', ')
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
