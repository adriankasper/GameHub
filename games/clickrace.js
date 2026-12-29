const GOAL = 30

export default {
	name: 'Click race',
	cover: new URL('./covers/clickrace.svg', import.meta.url).href,

	createState() {
		return {scores: {}, winnerId: null}
	},

	// Runs on the host only
	onAction(state, playerId, action) {
		if (action.type === 'reset') {
			Object.assign(state, this.createState())
			return
		}
		if (state.winnerId) {
			return
		}
		state.scores[playerId] = (state.scores[playerId] ?? 0) + 1
		if (state.scores[playerId] >= GOAL) {
			state.winnerId = playerId
		}
	},

	render(el, state, {players, send}) {
		const list = document.createElement('div')
		players.forEach(p => {
			const row = document.createElement('p')
			const crown = state.winnerId === p.id ? ' - winner!' : ''
			row.textContent = `${p.name}: ${state.scores[p.id] ?? 0}/${GOAL}${crown}`
			list.append(row)
		})

		const click = document.createElement('button')
		click.textContent = 'Click!'
		click.onclick = () => send({type: 'click'})

		const reset = document.createElement('button')
		reset.textContent = 'New round'
		reset.onclick = () => send({type: 'reset'})

		el.append(list, click, reset)
	}
}
