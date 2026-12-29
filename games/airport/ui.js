// HTML overlay: flight board, score, prompts, operations computer, X-ray screen and shift summary
import {GATES} from './layout.js'
import {ASSIGN_TIME, SHIFT_FLIGHTS, BAD_ITEMS, progress} from './sim.js'
import {play} from './audio.js'

const clock = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`

function el(tag, className, text) {
	const node = document.createElement(tag)
	node.className = className ?? ''
	node.textContent = text ?? ''
	return node
}

// X-ray silhouettes, drawn in a 100x100 box centred on 0,0
const SHAPES = {
	shirt: 'M-20,-35 L-45,-18 L-35,0 L-22,-8 V38 H22 V-8 L35,0 L45,-18 L20,-35 Q0,-20 -20,-35Z',
	shoe: 'M-40,-15 H-10 L5,5 L38,12 Q45,30 30,30 H-40Z',
	bottle: 'M-8,-42 H8 V-24 L18,-10 V40 H-18 V-10 L-8,-24Z',
	laptop: 'M-35,-30 H35 V18 H-35Z M-46,24 H46 L40,34 H-40Z',
	camera: 'M-40,-18 H-18 L-10,-30 H12 L20,-18 H40 V28 H-40Z M0,-10 a15,15 0 1,0 0.1,0Z',
	book: 'M-28,-38 H30 V38 H-28Z M-20,-38 V38',
	teddy: 'M0,-42 a18,18 0 1,0 0.1,0Z M-20,-40 a8,8 0 1,0 0.1,0Z M20,-40 a8,8 0 1,0 0.1,0Z M0,-6 a22,24 0 1,0 0.1,0Z M-32,0 a9,9 0 1,0 0.1,0Z M32,0 a9,9 0 1,0 0.1,0Z',
	headphones: 'M-34,20 V-5 A34,34 0 0,1 34,-5 V20 H20 V-5 A20,20 0 0,0 -20,-5 V20Z M-40,10 H-18 V38 H-40Z M18,10 H40 V38 H18Z',
	umbrella: 'M-42,-2 A42,36 0 0,1 42,-2Z M-3,-2 H3 V34 Q3,44 -12,40 L-12,34 Q-3,38 -3,30Z',
	pistol: 'M-42,-25 H42 V-6 H6 L2,4 H-8 L-14,36 H-36 L-27,-6 H-42Z',
	knife: 'M-45,8 Q0,-20 45,-18 L8,8Z M-45,8 H8 V20 H-45Z',
	dynamite: 'M-30,-25 H-12 V35 H-30Z M-9,-25 H9 V35 H-9Z M12,-25 H30 V35 H12Z M-32,0 H32 V10 H-32Z M0,-25 Q0,-45 25,-40',
	grenade: 'M0,-18 a26,30 0 1,0 0.1,0Z M-12,-32 H12 V-18 H-12Z M8,-34 L30,-28 L34,0 L28,2 L22,-22Z'
}
const SAFE_COLORS = ['#3da5ff', '#43d17a', '#9aa7b5']

function xraySvg(items) {
	const parts = items.map(item => {
		const color = BAD_ITEMS.includes(item.kind) ? '#ff3b3b' : SAFE_COLORS[item.tint]
		return `<g transform="translate(${90 + item.x * 110} ${85 + item.y * 105}) rotate(${item.rot})"><path d="${SHAPES[item.kind]}" fill="${color}" fill-opacity="0.7" stroke="${color}" stroke-width="3"/></g>`
	})
	return `<svg viewBox="0 0 400 275"><rect x="20" y="28" width="360" height="232" rx="30" fill="#ffffff08" stroke="#6fe3ff55" stroke-width="4"/><path d="M165,28 V10 H235 V28" fill="none" stroke="#6fe3ff55" stroke-width="6"/>${parts.join('')}</svg>`
}

export function createUI(root, {send, leave, endGame}) {
	const board = el('div', 'ap-board')
	const top = el('div', 'ap-top')
	const prompt = el('div', 'ap-prompt')
	const toasts = el('div', 'ap-toasts')
	const modal = el('div', 'ap-modal')
	const exit = el('button', 'ap-exit', 'Leave room')
	const help = el('div', 'ap-help', 'WASD move · Shift sprint · Space jump · E interact · Q drop bag · mouse look (click to capture)')
	exit.onclick = leave
	modal.hidden = true
	root.append(board, top, prompt, toasts, modal, help, exit)
	// Only the host gets this one
	if (endGame) {
		const back = el('button', 'ap-back', 'Back to lobby')
		back.onclick = endGame
		root.append(back)
	}

	let open = null
	let drawn = ''
	let lastEvent = null
	let state = null

	function close() {
		open = null
		modal.hidden = true
	}

	function button(text, action, disabled) {
		const b = el('button', '', text)
		b.disabled = !!disabled
		b.onclick = () => {
			play('click')
			action()
		}
		return b
	}

	const frontBag = () => state.bags.find(b => ['belt', 'scan', 'suspect'].includes(b.status))

	function decide(type) {
		const bag = frontBag()
		if (!bag || (type === 'send' && bag.status !== 'suspect') || (type === 'clear' && bag.status === 'suspect')) {
			return
		}
		send({type, bag: bag.id})
	}

	function computer() {
		const panel = el('div', 'ap-panel')
		panel.append(el('h2', '', 'Airport operations'))
		const inbound = state.flights.filter(f => f.status === 'inbound')
		const next = inbound[0]
		if (next) {
			panel.append(
				el('h3', '', `Incoming: ${next.code} · ${next.airline} · ${next.type}`),
				el('p', '', `${next.pax} passengers · ${next.bagCount} bags · needs baggage, fuel, boarding`),
				el('p', 'ap-red', `Assign within ${clock(ASSIGN_TIME - (state.time - next.since))} · arrives 14 s after assigning`)
			)
		} else {
			panel.append(el('p', '', 'No flight waiting for a gate'))
		}
		const gates = el('div', 'ap-gates')
		GATES.forEach((gate, i) => {
			const user = state.flights.find(f => f.gate === i && (f.status === 'taxiing' || f.status === 'parked'))
			const card = el('div', `ap-gate ${user ? 'ap-busy' : 'ap-free'}`)
			card.append(el('b', '', gate.name), el('span', '', user ? `${user.code} · ${user.status}` : 'Free'))
			card.append(button('Assign', () => send({type: 'assign', flight: next.id, gate: i}), !next || user))
			gates.append(card)
		})
		panel.append(gates, button('Close (Esc)', close))
		return panel
	}

	function xray() {
		const panel = el('div', 'ap-xray')
		const bag = frontBag()
		const waiting = state.bags.filter(b => ['belt', 'scan', 'suspect'].includes(b.status)).length
		const head = el('div', 'ap-xhead')
		head.append(
			el('span', '', bag ? `BAG #${String(bag.id).padStart(4, '0')} · ${state.flights.find(f => f.id === bag.flight).code}` : 'NO BAG'),
			el('span', bag?.status === 'suspect' ? 'ap-red' : '', bag ? (bag.status === 'suspect' ? '⚠ FLAGGED' : 'UNDER INSPECTION') : 'BELT EMPTY'),
			el('span', '', `QUEUE ${waiting}`)
		)
		const screen = el('div', 'ap-screen')
		screen.innerHTML = bag ? xraySvg(bag.items) : ''
		const actions = el('div', 'ap-actions')
		actions.append(
			button(bag?.status === 'suspect' ? 'Unflag [F]' : 'Flag [F]', () => decide('flag'), !bag),
			button('Clear [C]', () => decide('clear'), !bag || bag.status === 'suspect'),
			button('Send to search [X]', () => decide('send'), bag?.status !== 'suspect'),
			button('Step away [Esc]', close)
		)
		panel.append(head, screen, actions)
		return panel
	}

	function summary() {
		const s = state.stats
		const panel = el('div', 'ap-panel')
		panel.append(el('h2', '', 'Shift over'))
		for (const [name, value] of [
			['Total score', state.score],
			['Flights completed', `${s.done}/${SHIFT_FLIGHTS}`],
			['Security accuracy', s.checks ? `${Math.round(s.correct / s.checks * 100)}%` : '-'],
			['Average turnaround', s.done ? clock(s.turnaround / s.done) : '-'],
			['Delayed flights', s.delayed],
			['Missed gate deadlines', s.missed]
		]) {
			panel.append(el('p', '', `${name}: ${value}`))
		}
		panel.append(button('New shift', () => send({type: 'newShift'})))
		return panel
	}

	function flightCard(f) {
		const card = el('div', 'ap-card')
		if (f.status === 'inbound') {
			const left = ASSIGN_TIME - (state.time - f.since)
			card.append(el('b', '', `${f.code} · INBOUND`), el('div', left < 15 ? 'ap-red' : 'ap-yellow', `Assign a gate: ${clock(left)}`))
			return card
		}
		const where = `${f.code} · ${GATES[f.gate].name}`
		if (f.status !== 'parked') {
			card.append(el('b', '', where), el('div', f.status === 'departing' ? 'ap-green' : 'ap-yellow', f.status === 'departing' ? `Departing · +${f.points}` : 'Taxiing in'))
			return card
		}
		const p = progress(state, f)
		const left = f.limit - (state.time - f.since)
		card.append(el('b', '', where), el('div', left < 30 ? 'ap-red' : '', left < 0 ? 'DELAYED' : `Departure in ${clock(left)}`))
		const row = (name, value, done, urgent) => card.append(el('div', done ? 'ap-green' : urgent ? 'ap-red' : 'ap-yellow', `${done ? '✔' : '•'} ${name}: ${value}`))
		row('Baggage inspection', `${p.inspected}/${f.bagCount}`, p.inspected === f.bagCount)
		row('Security', p.waiting ? `${p.waiting} to search` : p.inspected === f.bagCount ? 'Cleared' : 'Screening', p.inspected === f.bagCount, p.waiting)
		row('Baggage loading', `${p.loaded}/${f.bagCount}`, p.loaded === f.bagCount)
		const fuel = {needed: 'Needed', connected: 'Hose connected', fueling: `${Math.round(100 - f.fuelLeft / 12 * 100)}%`, full: 'Disconnect hose', done: 'Complete'}[f.fuel]
		row('Refuelling', fuel, f.fuel === 'done')
		if (f.fuel === 'fueling') {
			const bar = el('progress')
			bar.max = 12
			bar.value = 12 - f.fuelLeft
			card.append(bar)
		}
		row('Passenger boarding', `${f.boarded}/${f.pax}${f.stairs ? '' : ' (stairs needed)'}`, f.boarded === f.pax)
		return card
	}

	return {
		get open() {
			return open
		},
		show(name) {
			open = name
			drawn = ''
			document.exitPointerLock?.()
			this.update(state)
		},
		close,
		key(code) {
			if (code === 'Escape') {
				close()
			} else if (open === 'xray') {
				const type = {KeyF: 'flag', KeyC: 'clear', KeyX: 'send'}[code]
				if (type) {
					decide(type)
				}
			}
		},
		prompt(text) {
			prompt.textContent = text
			prompt.hidden = !text
		},
		update(next) {
			state = next
			if (lastEvent === null) {
				lastEvent = state.eventNo
			}
			if (state.eventNo < lastEvent) {
				lastEvent = 0
			}
			for (const e of state.events.filter(e => e.n > lastEvent)) {
				lastEvent = e.n
				play(e.sound)
				const toast = el('div', `ap-toast ap-${e.sound}`, e.text)
				toasts.append(toast)
				setTimeout(() => toast.remove(), 4500)
			}

			const s = state.stats
			const wait = state.count < SHIFT_FLIGHTS ? `Next flight in ${clock(state.nextAt - state.time)}` : 'Last flights'
			const accuracy = s.checks ? `${Math.round(s.correct / s.checks * 100)}%` : '-'
			top.textContent = `Score ${state.score} · Security ${accuracy} · Done ${s.done}/${SHIFT_FLIGHTS} · Delays ${s.delayed} · ${wait}`
			board.replaceChildren(...state.flights.filter(f => f.status !== 'done').map(flightCard))

			const view = state.over ? 'summary' : open
			modal.hidden = !view
			if (!view) {
				return
			}
			// Only rebuild when something visible changed, so buttons stay clickable
			const key = view + JSON.stringify([
				view === 'xray' ? [frontBag(), state.bags.filter(b => ['belt', 'scan', 'suspect'].includes(b.status)).length] : null,
				view === 'computer' ? [state.flights.map(f => [f.id, f.status]), Math.floor(state.time)] : null,
				view === 'summary' ? state.score : null
			])
			if (key !== drawn) {
				drawn = key
				modal.replaceChildren(view === 'summary' ? summary() : view === 'xray' ? xray() : computer())
			}
		}
	}
}
